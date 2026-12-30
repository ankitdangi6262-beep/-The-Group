import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import {
  ALLOWED_ICONS,
  ID_PATTERN,
  LIMITS,
  type BackupMilestoneItem,
  type BackupPayload,
  type BackupPostItem,
  type BackupRuleItem,
  type GroupBackup,
  type GroupData,
  type PostIcon,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';

const MAX_POSTS = 100;
const MAX_RULES = 150;
const MAX_MILESTONES = 250;
const MAX_BACKUPS_LIST = 30;
const BATCH_CHUNK_SIZE = 400;
const LOCAL_CACHE_PREFIX = 'nior_backup_cache:';

function toDateOrNull(val: unknown): Date | null {
  if (val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate();
  }
  return null;
}

function clampOrder(val: unknown, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(0, Math.min(LIMITS.ORDER_MAX, Math.round(n)));
}

function makeBackupId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `bkp-${Date.now().toString(36)}-${rand}`;
}

function makeSafeId(raw: unknown, prefix: string, used: Set<string>, index: number): string {
  let candidate =
    typeof raw === 'string' && raw.trim() && raw.length <= 128 && ID_PATTERN.test(raw.trim())
      ? raw.trim()
      : `${prefix}-${index + 1}-${Date.now().toString(36).slice(-4)}`;
  if (used.has(candidate)) {
    candidate = `${prefix}-${index + 1}-${Math.random().toString(36).slice(2, 7)}`;
  }
  used.add(candidate);
  return candidate;
}

function backupCollectionRef(groupUsername: string | null) {
  return groupUsername
    ? collection(db, 'groups', groupUsername, 'backups')
    : collection(db, 'backups');
}

function backupCollectionPath(groupUsername: string | null): string {
  return groupUsername ? `groups/${groupUsername}/backups` : 'backups';
}

function dataCollectionPath(groupUsername: string | null, sub: 'posts' | 'rules' | 'milestones') {
  return groupUsername
    ? collection(db, 'groups', groupUsername, sub)
    : collection(db, sub);
}

function dataDocRef(
  groupUsername: string | null,
  sub: 'posts' | 'rules' | 'milestones',
  id: string
) {
  return groupUsername
    ? doc(db, 'groups', groupUsername, sub, id)
    : doc(db, sub, id);
}

function sanitizePostItem(raw: unknown, idx: number, used: Set<string>): BackupPostItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const profession = String(obj.profession ?? '').trim().slice(0, LIMITS.PROFESSION_MAX);
  const description = String(obj.description ?? '').trim().slice(0, LIMITS.DESCRIPTION_MAX);
  if (!profession || !description) return null;

  const rawName = typeof obj.personName === 'string' ? obj.personName.trim() : '';
  const personName = rawName ? rawName.slice(0, LIMITS.PERSON_NAME_MAX) : null;
  const rawIcon = String(obj.icon ?? 'briefcase') as PostIcon;
  const icon: PostIcon = ALLOWED_ICONS.includes(rawIcon) ? rawIcon : 'briefcase';

  return {
    id: makeSafeId(obj.id, 'post', used, idx),
    profession,
    personName,
    description,
    icon,
    order: clampOrder(obj.order, idx),
  };
}

function sanitizeRuleItem(raw: unknown, idx: number, used: Set<string>): BackupRuleItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const text = String(obj.text ?? '').trim().slice(0, LIMITS.RULE_TEXT_MAX);
  if (!text) return null;

  return {
    id: makeSafeId(obj.id, 'rule', used, idx),
    text,
    order: clampOrder(obj.order, idx),
  };
}

function sanitizeMilestoneItem(
  raw: unknown,
  idx: number,
  used: Set<string>,
  validPostIds: Set<string>,
  postIdMap: Map<string, string>
): BackupMilestoneItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const text = String(obj.text ?? '').trim().slice(0, LIMITS.MILESTONE_TEXT_MAX);
  if (!text) return null;

  const rawPostId = typeof obj.postId === 'string' && obj.postId.trim() ? obj.postId.trim() : null;
  let postId: string | null = null;
  if (rawPostId) {
    if (postIdMap.has(rawPostId)) {
      postId = postIdMap.get(rawPostId)!;
    } else if (validPostIds.has(rawPostId)) {
      postId = rawPostId;
    }
  }

  return {
    id: makeSafeId(obj.id, 'ms', used, idx),
    postId,
    text,
    completed: Boolean(obj.completed),
    order: clampOrder(obj.order, idx),
  };
}

