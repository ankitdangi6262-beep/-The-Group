import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore';
import {
  ID_PATTERN,
  LIMITS,
  type GroupMeeting,
  type MeetingStatus,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';

function toDateOrNull(val: unknown): Date | null {
  if (val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate();
  }
  return null;
}

function makeMeetingId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `mtg-${Date.now().toString(36)}-${rand}`;
}

function meetingsColRef(groupUsername: string | null) {
  return groupUsername
    ? collection(db, 'groups', groupUsername, 'meetings')
    : collection(db, 'meetings');
}

function meetingDocRef(groupUsername: string | null, meetingId: string) {
  return groupUsername
    ? doc(db, 'groups', groupUsername, 'meetings', meetingId)
    : doc(db, 'meetings', meetingId);
}

function meetingsPath(groupUsername: string | null): string {
  return groupUsername ? `groups/${groupUsername}/meetings` : 'meetings';
}

export function sanitizeMeetingLink(raw: string): string {
  const trimmed = raw.trim().slice(0, LIMITS.MEETING_LINK_MAX);
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  throw new Error('Meeting link must start with https:// or http://');
}

function normalizeStatus(raw: unknown): MeetingStatus {
  if (raw === 'completed' || raw === 'cancelled') return raw;
  return 'upcoming';
}

export function sortMeetings(meetings: GroupMeeting[]): GroupMeeting[] {
  const weight = (s: MeetingStatus) => (s === 'upcoming' ? 0 : s === 'completed' ? 1 : 2);
  return [...meetings].sort((a, b) => {
    if (weight(a.status) !== weight(b.status)) {
      return weight(a.status) - weight(b.status);
    }
    const ta = a.dateTime ? Date.parse(a.dateTime) : NaN;
    const tb = b.dateTime ? Date.parse(b.dateTime) : NaN;
    if (!Number.isNaN(ta) && !Number.isNaN(tb)) {
      return a.status === 'upcoming' ? ta - tb : tb - ta;
    }
    if (!Number.isNaN(ta)) return -1;
    if (!Number.isNaN(tb)) return 1;
    return (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
  });
}

export async function fetchMeetings(groupUsername: string | null): Promise<GroupMeeting[]> {
  const colPath = meetingsPath(groupUsername);
  try {
    const snap = await getDocs(query(meetingsColRef(groupUsername), limit(100)));
    const items: GroupMeeting[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title ?? ''),
        description: String(data.description ?? ''),
        dateTime: String(data.dateTime ?? ''),
        location: String(data.location ?? ''),
        meetingLink: String(data.meetingLink ?? ''),
        status: normalizeStatus(data.status),
        createdAt: toDateOrNull(data.createdAt),
        updatedAt: toDateOrNull(data.updatedAt),
      };
    });
    return sortMeetings(items);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function createMeeting(
  groupUsername: string | null,
  input: {
    title: string;
    description: string;
    dateTime: string;
    location: string;
    meetingLink: string;
    status?: MeetingStatus;
  }
): Promise<string> {
  const id = makeMeetingId();
  const title = input.title.trim().slice(0, LIMITS.MEETING_TITLE_MAX);
  if (!title) throw new Error('Meeting title is required.');
  const description = input.description.trim().slice(0, LIMITS.MEETING_DESC_MAX);
  const dateTime = input.dateTime.trim().slice(0, 60);
  const location = input.location.trim().slice(0, LIMITS.MEETING_LOCATION_MAX);
  const meetingLink = sanitizeMeetingLink(input.meetingLink);
  const status = normalizeStatus(input.status);
  const path = `${meetingsPath(groupUsername)}/${id}`;

  try {
    await setDoc(meetingDocRef(groupUsername, id), {
      title,
      description,
      dateTime,
      location,
      meetingLink,
      status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMeeting(
  groupUsername: string | null,
  id: string,
  input: {
    title?: string;
    description?: string;
    dateTime?: string;
    location?: string;
    meetingLink?: string;
    status?: MeetingStatus;
  }
): Promise<void> {
  if (!ID_PATTERN.test(id)) throw new Error('Invalid meeting ID.');
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (input.title !== undefined) {
    const title = input.title.trim().slice(0, LIMITS.MEETING_TITLE_MAX);
    if (!title) throw new Error('Meeting title is required.');
    payload.title = title;
  }
  if (input.description !== undefined) {
    payload.description = input.description.trim().slice(0, LIMITS.MEETING_DESC_MAX);
  }
  if (input.dateTime !== undefined) {
    payload.dateTime = input.dateTime.trim().slice(0, 60);
  }
  if (input.location !== undefined) {
    payload.location = input.location.trim().slice(0, LIMITS.MEETING_LOCATION_MAX);
  }
  if (input.meetingLink !== undefined) {
    payload.meetingLink = sanitizeMeetingLink(input.meetingLink);
  }
  if (input.status !== undefined) {
    payload.status = normalizeStatus(input.status);
  }

  try {
    await updateDoc(meetingDocRef(groupUsername, id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${meetingsPath(groupUsername)}/${id}`);
  }
}

export async function deleteMeeting(
  groupUsername: string | null,
  id: string
): Promise<void> {
  if (!ID_PATTERN.test(id)) throw new Error('Invalid meeting ID.');
  try {
    await deleteDoc(meetingDocRef(groupUsername, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${meetingsPath(groupUsername)}/${id}`);
  }
}
