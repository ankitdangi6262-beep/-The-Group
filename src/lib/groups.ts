import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { DEFAULT_MILESTONES, DEFAULT_POSTS, DEFAULT_RULES } from '../defaultData';
import {
  ALLOWED_ICONS,
  ID_PATTERN,
  LIMITS,
  RESERVED_USERNAMES,
  USERNAME_PATTERN,
  type GroupData,
  type GroupMember,
  type GroupMeta,
  type GroupRule,
  type GroupVisibility,
  type JoinMode,
  type JoinRequest,
  type Milestone,
  type PostIcon,
  type TeamPost,
  type UserMembership,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';

function toDateOrNull(val: unknown): Date | null {
  if (val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate();
  }
  return null;
}

function clampOrder(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(LIMITS.ORDER_MAX, Math.round(val)));
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function generateInviteCode(length = 10): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const arr = new Uint8Array(length);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => chars[b % chars.length]).join('');
}

export function normalizeUsername(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, LIMITS.USERNAME_MAX);
}

export function validateUsernameFormat(username: string): string | null {
  if (!username) return 'Username is required.';
  if (username.length < LIMITS.USERNAME_MIN) return 'Use at least 3 characters.';
  if (username.length > LIMITS.USERNAME_MAX) return 'Max 30 characters.';
  if (!USERNAME_PATTERN.test(username)) {
    return 'Start with a letter or number; use only lowercase letters, numbers, - or _.';
  }
  if (RESERVED_USERNAMES.has(username)) return 'This username is reserved.';
  return null;
}

export function buildGroupUrl(username: string): string {
  return `${window.location.origin}/g/${username}`;
}

export function buildInviteUrl(username: string, inviteCode: string): string {
  return `${window.location.origin}/g/${username}?invite=${encodeURIComponent(inviteCode)}`;
}

function parseGroupMeta(id: string, data: Record<string, unknown>): GroupMeta {
  const visibility: GroupVisibility = data.visibility === 'unlisted' ? 'unlisted' : 'public';
  const joinMode: JoinMode =
    data.joinMode === 'open' || data.joinMode === 'invite_auto' ? data.joinMode : 'request';
  return {
    username: String(data.username ?? id),
    groupName: String(data.groupName ?? id),
    subtitle: String(data.subtitle ?? ''),
    ownerId: String(data.ownerId ?? ''),
    ownerName: String(data.ownerName ?? 'Owner'),
    visibility,
    joinMode,
    inviteCode: String(data.inviteCode ?? ''),
    memberCount: typeof data.memberCount === 'number' ? data.memberCount : 1,
    postCount: typeof data.postCount === 'number' ? data.postCount : 0,
    filledCount: typeof data.filledCount === 'number' ? data.filledCount : 0,
    createdAt: toDateOrNull(data.createdAt),
    updatedAt: toDateOrNull(data.updatedAt),
  };
}

export async function checkUsernameAvailable(username: string): Promise<boolean> {
  const normalized = normalizeUsername(username);
  if (validateUsernameFormat(normalized)) return false;
  try {
    const snap = await getDoc(doc(db, 'groups', normalized));
    return !snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `groups/${normalized}`);
  }
}

