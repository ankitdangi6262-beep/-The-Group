import { useEffect, useState, type FormEvent } from 'react';
import {
  Calendar,
  CalendarPlus,
  Clock,
  ExternalLink,
  Link2,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  buildWhatsAppCallInviteText,
  buildWhatsAppShareUrl,
  computeMeetingCountdown,
  downloadMeetingIcs,
  downloadWeeklySundayIcs,
  generateCallRoomUrl,
  getNextSundayNoon,
  getWeeklySundayScheduleState,
  isWhatsAppUrl,
  toLocalDateTimeInput,
} from '../lib/callRoom';
import {
  createMeeting,
  deleteMeeting,
  fetchMeetings,
  updateMeeting,
} from '../lib/meetings';
import {
  LIMITS,
  type GroupMeeting,
  type MeetingStatus,
} from '../types';
import { MeetingCallModal } from './MeetingCallModal';

interface MeetingsManagerProps {
  groupUsername: string | null;
  groupName?: string;
  displayName?: string;
  busy: boolean;
  setBusy: (b: boolean) => void;
  notify: (kind: 'success' | 'error', message: string) => void;
}

interface ActiveCallState {
  meeting: GroupMeeting | null;
  title: string;
  roomUrl: string;
  mode: 'video' | 'audio';
}

function extractMsg(err: unknown): string {
  if (err instanceof Error) {
    try {
      const parsed = JSON.parse(err.message);
      if (parsed && typeof parsed.error === 'string') return parsed.error;
    } catch {
      return err.message;
    }
  }
  return 'Something went wrong. Please try again.';
}

export function formatMeetingDate(dateTime: string): string {
  if (!dateTime) return 'Date TBD';
  const parsed = new Date(dateTime);
  if (Number.isNaN(parsed.getTime())) return dateTime;
  try {
    return parsed.toLocaleString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return dateTime;
  }
}