export function buildBackupPayload(data: GroupData): BackupPayload {
  const groupName = (data.settings.groupName || 'NIOR GROUP').trim().slice(0, LIMITS.GROUP_NAME_MAX);
  const subtitle = (data.settings.subtitle || '').trim().slice(0, LIMITS.SUBTITLE_MAX);

  const usedPostIds = new Set<string>();
  const postIdMap = new Map<string, string>();
  const posts: BackupPostItem[] = [];

  for (const rawPost of data.posts.slice(0, MAX_POSTS)) {
    const clean = sanitizePostItem(rawPost, posts.length, usedPostIds);
    if (clean) {
      if (rawPost.id) postIdMap.set(rawPost.id, clean.id);
      posts.push(clean);
    }
  }

  const usedRuleIds = new Set<string>();
  const rules: BackupRuleItem[] = [];
  for (const rawRule of data.rules.slice(0, MAX_RULES)) {
    const clean = sanitizeRuleItem(rawRule, rules.length, usedRuleIds);
    if (clean) rules.push(clean);
  }

  const usedMsIds = new Set<string>();
  const milestones: BackupMilestoneItem[] = [];
  for (const rawMs of data.milestones.slice(0, MAX_MILESTONES)) {
    const clean = sanitizeMilestoneItem(rawMs, milestones.length, usedMsIds, usedPostIds, postIdMap);
    if (clean) milestones.push(clean);
  }

  return {
    settings: { groupName, subtitle },
    posts,
    rules,
    milestones,
  };
}

export function parseAndValidateBackupJson(raw: string): BackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file must contain a JSON object.');
  }

  const obj = parsed as Record<string, unknown>;
  const settingsObj = obj.settings;
  if (!settingsObj || typeof settingsObj !== 'object') {
    throw new Error('Backup file is missing a valid "settings" object.');
  }

  const rawGroupName = String((settingsObj as Record<string, unknown>).groupName ?? '')
    .trim()
    .slice(0, LIMITS.GROUP_NAME_MAX);
  if (!rawGroupName) {
    throw new Error('Backup file is missing "settings.groupName".');
  }
  const rawSubtitle = String((settingsObj as Record<string, unknown>).subtitle ?? '')
    .trim()
    .slice(0, LIMITS.SUBTITLE_MAX);

  if (!Array.isArray(obj.posts) || !Array.isArray(obj.rules) || !Array.isArray(obj.milestones)) {
    throw new Error('Backup file must include "posts", "rules", and "milestones" arrays.');
  }

  const usedPostIds = new Set<string>();
  const postIdMap = new Map<string, string>();
  const posts: BackupPostItem[] = [];
  for (const rawPost of obj.posts.slice(0, MAX_POSTS)) {
    const clean = sanitizePostItem(rawPost, posts.length, usedPostIds);
    if (clean) {
      const origId = typeof (rawPost as Record<string, unknown>)?.id === 'string'
        ? String((rawPost as Record<string, unknown>).id).trim()
        : '';
      if (origId) postIdMap.set(origId, clean.id);
      posts.push(clean);
    }
  }

  const usedRuleIds = new Set<string>();
  const rules: BackupRuleItem[] = [];
  for (const rawRule of obj.rules.slice(0, MAX_RULES)) {
    const clean = sanitizeRuleItem(rawRule, rules.length, usedRuleIds);
    if (clean) rules.push(clean);
  }

  const usedMsIds = new Set<string>();
  const milestones: BackupMilestoneItem[] = [];
  for (const rawMs of obj.milestones.slice(0, MAX_MILESTONES)) {
    const clean = sanitizeMilestoneItem(rawMs, milestones.length, usedMsIds, usedPostIds, postIdMap);
    if (clean) milestones.push(clean);
  }

  return {
    settings: { groupName: rawGroupName, subtitle: rawSubtitle },
    posts,
    rules,
    milestones,
  };
}

