import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  DEFAULT_MILESTONES,
  DEFAULT_POSTS,
  DEFAULT_RULES,
  DEFAULT_SETTINGS,
} from '../defaultData';
import {
  ALLOWED_ICONS,
  ID_PATTERN,
  LIMITS,
  type GroupData,
  type GroupRule,
  type Milestone,
  type PostIcon,
  type SiteSettings,
  type TeamPost,
} from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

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

export async function fetchGroupData(): Promise<GroupData> {
  const settingsRef = doc(db, 'settings', 'site');
  let settingsSnap;
  try {
    settingsSnap = await getDoc(settingsRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/site');
  }

  let postsSnap;
  try {
    postsSnap = await getDocs(
      query(collection(db, 'posts'), orderBy('order', 'asc'), limit(100))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'posts');
  }

  let rulesSnap;
  try {
    rulesSnap = await getDocs(
      query(collection(db, 'rules'), orderBy('order', 'asc'), limit(150))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'rules');
  }

  let milestonesSnap;
  try {
    milestonesSnap = await getDocs(
      query(collection(db, 'milestones'), orderBy('order', 'asc'), limit(250))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'milestones');
  }

  const isSeededInDb =
    settingsSnap.exists() ||
    !postsSnap.empty ||
    !rulesSnap.empty ||
    !milestonesSnap.empty;

  if (!isSeededInDb) {
    return {
      settings: { ...DEFAULT_SETTINGS },
      posts: [...DEFAULT_POSTS],
      rules: [...DEFAULT_RULES],
      milestones: [...DEFAULT_MILESTONES],
      isSeededInDb: false,
    };
  }

  const settingsData = settingsSnap.data();
  const settings: SiteSettings = settingsSnap.exists()
    ? {
        groupName: String(settingsData?.groupName ?? DEFAULT_SETTINGS.groupName),
        subtitle: String(settingsData?.subtitle ?? ''),
        updatedAt: toDateOrNull(settingsData?.updatedAt),
      }
    : { ...DEFAULT_SETTINGS };

  const posts: TeamPost[] = postsSnap.docs.map((d) => {
    const data = d.data();
    const rawIcon = String(data.icon ?? 'briefcase') as PostIcon;
    return {
      id: d.id,
      profession: String(data.profession ?? ''),
      personName: typeof data.personName === 'string' && data.personName.trim() ? data.personName : null,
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

  return { settings, posts, rules, milestones, isSeededInDb: true };
}

export async function seedDefaultData(
  existingPosts: TeamPost[] = [],
  existingRules: GroupRule[] = [],
  existingMilestones: Milestone[] = [],
  overwrite = false
): Promise<void> {
  if (overwrite && (existingMilestones.length > 0 || existingRules.length > 0 || existingPosts.length > 0)) {
    const deleteBatch = writeBatch(db);
    for (const ms of existingMilestones) {
      deleteBatch.delete(doc(db, 'milestones', ms.id));
    }
    for (const rule of existingRules) {
      deleteBatch.delete(doc(db, 'rules', rule.id));
    }
    for (const post of existingPosts) {
      deleteBatch.delete(doc(db, 'posts', post.id));
    }
    try {
      await deleteBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'batch-reset-delete');
    }
  }

  const batch = writeBatch(db);

  batch.set(doc(db, 'settings', 'site'), {
    groupName: DEFAULT_SETTINGS.groupName,
    subtitle: DEFAULT_SETTINGS.subtitle,
    updatedAt: serverTimestamp(),
  });

  for (const post of DEFAULT_POSTS) {
    batch.set(doc(db, 'posts', post.id), {
      profession: post.profession,
      personName: post.personName,
      description: post.description,
      icon: post.icon,
      order: post.order,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const rule of DEFAULT_RULES) {
    batch.set(doc(db, 'rules', rule.id), {
      text: rule.text,
      order: rule.order,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const ms of DEFAULT_MILESTONES) {
    batch.set(doc(db, 'milestones', ms.id), {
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
    handleFirestoreError(error, OperationType.WRITE, 'batch-seed');
  }
}

export async function saveSettings(input: { groupName: string; subtitle: string }): Promise<void> {
  const groupName = input.groupName.trim().slice(0, LIMITS.GROUP_NAME_MAX);
  const subtitle = input.subtitle.trim().slice(0, LIMITS.SUBTITLE_MAX);
  if (!groupName) throw new Error('Group name is required.');

  try {
    await setDoc(doc(db, 'settings', 'site'), {
      groupName,
      subtitle,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/site');
  }
}

export async function createPost(input: {
  profession: string;
  personName: string | null;
  description: string;
  icon: PostIcon;
  order: number;
}): Promise<string> {
  const id = makeDocId('post');
  const profession = input.profession.trim().slice(0, LIMITS.PROFESSION_MAX);
  const trimmedName = input.personName?.trim() || '';
  const personName = trimmedName ? trimmedName.slice(0, LIMITS.PERSON_NAME_MAX) : null;
  const description = input.description.trim().slice(0, LIMITS.DESCRIPTION_MAX);

  if (!profession) throw new Error('Profession is required.');
  if (!description) throw new Error('Description is required.');
  if (!ALLOWED_ICONS.includes(input.icon)) throw new Error('Invalid icon selected.');

  try {
    await setDoc(doc(db, 'posts', id), {
      profession,
      personName,
      description,
      icon: input.icon,
      order: clampOrder(input.order),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `posts/${id}`);
  }
}

export async function updatePost(
  id: string,
  input: {
    profession?: string;
    personName?: string | null;
    description?: string;
    icon?: PostIcon;
    order?: number;
  }
): Promise<void> {
  if (!ID_PATTERN.test(id)) throw new Error('Invalid post ID.');
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (input.profession !== undefined) {
    const val = input.profession.trim().slice(0, LIMITS.PROFESSION_MAX);
    if (!val) throw new Error('Profession is required.');
    payload.profession = val;
  }
  if (input.personName !== undefined) {
    const trimmed = input.personName?.trim() || '';
    payload.personName = trimmed ? trimmed.slice(0, LIMITS.PERSON_NAME_MAX) : null;
  }
  if (input.description !== undefined) {
    const val = input.description.trim().slice(0, LIMITS.DESCRIPTION_MAX);
    if (!val) throw new Error('Description is required.');
    payload.description = val;
  }
  if (input.icon !== undefined) {
    if (!ALLOWED_ICONS.includes(input.icon)) throw new Error('Invalid icon selected.');
    payload.icon = input.icon;
  }
  if (input.order !== undefined) {
    payload.order = clampOrder(input.order);
  }

  try {
    await updateDoc(doc(db, 'posts', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `posts/${id}`);
  }
}

export async function deletePostWithMilestones(
  postId: string,
  linkedMilestones: Milestone[]
): Promise<void> {
  if (!ID_PATTERN.test(postId)) throw new Error('Invalid post ID.');
  const batch = writeBatch(db);
  for (const ms of linkedMilestones) {
    batch.delete(doc(db, 'milestones', ms.id));
  }
  batch.delete(doc(db, 'posts', postId));

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `posts/${postId}`);
  }
}

export async function swapPostOrders(a: TeamPost, b: TeamPost): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'posts', a.id), { order: clampOrder(b.order), updatedAt: serverTimestamp() });
  batch.update(doc(db, 'posts', b.id), { order: clampOrder(a.order), updatedAt: serverTimestamp() });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `posts/${a.id}`);
  }
}

export async function createRule(text: string, order: number): Promise<string> {
  const id = makeDocId('rule');
  const trimmed = text.trim().slice(0, LIMITS.RULE_TEXT_MAX);
  if (!trimmed) throw new Error('Rule text is required.');

  try {
    await setDoc(doc(db, 'rules', id), {
      text: trimmed,
      order: clampOrder(order),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rules/${id}`);
  }
}

export async function updateRule(id: string, input: { text?: string; order?: number }): Promise<void> {
  if (!ID_PATTERN.test(id)) throw new Error('Invalid rule ID.');
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (input.text !== undefined) {
    const trimmed = input.text.trim().slice(0, LIMITS.RULE_TEXT_MAX);
    if (!trimmed) throw new Error('Rule text is required.');
    payload.text = trimmed;
  }
  if (input.order !== undefined) {
    payload.order = clampOrder(input.order);
  }
  try {
    await updateDoc(doc(db, 'rules', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rules/${id}`);
  }
}

export async function deleteRule(id: string): Promise<void> {
  if (!ID_PATTERN.test(id)) throw new Error('Invalid rule ID.');
  try {
    await deleteDoc(doc(db, 'rules', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `rules/${id}`);
  }
}

export async function swapRuleOrders(a: GroupRule, b: GroupRule): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'rules', a.id), { order: clampOrder(b.order), updatedAt: serverTimestamp() });
  batch.update(doc(db, 'rules', b.id), { order: clampOrder(a.order), updatedAt: serverTimestamp() });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rules/${a.id}`);
  }
}

export async function createMilestone(input: {
  postId: string | null;
  text: string;
  completed?: boolean;
  order: number;
}): Promise<string> {
  const id = makeDocId('ms');
  const trimmed = input.text.trim().slice(0, LIMITS.MILESTONE_TEXT_MAX);
  if (!trimmed) throw new Error('Milestone text is required.');
  if (input.postId !== null && !ID_PATTERN.test(input.postId)) {
    throw new Error('Invalid target field.');
  }

  try {
    await setDoc(doc(db, 'milestones', id), {
      postId: input.postId,
      text: trimmed,
      completed: Boolean(input.completed),
      order: clampOrder(input.order),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `milestones/${id}`);
  }
}

export async function updateMilestone(
  id: string,
  input: { postId?: string | null; text?: string; completed?: boolean; order?: number }
): Promise<void> {
  if (!ID_PATTERN.test(id)) throw new Error('Invalid milestone ID.');
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (input.postId !== undefined) {
    if (input.postId !== null && !ID_PATTERN.test(input.postId)) {
      throw new Error('Invalid target field.');
    }
    payload.postId = input.postId;
  }
  if (input.text !== undefined) {
    const trimmed = input.text.trim().slice(0, LIMITS.MILESTONE_TEXT_MAX);
    if (!trimmed) throw new Error('Milestone text is required.');
    payload.text = trimmed;
  }
  if (input.completed !== undefined) {
    payload.completed = Boolean(input.completed);
  }
  if (input.order !== undefined) {
    payload.order = clampOrder(input.order);
  }
  try {
    await updateDoc(doc(db, 'milestones', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `milestones/${id}`);
  }
}

export async function deleteMilestone(id: string): Promise<void> {
  if (!ID_PATTERN.test(id)) throw new Error('Invalid milestone ID.');
  try {
    await deleteDoc(doc(db, 'milestones', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `milestones/${id}`);
  }
}

export async function swapMilestoneOrders(a: Milestone, b: Milestone): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'milestones', a.id), { order: clampOrder(b.order), updatedAt: serverTimestamp() });
  batch.update(doc(db, 'milestones', b.id), { order: clampOrder(a.order), updatedAt: serverTimestamp() });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `milestones/${a.id}`);
  }
}