export async function fetchPublicGroups(): Promise<GroupMeta[]> {
  try {
    const q = query(
      collection(db, 'groups'),
      where('visibility', '==', 'public'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => parseGroupMeta(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'groups');
  }
}

export async function fetchUserMemberships(uid: string): Promise<UserMembership[]> {
  try {
    const q = query(collection(db, 'users', uid, 'memberships'), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          username: String(data.username ?? d.id),
          groupName: String(data.groupName ?? d.id),
          role: data.role === 'owner' ? 'owner' : 'member',
          joinedAt: toDateOrNull(data.joinedAt),
        } as UserMembership;
      })
      .sort((a, b) => (b.joinedAt?.getTime() ?? 0) - (a.joinedAt?.getTime() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/memberships`);
  }
}

export async function fetchGroupByUsername(username: string): Promise<GroupData | null> {
  const normalized = username.toLowerCase().trim();
  if (!USERNAME_PATTERN.test(normalized)) return null;

  let groupSnap;
  try {
    groupSnap = await getDoc(doc(db, 'groups', normalized));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `groups/${normalized}`);
  }

  if (!groupSnap.exists()) return null;

  const meta = parseGroupMeta(groupSnap.id, groupSnap.data() as Record<string, unknown>);

  let postsSnap;
  try {
    postsSnap = await getDocs(
      query(collection(db, 'groups', normalized, 'posts'), orderBy('order', 'asc'), limit(100))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `groups/${normalized}/posts`);
  }

  let rulesSnap;
  try {
    rulesSnap = await getDocs(
      query(collection(db, 'groups', normalized, 'rules'), orderBy('order', 'asc'), limit(150))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `groups/${normalized}/rules`);
  }

  let milestonesSnap;
  try {
    milestonesSnap = await getDocs(
      query(
        collection(db, 'groups', normalized, 'milestones'),
        orderBy('order', 'asc'),
        limit(250)
      )
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `groups/${normalized}/milestones`);
  }

  const posts: TeamPost[] = postsSnap.docs.map((d) => {
    const data = d.data();
    const rawIcon = String(data.icon ?? 'briefcase') as PostIcon;
    return {
      id: d.id,
      profession: String(data.profession ?? ''),
      personName:
        typeof data.personName === 'string' && data.personName.trim() ? data.personName : null,
      description: String(data.description ?? ''),
      icon: ALLOWED_ICONS.includes(rawIcon) ? rawIcon : 'briefcase',
      order: typeof data.order === 'number' ? data.order : 0,
      createdAt: toDateOrNull(data.createdAt),
      updatedAt: toDateOrNull(data.updatedAt),
    };
  });

  const rules: GroupRule[] = rulesSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      text: String(data.text ?? ''),
      order: typeof data.order === 'number' ? data.order : 0,
      createdAt: toDateOrNull(data.createdAt),
      updatedAt: toDateOrNull(data.updatedAt),
    };
  });

  const milestones: Milestone[] = milestonesSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      postId: typeof data.postId === 'string' && data.postId.trim() ? data.postId : null,
      text: String(data.text ?? ''),
      completed: Boolean(data.completed),
      order: typeof data.order === 'number' ? data.order : 0,
      createdAt: toDateOrNull(data.createdAt),
      updatedAt: toDateOrNull(data.updatedAt),
    };
  });

  return {
    settings: {
      groupName: meta.groupName,
      subtitle: meta.subtitle,
      updatedAt: meta.updatedAt,
    },
    posts,
    rules,
    milestones,
    isSeededInDb: true,
    meta,
  };
}

export async function createGroup(input: {
  username: string;
  groupName: string;
  subtitle: string;
  visibility: GroupVisibility;
  joinMode: JoinMode;
  ownerId: string;
  ownerName: string;
  useStarterTemplate: boolean;
}): Promise<GroupMeta> {
  const username = normalizeUsername(input.username);
  const formatError = validateUsernameFormat(username);
  if (formatError) throw new Error(formatError);

  const groupName = input.groupName.trim().slice(0, LIMITS.GROUP_NAME_MAX);
  if (!groupName) throw new Error('Group name is required.');

  const subtitle = input.subtitle.trim().slice(0, LIMITS.SUBTITLE_MAX);
  const ownerName = (input.ownerName.trim() || 'Owner').slice(0, LIMITS.OWNER_NAME_MAX);
  const inviteCode = generateInviteCode(10);

  const available = await checkUsernameAvailable(username);
  if (!available) throw new Error(`@${username} is already taken. Choose another username.`);

  const starterPosts = input.useStarterTemplate
    ? DEFAULT_POSTS.map((p) => ({ ...p, personName: null }))
    : [];
  const starterRules = input.useStarterTemplate ? DEFAULT_RULES.slice(0, 6) : [];
  const starterMilestones = input.useStarterTemplate ? DEFAULT_MILESTONES.slice(0, 0) : [];

  const batch = writeBatch(db);

  batch.set(doc(db, 'groups', username), {
    username,
    groupName,
    subtitle,
    ownerId: input.ownerId,
    ownerName,
    visibility: input.visibility,
    joinMode: input.joinMode,
    inviteCode,
    memberCount: 1,
    postCount: starterPosts.length,
    filledCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'groups', username, 'members', input.ownerId), {
    userId: input.ownerId,
    displayName: ownerName,
    role: 'owner',
    assignedPostId: null,
    joinedVia: 'owner',
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', input.ownerId, 'memberships', username), {
    username,
    groupName,
    role: 'owner',
    joinedAt: serverTimestamp(),
  });

  for (const post of starterPosts) {
    batch.set(doc(db, 'groups', username, 'posts', post.id), {
      profession: post.profession,
      personName: post.personName,
      description: post.description,
      icon: post.icon,
      order: post.order,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const rule of starterRules) {
    batch.set(doc(db, 'groups', username, 'rules', rule.id), {
      text: rule.text,
      order: rule.order,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const ms of starterMilestones) {
    batch.set(doc(db, 'groups', username, 'milestones', ms.id), {
      postId: ms.postId,
      text: ms.text,
      completed: ms.completed,
      order: ms.order,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `groups/${username}`);
  }

  return {
    username,
    groupName,
    subtitle,
    ownerId: input.ownerId,
    ownerName,
    visibility: input.visibility,
    joinMode: input.joinMode,
    inviteCode,
    memberCount: 1,
    postCount: starterPosts.length,
    filledCount: 0,
  };
}

export async function updateGroupMeta(
  username: string,
  patch: {
    groupName?: string;
    subtitle?: string;
    visibility?: GroupVisibility;
    joinMode?: JoinMode;
    inviteCode?: string;
    postCount?: number;
    filledCount?: number;
    memberCount?: number;
  }
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.groupName !== undefined) {
    const val = patch.groupName.trim().slice(0, LIMITS.GROUP_NAME_MAX);
    if (!val) throw new Error('Group name is required.');
    payload.groupName = val;
  }
  if (patch.subtitle !== undefined) {
    payload.subtitle = patch.subtitle.trim().slice(0, LIMITS.SUBTITLE_MAX);
  }
  if (patch.visibility !== undefined) payload.visibility = patch.visibility;
  if (patch.joinMode !== undefined) payload.joinMode = patch.joinMode;
  if (patch.inviteCode !== undefined) payload.inviteCode = patch.inviteCode;
  if (patch.postCount !== undefined) payload.postCount = Math.max(0, Math.min(200, patch.postCount));
  if (patch.filledCount !== undefined) payload.filledCount = Math.max(0, Math.min(200, patch.filledCount));
  if (patch.memberCount !== undefined) payload.memberCount = Math.max(1, Math.min(10000, patch.memberCount));

  try {
    await updateDoc(doc(db, 'groups', username), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `groups/${username}`);
  }
}

export async function deleteGroupCompletely(username: string): Promise<void> {
  try {
    const [postsSnap, rulesSnap, msSnap, reqSnap, memSnap] = await Promise.all([
      getDocs(query(collection(db, 'groups', username, 'posts'), limit(200))),
      getDocs(query(collection(db, 'groups', username, 'rules'), limit(200))),
      getDocs(query(collection(db, 'groups', username, 'milestones'), limit(300))),
      getDocs(query(collection(db, 'groups', username, 'joinRequests'), limit(200))),
      getDocs(query(collection(db, 'groups', username, 'members'), limit(200))),
    ]);

    const subBatch = writeBatch(db);
    msSnap.docs.forEach((d) => subBatch.delete(d.ref));
    rulesSnap.docs.forEach((d) => subBatch.delete(d.ref));
    postsSnap.docs.forEach((d) => subBatch.delete(d.ref));
    reqSnap.docs.forEach((d) => subBatch.delete(d.ref));
    memSnap.docs.forEach((d) => {
      if (d.data().role !== 'owner') {
        subBatch.delete(d.ref);
      }
      subBatch.delete(doc(db, 'users', d.id, 'memberships', username));
    });
    await subBatch.commit();

    await deleteDoc(doc(db, 'groups', username));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `groups/${username}`);
  }
}

/* ---------- MEMBERSHIP & JOIN REQUESTS ---------- */

export async function fetchUserGroupState(
  username: string,
  uid: string
): Promise<{ member: GroupMember | null; request: JoinRequest | null }> {
  try {
    const [memSnap, reqSnap] = await Promise.all([
      getDoc(doc(db, 'groups', username, 'members', uid)),
      getDoc(doc(db, 'groups', username, 'joinRequests', uid)),
    ]);

    const member: GroupMember | null = memSnap.exists()
      ? {
          userId: String(memSnap.data().userId ?? memSnap.id),
          displayName: String(memSnap.data().displayName ?? ''),
          role: memSnap.data().role === 'owner' ? 'owner' : 'member',
          assignedPostId:
            typeof memSnap.data().assignedPostId === 'string'
              ? memSnap.data().assignedPostId
              : null,
          joinedVia: memSnap.data().joinedVia ?? 'request',
          joinedAt: toDateOrNull(memSnap.data().joinedAt),
          updatedAt: toDateOrNull(memSnap.data().updatedAt),
        }
      : null;

    const request: JoinRequest | null = reqSnap.exists()
      ? {
          userId: String(reqSnap.data().userId ?? reqSnap.id),
          displayName: String(reqSnap.data().displayName ?? ''),
          preferredPostId:
            typeof reqSnap.data().preferredPostId === 'string'
              ? reqSnap.data().preferredPostId
              : null,
          note: String(reqSnap.data().note ?? ''),
          invited: Boolean(reqSnap.data().invited),
          status:
            reqSnap.data().status === 'approved' || reqSnap.data().status === 'declined'
              ? reqSnap.data().status
              : 'pending',
          createdAt: toDateOrNull(reqSnap.data().createdAt),
          updatedAt: toDateOrNull(reqSnap.data().updatedAt),
        }
      : null;

    return { member, request };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `groups/${username}/members/${uid}`);
  }
}

export async function fetchGroupMembers(username: string): Promise<GroupMember[]> {
  try {
    const q = query(collection(db, 'groups', username, 'members'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          userId: String(data.userId ?? d.id),
          displayName: String(data.displayName ?? 'Member'),
          role: data.role === 'owner' ? 'owner' : 'member',
          assignedPostId:
            typeof data.assignedPostId === 'string' ? data.assignedPostId : null,
          joinedVia: data.joinedVia ?? 'request',
          joinedAt: toDateOrNull(data.joinedAt),
          updatedAt: toDateOrNull(data.updatedAt),
        } as GroupMember;
      })
      .sort((a, b) => {
        if (a.role !== b.role) return a.role === 'owner' ? -1 : 1;
        return (a.joinedAt?.getTime() ?? 0) - (b.joinedAt?.getTime() ?? 0);
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `groups/${username}/members`);
  }
}

export async function fetchJoinRequests(username: string): Promise<JoinRequest[]> {
  try {
    const q = query(collection(db, 'groups', username, 'joinRequests'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          userId: String(data.userId ?? d.id),
          displayName: String(data.displayName ?? 'User'),
          preferredPostId:
            typeof data.preferredPostId === 'string' ? data.preferredPostId : null,
          note: String(data.note ?? ''),
          invited: Boolean(data.invited),
          status:
            data.status === 'approved' || data.status === 'declined' ? data.status : 'pending',
          createdAt: toDateOrNull(data.createdAt),
          updatedAt: toDateOrNull(data.updatedAt),
        } as JoinRequest;
      })
      .sort((a, b) => {
        const weight = (s: string) => (s === 'pending' ? 0 : s === 'approved' ? 1 : 2);
        if (weight(a.status) !== weight(b.status)) return weight(a.status) - weight(b.status);
        return (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0);
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `groups/${username}/joinRequests`);
  }
}

export async function submitJoinRequest(input: {
  username: string;
  userId: string;
  displayName: string;
  preferredPostId: string | null;
  note: string;
  invited: boolean;
  isReapply?: boolean;
}): Promise<void> {
  const displayName = (input.displayName.trim() || 'Member').slice(0, LIMITS.OWNER_NAME_MAX);
  const note = input.note.trim().slice(0, LIMITS.NOTE_MAX);
  const preferredPostId =
    input.preferredPostId && ID_PATTERN.test(input.preferredPostId)
      ? input.preferredPostId
      : null;
  const ref = doc(db, 'groups', input.username, 'joinRequests', input.userId);

  try {
    if (input.isReapply) {
      await updateDoc(ref, {
        displayName,
        preferredPostId,
        note,
        invited: input.invited,
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: input.userId,
        displayName,
        preferredPostId,
        note,
        invited: input.invited,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      input.isReapply ? OperationType.UPDATE : OperationType.CREATE,
      `groups/${input.username}/joinRequests/${input.userId}`
    );
  }
}

export async function cancelJoinRequest(username: string, userId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'groups', username, 'joinRequests', userId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `groups/${username}/joinRequests/${userId}`);
  }
}

export async function joinGroupDirectly(input: {
  meta: GroupMeta;
  userId: string;
  displayName: string;
  mode: 'open' | 'invite';
  inviteCode?: string;
}): Promise<void> {
  const displayName = (input.displayName.trim() || 'Member').slice(0, LIMITS.OWNER_NAME_MAX);
  const batch = writeBatch(db);

  const memberPayload: Record<string, unknown> = {
    userId: input.userId,
    displayName,
    role: 'member',
    assignedPostId: null,
    joinedVia: input.mode,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.mode === 'invite' && input.inviteCode) {
    memberPayload.inviteCode = input.inviteCode;
  }

  batch.set(doc(db, 'groups', input.meta.username, 'members', input.userId), memberPayload);
  batch.update(doc(db, 'groups', input.meta.username), {
    memberCount: input.meta.memberCount + 1,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', input.userId, 'memberships', input.meta.username), {
    username: input.meta.username,
    groupName: input.meta.groupName,
    role: 'member',
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `groups/${input.meta.username}/members/${input.userId}`
    );
  }
}

export async function leaveGroup(meta: GroupMeta, userId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'groups', meta.username, 'members', userId));
  batch.update(doc(db, 'groups', meta.username), {
    memberCount: Math.max(1, meta.memberCount - 1),
    updatedAt: serverTimestamp(),
  });
  batch.delete(doc(db, 'users', userId, 'memberships', meta.username));

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `groups/${meta.username}/members/${userId}`
    );
  }
}

export async function approveJoinRequest(input: {
  meta: GroupMeta;
  request: JoinRequest;
  assignPostId: string | null;
  currentPosts: TeamPost[];
}): Promise<void> {
  const batch = writeBatch(db);

  batch.update(doc(db, 'groups', input.meta.username, 'joinRequests', input.request.userId), {
    status: 'approved',
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'groups', input.meta.username, 'members', input.request.userId), {
    userId: input.request.userId,
    displayName: input.request.displayName,
    role: 'member',
    assignedPostId: input.assignPostId,
    joinedVia: input.request.invited ? 'invite' : 'request',
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', input.request.userId, 'memberships', input.meta.username), {
    username: input.meta.username,
    groupName: input.meta.groupName,
    role: 'member',
    joinedAt: serverTimestamp(),
  });

  let nextFilledCount = input.currentPosts.filter((p) => Boolean(p.personName)).length;
  if (input.assignPostId) {
    const targetPost = input.currentPosts.find((p) => p.id === input.assignPostId);
    if (targetPost) {
      if (!targetPost.personName) nextFilledCount += 1;
      batch.update(doc(db, 'groups', input.meta.username, 'posts', input.assignPostId), {
        personName: input.request.displayName.slice(0, LIMITS.PERSON_NAME_MAX),
        updatedAt: serverTimestamp(),
      });
    }
  }

  batch.update(doc(db, 'groups', input.meta.username), {
    memberCount: input.meta.memberCount + 1,
    filledCount: nextFilledCount,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `groups/${input.meta.username}/joinRequests/${input.request.userId}`
    );
  }
}

export async function declineJoinRequest(username: string, requesterUid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'groups', username, 'joinRequests', requesterUid), {
      status: 'declined',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `groups/${username}/joinRequests/${requesterUid}`
    );
  }
}

export async function removeGroupMember(meta: GroupMeta, member: GroupMember): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'groups', meta.username, 'members', member.userId));
  batch.delete(doc(db, 'users', member.userId, 'memberships', meta.username));
  batch.update(doc(db, 'groups', meta.username), {
    memberCount: Math.max(1, meta.memberCount - 1),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `groups/${meta.username}/members/${member.userId}`
    );
  }
}

export async function assignMemberToPost(
  username: string,
  member: GroupMember,
  postId: string | null
): Promise<void> {
  try {
    await updateDoc(doc(db, 'groups', username, 'members', member.userId), {
      assignedPostId: postId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `groups/${username}/members/${member.userId}`
    );
  }
}

/* ---------- GROUP SUBCOLLECTION CRUD (POSTS / RULES / MILESTONES) ---------- */

export async function createGroupPost(
  username: string,
  input: {
    profession: string;
    personName: string | null;
    description: string;
    icon: PostIcon;
    order: number;
  },
  currentPosts: TeamPost[]
): Promise<string> {
  const id = makeDocId('post');
  const profession = input.profession.trim().slice(0, LIMITS.PROFESSION_MAX);
  const trimmedName = input.personName?.trim() || '';
  const personName = trimmedName ? trimmedName.slice(0, LIMITS.PERSON_NAME_MAX) : null;
  const description = input.description.trim().slice(0, LIMITS.DESCRIPTION_MAX);
  if (!profession || !description) throw new Error('Profession and description are required.');

  const batch = writeBatch(db);
  batch.set(doc(db, 'groups', username, 'posts', id), {
    profession,
    personName,
    description,
    icon: input.icon,
    order: clampOrder(input.order),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  const filled = currentPosts.filter((p) => Boolean(p.personName)).length + (personName ? 1 : 0);
  batch.update(doc(db, 'groups', username), {
    postCount: currentPosts.length + 1,
    filledCount: filled,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `groups/${username}/posts/${id}`);
  }
}

export async function updateGroupPost(
  username: string,
  postId: string,
  input: {
    profession: string;
    personName: string | null;
    description: string;
    icon: PostIcon;
  },
  currentPosts: TeamPost[]
): Promise<void> {
  const profession = input.profession.trim().slice(0, LIMITS.PROFESSION_MAX);
  const trimmedName = input.personName?.trim() || '';
  const personName = trimmedName ? trimmedName.slice(0, LIMITS.PERSON_NAME_MAX) : null;
  const description = input.description.trim().slice(0, LIMITS.DESCRIPTION_MAX);
  if (!profession || !description) throw new Error('Profession and description are required.');

  const filled = currentPosts.reduce((acc, p) => {
    const hasName = p.id === postId ? Boolean(personName) : Boolean(p.personName);
    return acc + (hasName ? 1 : 0);
  }, 0);

  const batch = writeBatch(db);
  batch.update(doc(db, 'groups', username, 'posts', postId), {
    profession,
    personName,
    description,
    icon: input.icon,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'groups', username), {
    filledCount: filled,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `groups/${username}/posts/${postId}`);
  }
}

export async function deleteGroupPostWithMilestones(
  username: string,
  postId: string,
  linkedMilestones: Milestone[],
  currentPosts: TeamPost[]
): Promise<void> {
  const remaining = currentPosts.filter((p) => p.id !== postId);
  const batch = writeBatch(db);
  for (const ms of linkedMilestones) {
    batch.delete(doc(db, 'groups', username, 'milestones', ms.id));
  }
  batch.delete(doc(db, 'groups', username, 'posts', postId));
  batch.update(doc(db, 'groups', username), {
    postCount: remaining.length,
    filledCount: remaining.filter((p) => Boolean(p.personName)).length,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `groups/${username}/posts/${postId}`);
  }
}

export async function swapGroupPostOrders(
  username: string,
  a: TeamPost,
  b: TeamPost
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'groups', username, 'posts', a.id), {
    order: clampOrder(b.order),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'groups', username, 'posts', b.id), {
    order: clampOrder(a.order),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `groups/${username}/posts/${a.id}`);
  }
}

export async function createGroupRule(
  username: string,
  text: string,
  order: number
): Promise<string> {
  const id = makeDocId('rule');
  const trimmed = text.trim().slice(0, LIMITS.RULE_TEXT_MAX);
  if (!trimmed) throw new Error('Rule text is required.');
  try {
    await setDoc(doc(db, 'groups', username, 'rules', id), {
      text: trimmed,
      order: clampOrder(order),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `groups/${username}/rules/${id}`);
  }
}

export async function updateGroupRule(
  username: string,
  id: string,
  text: string
): Promise<void> {
  const trimmed = text.trim().slice(0, LIMITS.RULE_TEXT_MAX);
  if (!trimmed) throw new Error('Rule text is required.');
  try {
    await updateDoc(doc(db, 'groups', username, 'rules', id), {
      text: trimmed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `groups/${username}/rules/${id}`);
  }
}

export async function deleteGroupRule(username: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'groups', username, 'rules', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `groups/${username}/rules/${id}`);
  }
}

export async function swapGroupRuleOrders(
  username: string,
  a: GroupRule,
  b: GroupRule
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'groups', username, 'rules', a.id), {
    order: clampOrder(b.order),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'groups', username, 'rules', b.id), {
    order: clampOrder(a.order),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `groups/${username}/rules/${a.id}`);
  }
}

export async function createGroupMilestone(
  username: string,
  input: { postId: string | null; text: string; completed?: boolean; order: number }
): Promise<string> {
  const id = makeDocId('ms');
  const trimmed = input.text.trim().slice(0, LIMITS.MILESTONE_TEXT_MAX);
  if (!trimmed) throw new Error('Milestone text is required.');
  try {
    await setDoc(doc(db, 'groups', username, 'milestones', id), {
      postId: input.postId,
      text: trimmed,
      completed: Boolean(input.completed),
      order: clampOrder(input.order),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `groups/${username}/milestones/${id}`);
  }
}

export async function updateGroupMilestone(
  username: string,
  id: string,
  input: { postId?: string | null; text?: string; completed?: boolean }
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (input.postId !== undefined) payload.postId = input.postId;
  if (input.text !== undefined) {
    const trimmed = input.text.trim().slice(0, LIMITS.MILESTONE_TEXT_MAX);
    if (!trimmed) throw new Error('Milestone text is required.');
    payload.text = trimmed;
  }
  if (input.completed !== undefined) payload.completed = Boolean(input.completed);
  try {
    await updateDoc(doc(db, 'groups', username, 'milestones', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `groups/${username}/milestones/${id}`);
  }
}

export async function deleteGroupMilestone(username: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'groups', username, 'milestones', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `groups/${username}/milestones/${id}`);
  }
}

export async function swapGroupMilestoneOrders(
  username: string,
  a: Milestone,
  b: Milestone
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'groups', username, 'milestones', a.id), {
    order: clampOrder(b.order),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'groups', username, 'milestones', b.id), {
    order: clampOrder(a.order),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `groups/${username}/milestones/${a.id}`);
  }
}