export async function createCloudBackup(
  groupUsername: string | null,
  data: GroupData,
  userId: string,
  label: string
): Promise<string> {
  const backupId = makeBackupId();
  const cleanLabel = (label.trim() || 'Manual backup').slice(0, LIMITS.BACKUP_LABEL_MAX);
  const payload = buildBackupPayload(data);
  const colPath = backupCollectionPath(groupUsername);
  const ref = groupUsername
    ? doc(db, 'groups', groupUsername, 'backups', backupId)
    : doc(db, 'backups', backupId);

  try {
    await setDoc(ref, {
      label: cleanLabel,
      settings: payload.settings,
      posts: payload.posts,
      rules: payload.rules,
      milestones: payload.milestones,
      postCount: payload.posts.length,
      ruleCount: payload.rules.length,
      milestoneCount: payload.milestones.length,
      createdBy: userId,
      createdAt: serverTimestamp(),
    });
    return backupId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${colPath}/${backupId}`);
  }
}

export async function listCloudBackups(groupUsername: string | null): Promise<GroupBackup[]> {
  const colPath = backupCollectionPath(groupUsername);
  try {
    const q = query(
      backupCollectionRef(groupUsername),
      orderBy('createdAt', 'desc'),
      limit(MAX_BACKUPS_LIST)
    );
    const snap = await getDocs(q);

    return snap.docs.map((d) => {
      const raw = d.data() as Record<string, unknown>;
      const settingsObj = (raw.settings ?? {}) as Record<string, unknown>;
      const postsArr = Array.isArray(raw.posts) ? raw.posts : [];
      const rulesArr = Array.isArray(raw.rules) ? raw.rules : [];
      const msArr = Array.isArray(raw.milestones) ? raw.milestones : [];

      const usedPostIds = new Set<string>();
      const postIdMap = new Map<string, string>();
      const posts: BackupPostItem[] = [];
      for (const item of postsArr.slice(0, MAX_POSTS)) {
        const clean = sanitizePostItem(item, posts.length, usedPostIds);
        if (clean) {
          const origId = typeof (item as Record<string, unknown>)?.id === 'string'
            ? String((item as Record<string, unknown>).id).trim()
            : '';
          if (origId) postIdMap.set(origId, clean.id);
          posts.push(clean);
        }
      }

      const usedRuleIds = new Set<string>();
      const rules: BackupRuleItem[] = [];
      for (const item of rulesArr.slice(0, MAX_RULES)) {
        const clean = sanitizeRuleItem(item, rules.length, usedRuleIds);
        if (clean) rules.push(clean);
      }

      const usedMsIds = new Set<string>();
      const milestones: BackupMilestoneItem[] = [];
      for (const item of msArr.slice(0, MAX_MILESTONES)) {
        const clean = sanitizeMilestoneItem(item, milestones.length, usedMsIds, usedPostIds, postIdMap);
        if (clean) milestones.push(clean);
      }

      return {
        id: d.id,
        label: String(raw.label ?? 'Backup'),
        settings: {
          groupName: String(settingsObj.groupName ?? 'NIOR GROUP'),
          subtitle: String(settingsObj.subtitle ?? ''),
        },
        posts,
        rules,
        milestones,
        postCount: typeof raw.postCount === 'number' ? raw.postCount : posts.length,
        ruleCount: typeof raw.ruleCount === 'number' ? raw.ruleCount : rules.length,
        milestoneCount: typeof raw.milestoneCount === 'number' ? raw.milestoneCount : milestones.length,
        createdBy: String(raw.createdBy ?? ''),
        createdAt: toDateOrNull(raw.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function deleteCloudBackup(
  groupUsername: string | null,
  backupId: string
): Promise<void> {
  if (!ID_PATTERN.test(backupId)) throw new Error('Invalid backup ID.');
  const colPath = backupCollectionPath(groupUsername);
  const ref = groupUsername
    ? doc(db, 'groups', groupUsername, 'backups', backupId)
    : doc(db, 'backups', backupId);
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${colPath}/${backupId}`);
  }
}

async function commitDeletesInChunks(
  refs: ReturnType<typeof dataDocRef>[],
  errorPath: string
): Promise<void> {
  for (let i = 0; i < refs.length; i += BATCH_CHUNK_SIZE) {
    const chunk = refs.slice(i, i + BATCH_CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, errorPath);
    }
  }
}

