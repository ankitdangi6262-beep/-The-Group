import type { GroupMeeting } from '../types';

function slugify(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

/**
 * Generates a unique, real, zero-setup Jitsi Meet room URL for video or voice calls.
 */
export function generateCallRoomUrl(groupUsername: string | null, seed?: string): string {
  const groupSlug = slugify(groupUsername || 'nior-group') || 'nior-group';
  const suffix = seed
    ? slugify(seed)
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return `https://meet.jit.si/nior-${groupSlug}-${suffix}`;
}

/**
 * Builds an embeddable call URL that disables the welcome lobby and respects audio-only mode.
 */
export function buildCallEmbedUrl(baseUrl: string, audioOnly: boolean, displayName?: string): string {
  const cleanBase = baseUrl.split('#')[0];
  const hashParts = [
    'config.prejoinPageEnabled=false',
    `config.startWithVideoMuted=${audioOnly ? 'true' : 'false'}`,
    'config.startWithAudioMuted=false',
    'config.disableDeepLinking=true',
    'interfaceConfig.SHOW_JITSI_WATERMARK=false',
    'interfaceConfig.SHOW_BRAND_WATERMARK=false',
  ];
  if (displayName?.trim()) {
    hashParts.push(`userInfo.displayName="${encodeURIComponent(displayName.trim())}"`);
  }
  return `${cleanBase}#${hashParts.join('&')}`;
}

export function isJitsiUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname === 'meet.jit.si' || parsed.hostname.endsWith('.jit.si');
  } catch {
    return false;
  }
}

export function isWhatsAppUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'call.whatsapp.com' ||
      host === 'chat.whatsapp.com' ||
      host === 'wa.me' ||
      host === 'api.whatsapp.com' ||
      host.endsWith('.whatsapp.com')
    );
  } catch {
    return false;
  }
}

export function buildWhatsAppCallInviteText(params: {
  title: string;
  groupName: string;
  whenLabel: string;
  roomUrl: string;
}): string {
  const lines = [
    `*${params.groupName}* — ${params.title}`,
    params.whenLabel ? `Time: ${params.whenLabel}` : '',
    `Join Call: ${params.roomUrl}`,
  ].filter(Boolean);
  return lines.join('\n');
}

export function buildWhatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export interface CountdownState {
  phase: 'scheduled' | 'live' | 'none';
  diffMs: number;
  label: string;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export function computeMeetingCountdown(dateTime: string, nowMs: number): CountdownState {
  if (!dateTime) {
    return { phase: 'none', diffMs: 0, label: 'Time TBD', days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const targetMs = Date.parse(dateTime);
  if (Number.isNaN(targetMs)) {
    return { phase: 'none', diffMs: 0, label: dateTime, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }

  const diffMs = targetMs - nowMs;
  if (diffMs > 0) {
    const totalSec = Math.floor(diffMs / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    const label =
      days > 0
        ? `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`
        : hours > 0
          ? `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`
          : `${pad(minutes)}m ${pad(seconds)}s`;
    return { phase: 'scheduled', diffMs, label, days, hours, minutes, seconds };
  }

  // Meeting time has arrived — show elapsed time
  const elapsedSec = Math.floor(Math.abs(diffMs) / 1000);
  const hours = Math.floor(elapsedSec / 3600);
  const minutes = Math.floor((elapsedSec % 3600) / 60);
  const seconds = elapsedSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const label = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return { phase: 'live', diffMs, label, days: 0, hours, minutes, seconds };
}

export function formatTimerSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Plays a gentle two-tone chime via Web Audio API when a meeting countdown completes.
 */
export function playTimerChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.5);
    });
  } catch {
    // Ignore audio permission/context issues
  }
}

function toIcsUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

export function downloadMeetingIcs(meeting: GroupMeeting, groupName: string): void {
  const start = meeting.dateTime ? new Date(meeting.dateTime) : new Date();
  if (Number.isNaN(start.getTime())) return;
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Aurex//Meetings//EN',
    'BEGIN:VEVENT',
    `UID:${meeting.id}@nior-group`,
    `DTSTAMP:${toIcsUtc(new Date())}`,
    `DTSTART:${toIcsUtc(start)}`,
    `DTEND:${toIcsUtc(end)}`,
    `SUMMARY:${esc(`${groupName}: ${meeting.title}`)}`,
    meeting.description ? `DESCRIPTION:${esc(meeting.description + (meeting.meetingLink ? `\nJoin: ${meeting.meetingLink}` : ''))}` : '',
    meeting.location || meeting.meetingLink ? `LOCATION:${esc(meeting.location || meeting.meetingLink)}` : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slugify(meeting.title) || 'meeting'}.ics`;
  link.click();
  URL.revokeObjectURL(url);
}

export function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Returns the next Sunday at 12:00 PM local time.
 * During Sunday 12:00–1:00 PM, returns today's 12:00 PM so the UI displays LIVE.
 */
export function getNextSundayNoon(nowMs: number = Date.now()): Date {
  const now = new Date(nowMs);
  const candidate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    12,
    0,
    0,
    0
  );
  const day = now.getDay(); // 0 = Sunday
  if (day === 0) {
    // Live window: Sunday 12:00 PM to 1:00 PM
    if (nowMs <= candidate.getTime() + 60 * 60 * 1000) {
      return candidate;
    }
    candidate.setDate(candidate.getDate() + 7);
    return candidate;
  }
  const daysUntilSunday = 7 - day;
  candidate.setDate(candidate.getDate() + daysUntilSunday);
  return candidate;
}

export interface WeeklySundayState {
  phase: 'scheduled' | 'live';
  target: Date;
  countdown: CountdownState;
  formattedDate: string;
}

export function getWeeklySundayScheduleState(nowMs: number): WeeklySundayState {
  const target = getNextSundayNoon(nowMs);
  const countdown = computeMeetingCountdown(target.toISOString(), nowMs);
  const phase: 'scheduled' | 'live' = countdown.phase === 'live' ? 'live' : 'scheduled';
  let formattedDate: string;
  try {
    formattedDate = target.toLocaleString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    formattedDate = 'Sunday, 12:00 PM';
  }
  return { phase, target, countdown, formattedDate };
}

export function downloadWeeklySundayIcs(groupName: string, roomUrl: string): void {
  const start = getNextSundayNoon();
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Aurex//Meetings//EN',
    'BEGIN:VEVENT',
    `UID:weekly-sunday-12pm-${slugify(groupName) || 'nior-group'}@nior-group`,
    `DTSTAMP:${toIcsUtc(new Date())}`,
    `DTSTART:${toIcsUtc(start)}`,
    `DTEND:${toIcsUtc(end)}`,
    'RRULE:FREQ=WEEKLY;BYDAY=SU',
    `SUMMARY:${esc(`${groupName}: Weekly Sunday Meeting`)}`,
    `DESCRIPTION:${esc(`Recurring meeting every Sunday at 12:00 PM.\nJoin: ${roomUrl}`)}`,
    `LOCATION:${esc(roomUrl)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slugify(groupName) || 'nior-group'}-sunday-12pm.ics`;
  link.click();
  URL.revokeObjectURL(url);
}