export function MeetingsManager({
  groupUsername,
  groupName = 'NIOR GROUP',
  displayName = 'Owner',
  busy,
  setBusy,
  notify,
}: MeetingsManagerProps) {
  const [meetings, setMeetings] = useState<GroupMeeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dateTime, setDateTime] = useState('');
  const [location, setLocation] = useState('');
  const [meetingLink, setMeetingLink] = useState('');
  const [status, setStatus] = useState<MeetingStatus>('upcoming');

  const loadMeetings = async () => {
    setLoading(true);
    try {
      const list = await fetchMeetings(groupUsername);
      setMeetings(list);
    } catch (err) {
      notify('error', extractMsg(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMeetings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupUsername]);

  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setDateTime('');
    setLocation('');
    setMeetingLink('');
    setStatus('upcoming');
    setEditingId(null);
    setShowCreate(false);
  };

  const openCreateForm = () => {
    resetForm();
    setMeetingLink(generateCallRoomUrl(groupUsername));
    setShowCreate(true);
  };

  const applySundayNoonPreset = () => {
    setTitle('Weekly Sunday Meeting');
    setDateTime(toLocalDateTimeInput(getNextSundayNoon()));
    setLocation('Online Call');
    setMeetingLink(generateCallRoomUrl(groupUsername, 'sunday-12pm'));
    setDescription('Repeats every Sunday at 12:00 PM.');
  };

  const startEdit = (m: GroupMeeting) => {
    setShowCreate(false);
    setEditingId(m.id);
    setTitle(m.title);
    setDescription(m.description);
    setDateTime(m.dateTime);
    setLocation(m.location);
    setMeetingLink(m.meetingLink);
    setStatus(m.status);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      notify('error', 'Meeting title is required.');
      return;
    }
    setBusy(true);
    try {
      if (editingId) {
        await updateMeeting(groupUsername, editingId, {
          title,
          description,
          dateTime,
          location,
          meetingLink,
          status,
        });
        notify('success', 'Meeting updated.');
      } else {
        await createMeeting(groupUsername, {
          title,
          description,
          dateTime,
          location,
          meetingLink,
          status,
        });
        notify('success', 'Meeting scheduled.');
      }
      resetForm();
      await loadMeetings();
    } catch (err) {
      notify('error', extractMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const handleStartInstantCall = async (mode: 'video' | 'audio') => {
    const roomUrl = generateCallRoomUrl(groupUsername);
    const localDateTime = toLocalDateTimeInput(new Date());
    const callTitle = mode === 'audio' ? 'Quick Voice Call' : 'Quick Group Call';
    const descriptionText = 'Instant live call started from Admin Studio.';
    setBusy(true);
    try {
      const createdId = await createMeeting(groupUsername, {
        title: callTitle,
        description: descriptionText,
        dateTime: localDateTime,
        location: 'Online Call',
        meetingLink: roomUrl,
        status: 'upcoming',
      });
      await loadMeetings();
      const createdMeeting: GroupMeeting = {
        id: createdId,
        title: callTitle,
        description: descriptionText,
        dateTime: localDateTime,
        location: 'Online Call',
        meetingLink: roomUrl,
        status: 'upcoming',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      setActiveCall({
        meeting: createdMeeting,
        title: createdMeeting.title,
        roomUrl: createdMeeting.meetingLink,
        mode,
      });
    } catch (err) {
      notify('error', extractMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const handleJoinMeetingCall = (m: GroupMeeting, mode: 'video' | 'audio') => {
    const roomUrl = m.meetingLink || generateCallRoomUrl(groupUsername, m.id);
    setActiveCall({
      meeting: m,
      title: m.title,
      roomUrl,
      mode,
    });
  };

  const handleQuickStatus = async (m: GroupMeeting, nextStatus: MeetingStatus) => {
    setBusy(true);
    try {
      await updateMeeting(groupUsername, m.id, { status: nextStatus });
      await loadMeetings();
      notify('success', `Marked "${m.title}" as ${nextStatus}.`);
    } catch (err) {
      notify('error', extractMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (m: GroupMeeting) => {
    setBusy(true);
    try {
      await deleteMeeting(groupUsername, m.id);
      setConfirmDeleteId(null);
      await loadMeetings();
      notify('success', `Deleted "${m.title}".`);
    } catch (err) {
      notify('error', extractMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const renderForm = () => (
    <form
      onSubmit={handleSave}
      className="mb-4 rounded-3xl bg-[#16183b]/95 p-5 ring-1 ring-[#22d3ee]/50"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-sm font-bold tracking-[0.12em] text-[#5ee7ff]">
          {editingId ? 'EDIT MEETING' : 'SCHEDULE NEW MEETING'}
        </h3>
        <div className="flex items-center gap-2">
          {!editingId && (
            <button
              type="button"
              onClick={applySundayNoonPreset}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#f5b921]/15 px-3 py-1 text-[11px] font-bold text-[#ffd94d] ring-1 ring-[#f5b921]/45 hover:bg-[#f5b921]/25"
            >
              <Calendar className="h-3 w-3" aria-hidden="true" />
              <span>Sunday 12:00 PM</span>
            </button>
          )}
          <button
            type="button"
            onClick={resetForm}
            aria-label="Cancel"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#9aa3c7] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">Meeting Title</span>
          <input
            type="text"
            required
            maxLength={LIMITS.MEETING_TITLE_MAX}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Monthly Strategy Call"
            className="w-full rounded-xl bg-[#0d0f26] px-3.5 py-2.5 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#22d3ee]"
          />
        </label>

        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">Date &amp; Time</span>
          <input
            type="datetime-local"
            value={dateTime}
            onChange={(e) => setDateTime(e.target.value)}
            className="w-full rounded-xl bg-[#0d0f26] px-3.5 py-2.5 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#22d3ee]"
          />
        </label>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">
            Location (optional)
          </span>
          <input
            type="text"
            maxLength={LIMITS.MEETING_LOCATION_MAX}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g. Online / Office Room 2"
            className="w-full rounded-xl bg-[#0d0f26] px-3.5 py-2.5 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#22d3ee]"
          />
        </label>

        <div className="block">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="meeting-join-link" className="text-xs font-medium text-[#aab3d9]">
              Join Link (WhatsApp Call / Jitsi / Meet)
            </label>
            <button
              type="button"
              onClick={() => setMeetingLink(generateCallRoomUrl(groupUsername))}
              className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#5ee7ff] hover:text-[#ffd94d]"
            >
              <Link2 className="h-3 w-3" aria-hidden="true" />
              <span>Generate Link</span>
            </button>
          </div>
          <input
            id="meeting-join-link"
            type="url"
            maxLength={LIMITS.MEETING_LINK_MAX}
            value={meetingLink}
            onChange={(e) => setMeetingLink(e.target.value)}
            placeholder="https://call.whatsapp.com/... or https://meet.jit.si/..."
            className="w-full rounded-xl bg-[#0d0f26] px-3.5 py-2.5 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#22d3ee]"
          />
          <p className="mt-1 text-[11px] text-[#9aa3c7]">
            Tip: In WhatsApp → Calls → Create Call Link, paste the link here to launch WhatsApp calls directly.
          </p>
        </div>
      </div>

      <label className="mt-4 block">
        <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">
          Agenda / Notes (optional)
        </span>
        <textarea
          rows={2}
          maxLength={LIMITS.MEETING_DESC_MAX}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Key topics to discuss in this meeting"
          className="w-full resize-none rounded-xl bg-[#0d0f26] px-3.5 py-2.5 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#22d3ee]"
        />
      </label>

      {editingId && (
        <label className="mt-4 block max-w-xs">
          <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">Status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as MeetingStatus)}
            className="min-h-10 w-full rounded-xl bg-[#0d0f26] px-3 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#22d3ee]"
          >
            <option value="upcoming">Upcoming</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-2.5">
        <button
          type="submit"
          disabled={busy}
          className="font-display inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-5 text-xs font-black tracking-[0.12em] text-[#10131f] disabled:opacity-60"
        >
          <Save className="h-4 w-4" aria-hidden="true" />
          <span>{busy ? 'SAVING…' : editingId ? 'UPDATE MEETING' : 'CREATE MEETING'}</span>
        </button>
        <button
          type="button"
          onClick={resetForm}
          className="min-h-10 cursor-pointer rounded-full bg-[#0d0f26] px-4 text-xs font-semibold text-[#aab3d9] ring-1 ring-[#2e3266] hover:text-white"
        >
          Cancel
        </button>
      </div>
    </form>
  );

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-sm font-bold tracking-[0.14em] text-[#aab3d9]">
          MANAGE MEETINGS ({meetings.length})
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleStartInstantCall('video')}
            className="font-display inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#2ee6a8]/15 px-3.5 text-xs font-black tracking-[0.08em] text-[#2ee6a8] ring-1 ring-[#2ee6a8]/55 hover:bg-[#2ee6a8]/25 disabled:opacity-50"
          >
            <Video className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Start Call Now</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleStartInstantCall('audio')}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#ffd94d]/15 px-3.5 text-xs font-bold text-[#ffd94d] ring-1 ring-[#f5b921]/45 hover:bg-[#ffd94d]/25 disabled:opacity-50"
          >
            <Phone className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Voice Call</span>
          </button>
          <button
            type="button"
            disabled={loading || busy}
            onClick={loadMeetings}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#141636] px-3.5 text-xs font-semibold text-[#5ee7ff] ring-1 ring-[#22d3ee]/40 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          {!showCreate && !editingId && (
            <button
              type="button"
              onClick={openCreateForm}
              className="font-display inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-4 text-xs font-black tracking-[0.1em] text-[#10131f]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>ADD MEETING</span>
            </button>
          )}
        </div>
      </div>

      {(showCreate || editingId) && renderForm()}

      {(() => {
        const sunday = getWeeklySundayScheduleState(nowMs);
        const sundayRoomUrl = generateCallRoomUrl(groupUsername, 'sunday-12pm');
        return (
          <div
            className={`mb-4 rounded-3xl bg-[#12142e]/92 p-4 ring-1 sm:p-5 ${
              sunday.phase === 'live' ? 'ring-[#2ee6a8]/70' : 'ring-[#f5b921]/50'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-sm font-bold text-white sm:text-base">
                    Every Sunday Meeting
                  </h3>
                  <span className="text-xs font-semibold text-[#ffd94d]">
                    · Weekly · 12:00 PM
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
                  {sunday.phase === 'live' ? (
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#2ee6a8]">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-[#2ee6a8]" />
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      LIVE NOW · {sunday.countdown.label}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#ffd94d]">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      Starts in {sunday.countdown.label}
                    </span>
                  )}
                  <span className="text-[#c6cbf0]">Next: {sunday.formattedDate}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setActiveCall({
                      meeting: null,
                      title: `${groupName} — Sunday 12:00 PM`,
                      roomUrl: sundayRoomUrl,
                      mode: 'video',
                    })
                  }
                  className="font-display inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-3.5 text-[11px] font-black tracking-[0.08em] text-[#10131f]"
                >
                  <Video className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Video Call</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveCall({
                      meeting: null,
                      title: `${groupName} — Sunday 12:00 PM`,
                      roomUrl: sundayRoomUrl,
                      mode: 'audio',
                    })
                  }
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[#141636] px-3 text-xs font-semibold text-[#ffd94d] ring-1 ring-[#f5b921]/45 hover:bg-[#f5b921]/15"
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Voice Call</span>
                </button>
                <a
                  href={buildWhatsAppShareUrl(
                    buildWhatsAppCallInviteText({
                      title: 'Every Sunday Meeting (12:00 PM)',
                      groupName,
                      whenLabel: sunday.formattedDate,
                      roomUrl: sundayRoomUrl,
                    })
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Send Sunday 12:00 PM meeting invite on WhatsApp"
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-[#25D366]/15 px-3 text-xs font-bold text-[#4ade80] ring-1 ring-[#25D366]/50 hover:bg-[#25D366]/25"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={() => downloadWeeklySundayIcs(groupName, sundayRoomUrl)}
                  title="Download weekly Sunday 12:00 PM calendar invite (.ics)"
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-[#0d0f26] px-3 text-xs font-medium text-[#c6cbf0] ring-1 ring-[#2e3266] hover:text-[#5ee7ff]"
                >
                  <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>.ics</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {loading && meetings.length === 0 ? (
        <p className="py-10 text-center text-sm text-[#9aa3c7]">Loading meetings…</p>
      ) : meetings.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#2e3266] bg-[#0d0f26]/60 px-6 py-10 text-center">
          <Calendar className="mx-auto mb-2 h-6 w-6 text-[#9aa3c7]" aria-hidden="true" />
          <p className="text-sm text-[#c6cbf0]">No meetings scheduled yet.</p>
          <p className="mt-1 text-xs text-[#9aa3c7]">
            Click Add Meeting to schedule a session, or Start Call Now to jump straight into a call.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {meetings.map((m) => {
            const countdown =
              m.status === 'upcoming' ? computeMeetingCountdown(m.dateTime, nowMs) : null;
            return (
              <li
                key={m.id}
                className={`rounded-3xl bg-[#12142e]/92 p-4 ring-1 sm:p-5 ${
                  countdown?.phase === 'live'
                    ? 'ring-[#2ee6a8]/65'
                    : m.status === 'upcoming'
                      ? 'ring-[#22d3ee]/50'
                      : m.status === 'completed'
                        ? 'ring-[#2ee6a8]/35'
                        : 'ring-[#fb7185]/35'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-sm font-bold text-white sm:text-base">
                        {m.title}
                      </h3>
                      <span
                        className={`text-xs font-semibold capitalize ${
                          m.status === 'upcoming'
                            ? 'text-[#5ee7ff]'
                            : m.status === 'completed'
                              ? 'text-[#2ee6a8]'
                              : 'text-[#fb8fa5]'
                        }`}
                      >
                        · {m.status}
                      </span>
                    </div>

                    {countdown && countdown.phase !== 'none' && (
                      <div className="mt-2 flex items-center gap-1.5 text-xs font-bold tabular-nums">
                        {countdown.phase === 'live' ? (
                          <span className="inline-flex items-center gap-1.5 text-[#2ee6a8]">
                            <span className="h-2 w-2 animate-pulse rounded-full bg-[#2ee6a8]" />
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            LIVE · {countdown.label}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[#ffd94d]">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            Starts in {countdown.label}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#c6cbf0]">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-[#ffd94d]" aria-hidden="true" />
                        {formatMeetingDate(m.dateTime)}
                      </span>
                      {m.location && (
                        <span className="inline-flex items-center gap-1 text-[#9aa3c7]">
                          <MapPin className="h-3.5 w-3.5 text-[#5ee7ff]" aria-hidden="true" />
                          {m.location}
                        </span>
                      )}
                    </div>

                    {m.description && (
                      <p className="mt-2 break-words text-xs leading-relaxed text-[#9aa3c7] sm:text-sm">
                        {m.description}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {m.status !== 'cancelled' && isWhatsAppUrl(m.meetingLink) ? (
                        <button
                          type="button"
                          onClick={() => handleJoinMeetingCall(m, 'audio')}
                          className="font-display inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[#25D366] px-3.5 text-[11px] font-black tracking-[0.06em] text-[#062412]"
                        >
                          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>WhatsApp Call</span>
                        </button>
                      ) : (
                        m.status !== 'cancelled' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleJoinMeetingCall(m, 'video')}
                              className="font-display inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-3.5 text-[11px] font-black tracking-[0.08em] text-[#10131f]"
                            >
                              <Video className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Video Call</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleJoinMeetingCall(m, 'audio')}
                              className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[#141636] px-3 text-xs font-semibold text-[#ffd94d] ring-1 ring-[#f5b921]/45 hover:bg-[#f5b921]/15"
                            >
                              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Voice Call</span>
                            </button>
                          </>
                        )
                      )}

                      <a
                        href={buildWhatsAppShareUrl(
                          buildWhatsAppCallInviteText({
                            title: m.title,
                            groupName,
                            whenLabel: formatMeetingDate(m.dateTime),
                            roomUrl: m.meetingLink || generateCallRoomUrl(groupUsername, m.id),
                          })
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Share meeting invite on WhatsApp"
                        className="inline-flex min-h-8 items-center gap-1 rounded-full bg-[#25D366]/15 px-3 text-xs font-bold text-[#4ade80] ring-1 ring-[#25D366]/50 hover:bg-[#25D366]/25"
                      >
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Share</span>
                      </a>

                      {m.dateTime && (
                        <button
                          type="button"
                          onClick={() => downloadMeetingIcs(m, groupName)}
                          title="Download calendar invite (.ics)"
                          className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-[#0d0f26] px-3 text-xs font-medium text-[#c6cbf0] ring-1 ring-[#2e3266] hover:text-[#5ee7ff]"
                        >
                          <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>.ics</span>
                        </button>
                      )}

                      {m.meetingLink && (
                        <a
                          href={m.meetingLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-8 items-center gap-1 px-2 text-xs font-semibold text-[#5ee7ff] hover:underline"
                        >
                          <span>Open Link</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <select
                      value={m.status}
                      disabled={busy}
                      onChange={(e) => handleQuickStatus(m, e.target.value as MeetingStatus)}
                      aria-label={`Status for ${m.title}`}
                      className="min-h-8 rounded-xl bg-[#0d0f26] px-2 text-xs text-white ring-1 ring-[#2e3266]"
                    >
                      <option value="upcoming">Upcoming</option>
                      <option value="completed">Completed</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => startEdit(m)}
                      aria-label={`Edit ${m.title}`}
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-[#0d0f26] text-[#ffd94d] ring-1 ring-[#f5b921]/40"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDeleteId(confirmDeleteId === m.id ? null : m.id)}
                      aria-label={`Delete ${m.title}`}
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-[#0d0f26] text-[#fb8fa5] ring-1 ring-[#fb7185]/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {confirmDeleteId === m.id && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#fb7185]/10 px-4 py-2.5 ring-1 ring-[#fb7185]/40">
                    <p className="text-xs text-[#fb8fa5]">
                      Delete meeting <strong>{m.title}</strong>?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(m)}
                        className="cursor-pointer rounded-full bg-[#fb7185] px-3 py-1 text-xs font-bold text-[#10131f]"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="cursor-pointer rounded-full bg-[#0d0f26] px-3 py-1 text-xs font-medium text-[#aab3d9]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {activeCall && (
        <MeetingCallModal
          title={activeCall.title}
          groupName={groupName}
          roomUrl={activeCall.roomUrl}
          initialMode={activeCall.mode}
          displayName={displayName}
          canEndMeeting={Boolean(activeCall.meeting && activeCall.meeting.status !== 'completed')}
          onClose={() => setActiveCall(null)}
          onMarkCompleted={
            activeCall.meeting
              ? async () => {
                  const target = activeCall.meeting!;
                  await updateMeeting(groupUsername, target.id, { status: 'completed' });
                  await loadMeetings();
                  notify('success', `Marked "${target.title}" as completed.`);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