export async function restoreFromBackupPayload(
  groupUsername: string | null,
  payload: BackupPayload
): Promise<void> {
  const scopeLabel = groupUsername ? `groups/${groupUsername}` : 'flagship';

  // Step 1: Fetch live existing docs so we delete everything cleanly before recreating
  // (avoids hitting immutable createdAt update rules if restored IDs match existing IDs).
  let existingMsRefs: ReturnType<typeof dataDocRef>[] = [];
  let existingRuleRefs: ReturnType<typeof dataDocRef>[] = [];
  let existingPostRefs: ReturnType<typeof dataDocRef>[] = [];

  try {
    const [msSnap, rulesSnap, postsSnap] = await Promise.all([
      getDocs(query(dataCollectionPath(groupUsername, 'milestones'), limit(300))),
      getDocs(query(dataCollectionPath(groupUsername, 'rules'), limit(200))),
      getDocs(query(dataCollectionPath(groupUsername, 'posts'), limit(200))),
    ]);
    existingMsRefs = msSnap.docs.map((d) => d.ref);
    existingRuleRefs = rulesSnap.docs.map((d) => d.ref);
    existingPostRefs = postsSnap.docs.map((d) => d.ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `${scopeLabel}/restore-scan`);
  }

  // Delete children (milestones) first, then rules and posts in bounded batches.
  await commitDeletesInChunks(
    [...existingMsRefs, ...existingRuleRefs, ...existingPostRefs],
    `${scopeLabel}/restore-delete`
  );

  // Step 2: Re-sanitize payload to guarantee strict adherence to Firestore rules & postId references.
  const usedPostIds = new Set<string>();
  const postIdMap = new Map<string, string>();
  const posts: BackupPostItem[] = [];
  for (const p of payload.posts.slice(0, MAX_POSTS)) {
    const clean = sanitizePostItem(p, posts.length, usedPostIds);
    if (clean) {
      postIdMap.set(p.id, clean.id);
      posts.push(clean);
    }
  }

  const usedRuleIds = new Set<string>();
  const rules: BackupRuleItem[] = [];
  for (const r of payload.rules.slice(0, MAX_RULES)) {
    const clean = sanitizeRuleItem(r, rules.length, usedRuleIds);
    if (clean) rules.push(clean);
  }

  const usedMsIds = new Set<string>();
  const milestones: BackupMilestoneItem[] = [];
  for (const m of payload.milestones.slice(0, MAX_MILESTONES)) {
    const clean = sanitizeMilestoneItem(m, milestones.length, usedMsIds, usedPostIds, postIdMap);
    if (clean) milestones.push(clean);
  }

  const groupName = (payload.settings.groupName || 'NIOR GROUP').trim().slice(0, LIMITS.GROUP_NAME_MAX);
  const subtitle = (payload.settings.subtitle || '').trim().slice(0, LIMITS.SUBTITLE_MAX);
  const filledCount = posts.filter((p) => Boolean(p.personName)).length;

  // Step 3: Commit settings/meta, posts, and rules first (max 1 + 100 + 150 = 251 ops < 500).
  const coreBatch = writeBatch(db);
  if (groupUsername) {
    coreBatch.update(doc(db, 'groups', groupUsername), {
      groupName,
      subtitle,
      postCount: posts.length,
      filledCount,
      updatedAt: serverTimestamp(),
    });
  } else {
    coreBatch.set(doc(db, 'settings', 'site'), {
      groupName,
      subtitle,
      updatedAt: serverTimestamp(),
    });
  }

  for (const post of posts) {
    coreBatch.set(dataDocRef(groupUsername, 'posts', post.id), {
      profession: post.profession,
      personName: post.personName,
      description: post.description,
      icon: post.icon,
      order: post.order,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const rule of rules) {
    coreBatch.set(dataDocRef(groupUsername, 'rules', rule.id), {
      text: rule.text,
      order: rule.order,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await coreBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${scopeLabel}/restore-core`);
  }

  // Step 4: Commit milestones after posts exist so existsAfter checks always pass (max 250 ops).
  if (milestones.length > 0) {
    const msBatch = writeBatch(db);
    for (const ms of milestones) {
      msBatch.set(dataDocRef(groupUsername, 'milestones', ms.id), {
        postId: ms.postId,
        text: ms.text,
        completed: ms.completed,
        order: ms.order,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await msBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${scopeLabel}/restore-milestones`);
    }
  }
}

/* ---------- LOCAL DEVICE BACKUP CACHE (localStorage) ---------- */

export function getLocalCacheKey(groupUsername: string | null): string {
  return groupUsername
    ? `${LOCAL_CACHE_PREFIX}group:${groupUsername}`
    : `${LOCAL_CACHE_PREFIX}flagship`;
}

export function saveLocalBackupCache(groupUsername: string | null, data: GroupData): void {
  try {
    const payload = {
      savedAt: new Date().toISOString(),
      data: {
        settings: {
          groupName: data.settings.groupName,
          subtitle: data.settings.subtitle,
          updatedAt: data.settings.updatedAt ? data.settings.updatedAt.toISOString() : null,
        },
        posts: data.posts.map((p) => ({
          id: p.id,
          profession: p.profession,
          personName: p.personName,
          description: p.description,
          icon: p.icon,
          order: p.order,
        })),
        rules: data.rules.map((r) => ({
          id: r.id,
          text: r.text,
          order: r.order,
        })),
        milestones: data.milestones.map((m) => ({
          id: m.id,
          postId: m.postId,
          text: m.text,
          completed: m.completed,
          order: m.order,
        })),
        isSeededInDb: data.isSeededInDb,
        meta: data.meta
          ? {
              ...data.meta,
              createdAt: data.meta.createdAt ? data.meta.createdAt.toISOString() : null,
              updatedAt: data.meta.updatedAt ? data.meta.updatedAt.toISOString() : null,
            }
          : null,
      },
    };
    window.localStorage.setItem(getLocalCacheKey(groupUsername), JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function loadLocalBackupCache(
  groupUsername: string | null
): { savedAt: Date; data: GroupData } | null {
  try {
    const raw = window.localStorage.getItem(getLocalCacheKey(groupUsername));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: string; data?: Record<string, unknown> };
    if (!parsed || !parsed.data || typeof parsed.savedAt !== 'string') return null;

    const d = parsed.data;
    const settingsObj = (d.settings ?? {}) as Record<string, unknown>;
    const metaObj = d.meta as Record<string, unknown> | null | undefined;
    const savedAt = new Date(parsed.savedAt);
    if (Number.isNaN(savedAt.getTime())) return null;

    const groupData: GroupData = {
      settings: {
        groupName: String(settingsObj.groupName ?? 'NIOR GROUP'),
        subtitle: String(settingsObj.subtitle ?? ''),
        updatedAt:
          typeof settingsObj.updatedAt === 'string' ? new Date(settingsObj.updatedAt) : null,
      },
      posts: Array.isArray(d.posts)
        ? d.posts.map((p: Record<string, unknown>) => ({
            id: String(p.id ?? ''),
            profession: String(p.profession ?? ''),
            personName: typeof p.personName === 'string' && p.personName ? p.personName : null,
            description: String(p.description ?? ''),
            icon: ALLOWED_ICONS.includes(p.icon as PostIcon) ? (p.icon as PostIcon) : 'briefcase',
            order: typeof p.order === 'number' ? p.order : 0,
          }))
        : [],
      rules: Array.isArray(d.rules)
        ? d.rules.map((r: Record<string, unknown>) => ({
            id: String(r.id ?? ''),
            text: String(r.text ?? ''),
            order: typeof r.order === 'number' ? r.order : 0,
          }))
        : [],
      milestones: Array.isArray(d.milestones)
        ? d.milestones.map((m: Record<string, unknown>) => ({
            id: String(m.id ?? ''),
            postId: typeof m.postId === 'string' && m.postId ? m.postId : null,
            text: String(m.text ?? ''),
            completed: Boolean(m.completed),
            order: typeof m.order === 'number' ? m.order : 0,
          }))
        : [],
      isSeededInDb: Boolean(d.isSeededInDb),
      meta: metaObj
        ? {
            username: String(metaObj.username ?? ''),
            groupName: String(metaObj.groupName ?? ''),
            subtitle: String(metaObj.subtitle ?? ''),
            ownerId: String(metaObj.ownerId ?? ''),
            ownerName: String(metaObj.ownerName ?? ''),
            visibility: metaObj.visibility === 'unlisted' ? 'unlisted' : 'public',
            joinMode:
              metaObj.joinMode === 'open' || metaObj.joinMode === 'invite_auto'
                ? metaObj.joinMode
                : 'request',
            inviteCode: String(metaObj.inviteCode ?? ''),
            memberCount: typeof metaObj.memberCount === 'number' ? metaObj.memberCount : 1,
            postCount: typeof metaObj.postCount === 'number' ? metaObj.postCount : 0,
            filledCount: typeof metaObj.filledCount === 'number' ? metaObj.filledCount : 0,
            createdAt: typeof metaObj.createdAt === 'string' ? new Date(metaObj.createdAt) : null,
            updatedAt: typeof metaObj.updatedAt === 'string' ? new Date(metaObj.updatedAt) : null,
          }
        : null,
    };

    return { savedAt, data: groupData };
  } catch {
    return null;
  }
}

export function getLocalCacheTimestamp(groupUsername: string | null): Date | null {
  try {
    const raw = window.localStorage.getItem(getLocalCacheKey(groupUsername));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: string };
    if (typeof parsed?.savedAt !== 'string') return null;
    const d = new Date(parsed.savedAt);
    return Number.isNaN(d.getTime()) ? null : d;
  } catch {
    return null;
  }
}
