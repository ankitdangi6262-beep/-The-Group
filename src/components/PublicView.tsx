import { useEffect, useState, type FormEvent } from 'react';
import { signInWithPopup, type User } from 'firebase/auth';
import {
  Briefcase,
  Calendar,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Flag,
  Link2,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  ShieldAlert,
  UserPlus,
  Users,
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
  getWeeklySundayScheduleState,
  isWhatsAppUrl,
} from '../lib/callRoom';
import { auth, googleProvider } from '../lib/firebase';
import {
  buildGroupUrl,
  buildInviteUrl,
  cancelJoinRequest,
  fetchUserGroupState,
  joinGroupDirectly,
  leaveGroup,
  submitJoinRequest,
} from '../lib/groups';
import { ICON_MAP } from '../lib/icons';
import { fetchMeetings, updateMeeting } from '../lib/meetings';
import {
  LIMITS,
  type GroupData,
  type GroupMeeting,
  type GroupMember,
  type JoinRequest,
  type Milestone,
  type PublicTab,
  type TeamPost,
} from '../types';
import { MeetingCallModal } from './MeetingCallModal';
import { formatMeetingDate } from './MeetingsManager';

interface PublicViewProps {
  data: GroupData | null;
  loading: boolean;
  error: string | null;
  user: User | null;
  inviteCodeParam: string | null;
  onRetry: () => void;
  onOpenAdmin: () => void;
  onOpenGroups: () => void;
  isOwner: boolean;
}

const TABS: { id: PublicTab; label: string }[] = [
  { id: 'team', label: 'TEAM' },
  { id: 'rules', label: 'RULES' },
  { id: 'milestone', label: 'MILESTONE' },
  { id: 'meetings', label: 'MEETINGS' },
];

export function PublicView({
  data,
  loading,
  error,
  user,
  inviteCodeParam,
  onRetry,
  onOpenAdmin,
  onOpenGroups,
  isOwner,
}: PublicViewProps) {
  const [activeTab, setActiveTab] = useState<PublicTab>('team');
  const [memberState, setMemberState] = useState<GroupMember | null>(null);
  const [requestState, setRequestState] = useState<JoinRequest | null>(null);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [meetings, setMeetings] = useState<GroupMeeting[]>([]);
  const [meetingsLoading, setMeetingsLoading] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeCall, setActiveCall] = useState<{
    meeting: GroupMeeting | null;
    title: string;
    roomUrl: string;
    mode: 'video' | 'audio';
  } | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  const meta = data?.meta ?? null;
  const posts = data?.posts ?? [];
  const rules = data?.rules ?? [];
  const milestones = data?.milestones ?? [];
  const groupName = data?.settings.groupName || 'NIOR GROUP';
  const subtitle = data?.settings.subtitle || '';

  const filledCount = posts.filter((p) => Boolean(p.personName)).length;
  const vacantCount = posts.length - filledCount;
  const percent = posts.length > 0 ? Math.round((filledCount / posts.length) * 100) : 0;

  const hasValidInvite = Boolean(
    meta && inviteCodeParam && inviteCodeParam === meta.inviteCode
  );

  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), 3500);
    return () => window.clearTimeout(t);
  }, [feedback]);

  const loadMembership = async () => {
    if (!meta || !user) {
      setMemberState(null);
      setRequestState(null);
      return;
    }
    try {
      const state = await fetchUserGroupState(meta.username, user.uid);
      setMemberState(state.member);
      setRequestState(state.request);
    } catch {
      // Non-fatal on public view
    }
  };

  useEffect(() => {
    loadMembership();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta?.username, user?.uid]);

  const loadMeetings = async () => {
    setMeetingsLoading(true);
    try {
      const list = await fetchMeetings(meta?.username ?? null);
      setMeetings(list);
    } catch {
      // Non-fatal; empty state displayed
    } finally {
      setMeetingsLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab !== 'meetings') return;
    loadMeetings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, meta?.username]);

  useEffect(() => {
    if (activeTab !== 'meetings') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeTab]);

  const handleCopyLink = async () => {
    const url = meta
      ? buildInviteUrl(meta.username, meta.inviteCode)
      : buildGroupUrl('nior-group');
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback({ kind: 'error', text: 'Could not copy link automatically.' });
    }
  };

  const handleQuickSignIn = async () => {
    setActionBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setShowJoinModal(true);
    } catch {
      // Popup closed
    } finally {
      setActionBusy(false);
    }
  };

  const handleDirectJoin = async (mode: 'open' | 'invite') => {
    if (!meta || !user) return;
    setActionBusy(true);
    try {
      await joinGroupDirectly({
        meta,
        userId: user.uid,
        displayName: user.displayName || user.email?.split('@')[0] || 'Member',
        mode,
        inviteCode: mode === 'invite' ? inviteCodeParam ?? undefined : undefined,
      });
      setFeedback({ kind: 'success', text: `You joined ${meta.groupName}!` });
      await Promise.all([loadMembership(), onRetry()]);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not join group.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleCancelRequest = async () => {
    if (!meta || !user) return;
    setActionBusy(true);
    try {
      await cancelJoinRequest(meta.username, user.uid);
      setRequestState(null);
      setFeedback({ kind: 'success', text: 'Join request cancelled.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not cancel request.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleLeave = async () => {
    if (!meta || !user) return;
    setActionBusy(true);
    try {
      await leaveGroup(meta, user.uid);
      setMemberState(null);
      setFeedback({ kind: 'success', text: `You left ${meta.groupName}.` });
      await onRetry();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not leave group.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="nior-bg relative min-h-screen text-[var(--text)]">
      <div className="nior-grid pointer-events-none absolute inset-0" aria-hidden="true" />

      <main className="relative mx-auto w-full max-w-3xl px-4 pb-16 sm:px-6">
        <header className="flex items-center gap-3 pt-5 sm:gap-4 sm:pt-6">
          <img
            src="/aurex-logo.png"
            alt="Aurex"
            referrerPolicy="no-referrer"
            className="h-12 w-12 shrink-0 rounded-2xl ring-1 ring-[#f5b921]/55 shadow-[0_0_22px_rgba(34,211,238,0.25)] sm:h-16 sm:w-16"
          />

          <div className="min-w-0 flex-1">
            <h1 className="font-display title-gradient truncate text-[clamp(1.3rem,6.6vw,2.9rem)] leading-none font-black tracking-[0.06em] whitespace-nowrap">
              {groupName}
            </h1>
            <button
              type="button"
              onClick={handleCopyLink}
              title="Copy group link"
              className="mt-1.5 inline-flex max-w-full cursor-pointer items-center gap-1.5 truncate text-left text-xs text-[#5ee7ff] transition-colors hover:text-[#ffd94d] sm:text-sm"
            >
              <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {`${window.location.origin}/g/${meta ? meta.username : 'nior-group'}`}
              </span>
              {copied && (
                <span className="shrink-0 text-[11px] font-semibold text-[#2ee6a8]">· Copied</span>
              )}
            </button>
            {subtitle && (
              <p className="mt-1 truncate text-xs text-[#9aa3c7] sm:text-sm">{subtitle}</p>
            )}
          </div>

          <div className="shrink-0 text-right">
            <p className="font-display tabular-nums text-2xl leading-none font-black sm:text-3xl">
              <span className="text-[#ffd94d]">{filledCount}</span>
              <span className="text-[#9aa3c7]">/{posts.length}</span>
            </p>
            <p className="mt-1 text-xs text-[#9aa3c7] sm:text-sm">posts filled</p>
          </div>
        </header>

        <div
          className="mt-4 h-2.5 overflow-hidden rounded-full bg-[#1b1e42] ring-1 ring-[#2a2e55] sm:mt-5"
          role="progressbar"
          aria-label="Posts filled"
          aria-valuenow={filledCount}
          aria-valuemin={0}
          aria-valuemax={posts.length}
        >
          <div className="progress-fill h-full rounded-full" style={{ width: `${percent}%` }} />
        </div>

        {/* Invite Link Welcome Banner */}
        {meta && hasValidInvite && !isOwner && !memberState && (
          <div className="mt-5 flex flex-col gap-3 rounded-3xl bg-[#13242b]/90 px-5 py-4 ring-1 ring-[#2ee6a8]/55 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <Link2 className="mt-0.5 h-5 w-5 shrink-0 text-[#2ee6a8]" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-white">
                  You were invited to join @{meta.username}
                </p>
                <p className="mt-0.5 text-xs text-[#c6cbf0]">
                  {meta.joinMode === 'invite_auto' || meta.joinMode === 'open'
                    ? 'Click join to become a member immediately with this invite link.'
                    : 'Submit a quick join request and the owner will review your spot.'}
                </p>
              </div>
            </div>
            {!user ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleQuickSignIn}
                className="font-display min-h-10 shrink-0 cursor-pointer rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-5 text-xs font-black tracking-[0.1em] text-[#10131f]"
              >
                SIGN IN TO JOIN
              </button>
            ) : meta.joinMode === 'invite_auto' ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => handleDirectJoin('invite')}
                className="font-display min-h-10 shrink-0 cursor-pointer rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-5 text-xs font-black tracking-[0.1em] text-[#10131f]"
              >
                {actionBusy ? 'JOINING…' : 'JOIN NOW'}
              </button>
            ) : meta.joinMode === 'open' ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => handleDirectJoin('open')}
                className="font-display min-h-10 shrink-0 cursor-pointer rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-5 text-xs font-black tracking-[0.1em] text-[#10131f]"
              >
                {actionBusy ? 'JOINING…' : 'JOIN NOW'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowJoinModal(true)}
                className="font-display min-h-10 shrink-0 cursor-pointer rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-5 text-xs font-black tracking-[0.1em] text-[#10131f]"
              >
                REQUEST TO JOIN
              </button>
            )}
          </div>
        )}

        {/* Group Meta & Join / Invite Bar (for user-created groups) */}
        {meta && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[#12142e]/75 px-4 py-2.5 ring-1 ring-[#2a2e55]/80">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#9aa3c7] tabular-nums">
              <span className="font-semibold text-[#5ee7ff]">@{meta.username}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                {meta.memberCount} {meta.memberCount === 1 ? 'member' : 'members'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {meta.joinMode === 'open'
                  ? 'Open join'
                  : meta.joinMode === 'invite_auto'
                    ? 'Invite link join'
                    : 'Request approval'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-[#0d0f26] px-3 text-xs font-semibold text-[#5ee7ff] ring-1 ring-[#22d3ee]/40 transition-colors hover:bg-[#22d3ee]/15"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Link Copied' : 'Invite Link'}</span>
              </button>

              {isOwner ? (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-[#f5b921]/15 px-3 text-xs font-bold text-[#ffd94d] ring-1 ring-[#f5b921]/50 hover:bg-[#f5b921]/25"
                >
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  <span>Manage Group</span>
                </button>
              ) : memberState ? (
                <>
                  <span className="inline-flex min-h-8 items-center gap-1 rounded-full bg-[#2ee6a8]/15 px-3 text-xs font-bold text-[#2ee6a8] ring-1 ring-[#2ee6a8]/50">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Member</span>
                  </span>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={handleLeave}
                    title="Leave group"
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-[#0d0f26] px-2.5 text-xs font-medium text-[#9aa3c7] ring-1 ring-[#2e3266] hover:text-[#fb8fa5]"
                  >
                    <LogOut className="h-3 w-3" aria-hidden="true" />
                    <span>Leave</span>
                  </button>
                </>
              ) : requestState?.status === 'pending' ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={handleCancelRequest}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-[#f5b921]/15 px-3 text-xs font-semibold text-[#ffd94d] ring-1 ring-[#f5b921]/50"
                >
                  <span>Pending · Cancel</span>
                </button>
              ) : !user ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={handleQuickSignIn}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-3.5 text-xs font-bold text-[#10131f]"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Join Group</span>
                </button>
              ) : meta.joinMode === 'open' ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => handleDirectJoin('open')}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-3.5 text-xs font-bold text-[#10131f]"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{actionBusy ? 'Joining…' : 'Join Now'}</span>
                </button>
              ) : meta.joinMode === 'invite_auto' && hasValidInvite ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => handleDirectJoin('invite')}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-3.5 text-xs font-bold text-[#10131f]"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{actionBusy ? 'Joining…' : 'Join with Invite'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowJoinModal(true)}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-3.5 text-xs font-bold text-[#10131f]"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{requestState?.status === 'declined' ? 'Re-apply' : 'Request to Join'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className={`mt-4 flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-medium ring-1 ${
              feedback.kind === 'success'
                ? 'bg-[#0f1f26]/95 text-[#2ee6a8] ring-[#2ee6a8]/55'
                : 'bg-[#2a1220]/95 text-[#fb8fa5] ring-[#fb7185]/55'
            }`}
          >
            {feedback.kind === 'success' ? (
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <nav
          className="mt-5 flex flex-wrap items-center gap-2.5 sm:mt-6"
          aria-label={`${groupName} sections`}
        >
          {TABS.map(({ id, label }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveTab(id)}
                className={
                  isActive
                    ? 'font-display min-h-10 cursor-pointer rounded-full bg-gradient-to-r from-[#ffd94d] via-[#a3e635] to-[#2ee6c8] px-4 text-sm font-black tracking-[0.14em] whitespace-nowrap text-[#10131f] shadow-[0_0_22px_rgba(163,230,53,0.45)] sm:min-h-11 sm:px-7 sm:text-base'
                    : 'font-display min-h-10 cursor-pointer rounded-full bg-[#141636]/90 px-4 text-sm font-bold tracking-[0.14em] whitespace-nowrap text-[#aab3d9] ring-1 ring-[#2e3266] transition-colors hover:text-white sm:min-h-11 sm:px-7 sm:text-base'
                }
              >
                {label}
              </button>
            );
          })}

          {activeTab === 'team' && posts.length > 0 && (
            <p className="ml-1 text-sm text-[#9aa3c7] tabular-nums">
              {posts.length} posts · {filledCount} filled · {vacantCount} vacant
            </p>
          )}
          {activeTab === 'rules' && rules.length > 0 && (
            <p className="ml-1 text-sm text-[#9aa3c7] tabular-nums">{rules.length} rules</p>
          )}
          {activeTab === 'milestone' && posts.length > 0 && (
            <p className="ml-1 text-sm text-[#9aa3c7] tabular-nums">
              {posts.length} fields · {milestones.length} milestones
            </p>
          )}
          {activeTab === 'meetings' && meetings.length > 0 && (
            <p className="ml-1 text-sm text-[#9aa3c7] tabular-nums">
              {meetings.filter((m) => m.status === 'upcoming').length} upcoming · {meetings.length}{' '}
              total
            </p>
          )}
        </nav>

        <section className="mt-5">
          {loading && !data && (
            <p className="py-16 text-center text-sm text-[#9aa3c7]">Loading {groupName}…</p>
          )}

          {error && !data && (
            <div className="rounded-3xl bg-[#12142e]/90 p-6 text-center ring-1 ring-[#2a2e55]">
              <p className="text-sm text-[#c6cbf0]">{error}</p>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={onRetry}
                  className="font-display min-h-11 cursor-pointer rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-6 text-sm font-black tracking-widest text-[#10131f]"
                >
                  RETRY
                </button>
                <button
                  type="button"
                  onClick={onOpenGroups}
                  className="min-h-11 cursor-pointer rounded-full bg-[#141636] px-5 text-sm font-semibold text-[#aab3d9] ring-1 ring-[#2e3266] hover:text-white"
                >
                  Browse Groups
                </button>
              </div>
            </div>
          )}

          {data && activeTab === 'team' && (
            posts.length === 0 ? (
              <p className="py-16 text-center text-sm text-[#9aa3c7]">
                Team posts will appear here soon.
              </p>
            ) : (
              <ul className="flex flex-col gap-3 sm:gap-4">
                {posts.map((post, index) => (
                  <TeamPostCard key={post.id} post={post} index={index} />
                ))}
              </ul>
            )
          )}

          {data && activeTab === 'rules' && (
            rules.length === 0 ? (
              <p className="py-16 text-center text-sm text-[#9aa3c7]">
                Rules will be added soon.
              </p>
            ) : (
              <ol className="flex flex-col gap-3">
                {rules.map((rule, index) => (
                  <li
                    key={rule.id}
                    className="card-in flex items-center gap-4 rounded-3xl bg-[#12142e]/90 px-5 py-4 ring-1 ring-[#2a2e55]"
                    style={{ animationDelay: `${Math.min(index, 10) * 45}ms` }}
                  >
                    <span className="font-display tabular-nums flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#2a1e5c] to-[#141636] text-sm font-black text-[#ffd94d] ring-1 ring-[#f5b921]/50 shadow-[0_0_14px_rgba(245,185,33,0.25)]">
                      {index + 1}
                    </span>
                    <p className="min-w-0 break-words text-base leading-snug font-medium text-[#eef0ff]">
                      {rule.text}
                    </p>
                  </li>
                ))}
              </ol>
            )
          )}

          {data && activeTab === 'milestone' && (
            posts.length === 0 && milestones.length === 0 ? (
              <p className="py-16 text-center text-sm text-[#9aa3c7]">
                Milestone boxes will appear here soon.
              </p>
            ) : (
              <ul className="flex flex-col gap-3 sm:gap-4">
                {posts.map((post, index) => (
                  <MilestonePostCard
                    key={post.id}
                    post={post}
                    milestones={milestones.filter((m) => m.postId === post.id)}
                    index={index}
                  />
                ))}

                {milestones.some((m) => m.postId === null) && (
                  <li
                    className="card-in rounded-[1.75rem] bg-[#12142e]/92 px-4 py-4 ring-1 ring-[#2a2e55] sm:px-6 sm:py-5"
                    style={{ animationDelay: `${posts.length * 70}ms` }}
                  >
                    <h2 className="font-display text-base leading-tight font-bold text-white sm:text-[1.35rem]">
                      {groupName}
                    </h2>
                    <MilestoneList milestones={milestones.filter((m) => m.postId === null)} />
                  </li>
                )}
              </ul>
            )
          )}

          {data && activeTab === 'meetings' && (() => {
            const sunday = getWeeklySundayScheduleState(nowMs);
            const sundayRoomUrl = generateCallRoomUrl(meta?.username ?? null, 'sunday-12pm');

            return (
            <div className="space-y-4">
              {/* Recurring Weekly Sunday 12:00 PM Meeting Card */}
              <div
                className={`rounded-3xl bg-[#12142e]/92 p-5 ring-1 ${
                  sunday.phase === 'live'
                    ? 'filled-glow ring-[#2ee6a8]/70'
                    : 'ring-[#f5b921]/55'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-base font-bold text-white sm:text-lg">
                        Every Sunday Meeting
                      </h2>
                      <span className="text-xs font-semibold text-[#ffd94d]">
                        · Weekly · 12:00 PM
                      </span>
                    </div>

                    <div className="mt-2 flex items-center gap-1.5 text-xs font-bold tabular-nums sm:text-sm">
                      {sunday.phase === 'live' ? (
                        <span className="inline-flex items-center gap-1.5 text-[#2ee6a8]">
                          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#2ee6a8]" />
                          <Clock className="h-4 w-4" aria-hidden="true" />
                          LIVE NOW · {sunday.countdown.label}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[#ffd94d]">
                          <Clock className="h-4 w-4" aria-hidden="true" />
                          Starts in {sunday.countdown.label}
                        </span>
                      )}
                    </div>

                    <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#c6cbf0] sm:text-sm">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-4 w-4 text-[#5ee7ff]" aria-hidden="true" />
                        Next: {sunday.formattedDate}
                      </span>
                      <span className="text-[#9aa3c7]">· Repeats every Sunday at 12:00 PM</span>
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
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
                    className="font-display inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-4 text-xs font-black tracking-[0.08em] text-[#10131f]"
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
                    className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#141636] px-3.5 text-xs font-bold text-[#ffd94d] ring-1 ring-[#f5b921]/45 hover:bg-[#f5b921]/15"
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
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#25D366]/15 px-3.5 text-xs font-bold text-[#4ade80] ring-1 ring-[#25D366]/50 hover:bg-[#25D366]/25"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>WhatsApp</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => downloadWeeklySundayIcs(groupName, sundayRoomUrl)}
                    title="Add weekly Sunday 12:00 PM reminder to your calendar"
                    className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#0d0f26] px-3 text-xs font-medium text-[#c6cbf0] ring-1 ring-[#2e3266] hover:text-[#5ee7ff]"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Weekly</span>
                  </button>
                  <button
                    type="button"
                    disabled={meetingsLoading}
                    onClick={loadMeetings}
                    aria-label="Refresh meetings"
                    className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#141636] px-3 text-xs font-semibold text-[#5ee7ff] ring-1 ring-[#22d3ee]/40 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${meetingsLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span className="hidden sm:inline">Refresh</span>
                  </button>
                </div>
              </div>

              {meetingsLoading && meetings.length === 0 ? (
                <p className="py-16 text-center text-sm text-[#9aa3c7]">Loading meetings…</p>
              ) : meetings.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-[#2e3266] bg-[#0d0f26]/60 px-6 py-12 text-center">
                  <Calendar className="mx-auto mb-2.5 h-7 w-7 text-[#9aa3c7]" aria-hidden="true" />
                  <p className="text-sm text-[#c6cbf0]">No meetings scheduled yet.</p>
                  <p className="mt-1 text-xs text-[#9aa3c7]">
                    Use Video Call or Voice Call above anytime to talk live with your group.
                  </p>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="mt-4 inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#1a1e46] px-4 text-xs font-semibold text-[#ffd94d] ring-1 ring-[#f5b921]/45 hover:bg-[#f5b921]/15"
                    >
                      <span>Schedule in Admin</span>
                    </button>
                  )}
                </div>
              ) : (
                <ul className="flex flex-col gap-3 sm:gap-4">
                  {meetings.map((m, index) => {
                    const countdown =
                      m.status === 'upcoming'
                        ? computeMeetingCountdown(m.dateTime, nowMs)
                        : null;
                    const callUrl =
                      m.meetingLink || generateCallRoomUrl(meta?.username ?? null, m.id);

                    return (
                      <li
                        key={m.id}
                        className={`card-in rounded-3xl bg-[#12142e]/92 p-5 ring-1 ${
                          countdown?.phase === 'live'
                            ? 'ring-[#2ee6a8]/65'
                            : m.status === 'upcoming'
                              ? 'ring-[#22d3ee]/55'
                              : m.status === 'completed'
                                ? 'ring-[#2ee6a8]/35'
                                : 'ring-[#fb7185]/35'
                        }`}
                        style={{ animationDelay: `${Math.min(index, 10) * 50}ms` }}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="font-display text-base font-bold text-white sm:text-lg">
                                {m.title}
                              </h2>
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
                              <div className="mt-2 flex items-center gap-1.5 text-xs font-bold tabular-nums sm:text-sm">
                                {countdown.phase === 'live' ? (
                                  <span className="inline-flex items-center gap-1.5 text-[#2ee6a8]">
                                    <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#2ee6a8]" />
                                    <Clock className="h-4 w-4" aria-hidden="true" />
                                    LIVE · {countdown.label}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 text-[#ffd94d]">
                                    <Clock className="h-4 w-4" aria-hidden="true" />
                                    Starts in {countdown.label}
                                  </span>
                                )}
                              </div>
                            )}

                            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#c6cbf0] sm:text-sm">
                              <span className="inline-flex items-center gap-1.5">
                                <Calendar className="h-4 w-4 text-[#ffd94d]" aria-hidden="true" />
                                {formatMeetingDate(m.dateTime)}
                              </span>
                              {m.location && (
                                <span className="inline-flex items-center gap-1.5 text-[#9aa3c7]">
                                  <MapPin className="h-4 w-4 text-[#5ee7ff]" aria-hidden="true" />
                                  {m.location}
                                </span>
                              )}
                            </div>

                            {m.description && (
                              <p className="mt-2.5 break-words text-sm leading-relaxed text-[#aab3d9]">
                                {m.description}
                              </p>
                            )}

                            <div className="mt-3.5 flex flex-wrap items-center gap-2">
                              {m.status !== 'cancelled' && isWhatsAppUrl(m.meetingLink) ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActiveCall({
                                      meeting: m,
                                      title: m.title,
                                      roomUrl: callUrl,
                                      mode: 'audio',
                                    })
                                  }
                                  className="font-display inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#25D366] px-4 text-xs font-black tracking-[0.06em] whitespace-nowrap text-[#062412]"
                                >
                                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>WhatsApp Call</span>
                                </button>
                              ) : (
                                m.status !== 'cancelled' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setActiveCall({
                                          meeting: m,
                                          title: m.title,
                                          roomUrl: callUrl,
                                          mode: 'video',
                                        })
                                      }
                                      className="font-display inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-4 text-xs font-black tracking-[0.08em] whitespace-nowrap text-[#10131f]"
                                    >
                                      <Video className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Video Call</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setActiveCall({
                                          meeting: m,
                                          title: m.title,
                                          roomUrl: callUrl,
                                          mode: 'audio',
                                        })
                                      }
                                      className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#141636] px-3.5 text-xs font-bold whitespace-nowrap text-[#ffd94d] ring-1 ring-[#f5b921]/45 hover:bg-[#f5b921]/15"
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
                                    roomUrl: callUrl,
                                  })
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Share meeting invite on WhatsApp"
                                className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#25D366]/15 px-3 text-xs font-bold text-[#4ade80] ring-1 ring-[#25D366]/50 hover:bg-[#25D366]/25"
                              >
                                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>WhatsApp</span>
                              </a>

                              {m.dateTime && (
                                <button
                                  type="button"
                                  onClick={() => downloadMeetingIcs(m, groupName)}
                                  title="Save to calendar (.ics)"
                                  className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#0d0f26] px-3 text-xs font-medium text-[#c6cbf0] ring-1 ring-[#2e3266] hover:text-[#5ee7ff]"
                                >
                                  <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Calendar</span>
                                </button>
                              )}

                              {m.meetingLink && (
                                <a
                                  href={m.meetingLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex min-h-9 items-center gap-1 px-2 text-xs font-semibold text-[#5ee7ff] hover:underline"
                                >
                                  <span>Link</span>
                                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            );
          })()}
        </section>

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[#2a2e55]/60 pt-5 text-xs text-[#9aa3c7]">
          <button
            type="button"
            onClick={onOpenGroups}
            className="cursor-pointer transition-colors hover:text-white"
          >
            Explore or Create Your Own Group
          </button>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[#9aa3c7] ring-1 ring-[#2e3266] transition-colors hover:text-[#ffd94d] hover:ring-[#f5b921]/50"
          >
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isOwner ? 'Edit in Admin' : 'Admin'}</span>
          </button>
        </footer>
      </main>

      {showJoinModal && meta && user && (
        <JoinRequestModal
          meta={meta}
          user={user}
          posts={posts}
          invited={hasValidInvite}
          existingRequest={requestState}
          onClose={() => setShowJoinModal(false)}
          onSubmitted={async () => {
            setShowJoinModal(false);
            setFeedback({
              kind: 'success',
              text: 'Join request sent! The group owner will review it shortly.',
            });
            await loadMembership();
          }}
        />
      )}
      {activeCall && (
        <MeetingCallModal
          title={activeCall.title}
          groupName={groupName}
          roomUrl={activeCall.roomUrl}
          initialMode={activeCall.mode}
          displayName={user?.displayName || user?.email?.split('@')[0] || undefined}
          canEndMeeting={Boolean(
            isOwner && activeCall.meeting && activeCall.meeting.status !== 'completed'
          )}
          onClose={() => setActiveCall(null)}
          onMarkCompleted={
            isOwner && activeCall.meeting
              ? async () => {
                  const target = activeCall.meeting!;
                  await updateMeeting(meta?.username ?? null, target.id, { status: 'completed' });
                  await loadMeetings();
                  setFeedback({
                    kind: 'success',
                    text: `Marked "${target.title}" as completed.`,
                  });
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

function JoinRequestModal({
  meta,
  user,
  posts,
  invited,
  existingRequest,
  onClose,
  onSubmitted,
}: {
  meta: NonNullable<GroupData['meta']>;
  user: User;
  posts: TeamPost[];
  invited: boolean;
  existingRequest: JoinRequest | null;
  onClose: () => void;
  onSubmitted: () => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState(
    existingRequest?.displayName || user.displayName || user.email?.split('@')[0] || ''
  );
  const [preferredPostId, setPreferredPostId] = useState(existingRequest?.preferredPostId ?? '');
  const [note, setNote] = useState(existingRequest?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const vacantPosts = posts.filter((p) => !p.personName);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setError('Please enter your display name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await submitJoinRequest({
        username: meta.username,
        userId: user.uid,
        displayName,
        preferredPostId: preferredPostId || null,
        note,
        invited,
        isReapply: existingRequest?.status === 'declined',
      });
      await onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send request.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl bg-[#141636] p-6 ring-1 ring-[#f5b921]/55">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-sm font-bold tracking-[0.12em] text-[#ffd94d]">
            REQUEST TO JOIN @{meta.username.toUpperCase()}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#9aa3c7] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">Your Display Name</span>
            <input
              type="text"
              required
              maxLength={LIMITS.OWNER_NAME_MAX}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="How should your name appear on the roster?"
              className="w-full rounded-xl bg-[#0d0f26] px-3.5 py-2.5 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#ffd94d]"
            />
          </label>

          {vacantPosts.length > 0 && (
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">
                Preferred Role (optional)
              </span>
              <select
                value={preferredPostId}
                onChange={(e) => setPreferredPostId(e.target.value)}
                className="min-h-11 w-full rounded-xl bg-[#0d0f26] px-3 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#ffd94d]"
              >
                <option value="">Any role / general member</option>
                {vacantPosts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.profession}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">
              Short Intro Note (optional)
            </span>
            <textarea
              rows={3}
              maxLength={LIMITS.NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Tell the owner briefly about your skills or why you'd like to join…"
              className="w-full resize-none rounded-xl bg-[#0d0f26] px-3.5 py-2.5 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#ffd94d]"
            />
          </label>

          {error && (
            <p className="rounded-xl bg-[#fb7185]/10 px-3 py-2 text-xs text-[#fb8fa5]">{error}</p>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={busy}
              className="font-display inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-5 text-xs font-black tracking-[0.12em] text-[#10131f] disabled:opacity-60"
            >
              {busy ? 'SENDING…' : 'SEND REQUEST'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 cursor-pointer rounded-full bg-[#0d0f26] px-4 text-xs font-semibold text-[#aab3d9] ring-1 ring-[#2e3266]"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function TeamPostCard({ post, index }: { post: TeamPost; index: number }) {
  const Icon = ICON_MAP[post.icon] ?? Briefcase;
  const isFilled = Boolean(post.personName);

  return (
    <li
      className={`card-in flex items-center gap-3 rounded-[1.75rem] bg-[#12142e]/92 px-3.5 py-4 ring-1 sm:gap-5 sm:px-6 sm:py-5 ${
        isFilled ? 'filled-glow ring-[#f5b921]/60' : 'ring-[#2a2e55]'
      }`}
      style={{ animationDelay: `${Math.min(index, 12) * 70}ms` }}
    >
      <div
        className={
          isFilled
            ? 'gold-tile flex h-[3.4rem] w-[3.4rem] shrink-0 items-center justify-center rounded-2xl sm:h-[4.5rem] sm:w-[4.5rem]'
            : 'flex h-[3.4rem] w-[3.4rem] shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1d2450] to-[#12142e] ring-1 ring-[#22d3ee]/45 shadow-[0_0_18px_rgba(34,211,238,0.22)] sm:h-[4.5rem] sm:w-[4.5rem]'
        }
      >
        <Icon
          className={`h-7 w-7 sm:h-8 sm:w-8 ${isFilled ? 'text-[#3a2700]' : 'text-[#5ee7ff]'}`}
          strokeWidth={2}
          aria-hidden="true"
        />
      </div>

      <div className="min-w-0 flex-1">
        <h2 className="font-display text-base leading-tight font-bold break-words text-white sm:text-[1.35rem]">
          {post.profession}
        </h2>
        {isFilled ? (
          <p className="font-premium name-gradient mt-1 text-[1.3rem] leading-tight font-black tracking-[0.08em] break-words uppercase sm:text-[1.7rem]">
            {post.personName}
          </p>
        ) : (
          <p className="mt-0.5 text-[0.95rem] text-[#9aa3c7] sm:mt-1 sm:text-base">Vacant</p>
        )}
        <p className="mt-0.5 text-sm leading-snug text-[#9aa3c7] sm:mt-1 sm:text-[0.95rem]">
          {post.description}
        </p>
      </div>

      {isFilled ? (
        <span className="flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold text-[#2ee6a8] ring-1 ring-[#2ee6a8]/70 shadow-[0_0_16px_rgba(46,230,168,0.35)] sm:px-3.5 sm:py-1.5 sm:text-sm">
          Filled
          <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
        </span>
      ) : (
        <span className="shrink-0 rounded-full bg-[#fb7185]/10 px-2.5 py-1 text-xs font-bold text-[#fb8fa5] ring-1 ring-[#fb7185]/60 sm:px-3.5 sm:py-1.5 sm:text-sm">
          Vacant
        </span>
      )}
    </li>
  );
}

function MilestonePostCard({
  post,
  milestones,
  index,
}: {
  post: TeamPost;
  milestones: Milestone[];
  index: number;
}) {
  const Icon = ICON_MAP[post.icon] ?? Briefcase;
  const isFilled = Boolean(post.personName);

  return (
    <li
      className={`card-in rounded-[1.75rem] bg-[#12142e]/92 px-3.5 py-4 ring-1 sm:px-6 sm:py-5 ${
        isFilled ? 'filled-glow ring-[#f5b921]/60' : 'ring-[#2a2e55]'
      }`}
      style={{ animationDelay: `${Math.min(index, 12) * 70}ms` }}
    >
      <div className="flex items-center gap-3 sm:gap-5">
        <div
          className={
            isFilled
              ? 'gold-tile flex h-[3.4rem] w-[3.4rem] shrink-0 items-center justify-center rounded-2xl sm:h-[4.5rem] sm:w-[4.5rem]'
              : 'flex h-[3.4rem] w-[3.4rem] shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1d2450] to-[#12142e] ring-1 ring-[#22d3ee]/45 shadow-[0_0_18px_rgba(34,211,238,0.22)] sm:h-[4.5rem] sm:w-[4.5rem]'
          }
        >
          <Icon
            className={`h-7 w-7 sm:h-8 sm:w-8 ${isFilled ? 'text-[#3a2700]' : 'text-[#5ee7ff]'}`}
            strokeWidth={2}
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base leading-tight font-bold break-words text-white sm:text-[1.35rem]">
            {post.profession}
          </h2>
          {isFilled ? (
            <p className="font-premium name-gradient mt-1 text-[1.3rem] leading-tight font-black tracking-[0.08em] break-words uppercase sm:text-[1.7rem]">
              {post.personName}
            </p>
          ) : (
            <p className="mt-0.5 text-[0.95rem] text-[#9aa3c7] sm:mt-1 sm:text-base">Vacant</p>
          )}
        </div>

        {isFilled ? (
          <span className="flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold text-[#2ee6a8] ring-1 ring-[#2ee6a8]/70 shadow-[0_0_16px_rgba(46,230,168,0.35)] sm:px-3.5 sm:py-1.5 sm:text-sm">
            Filled
            <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
          </span>
        ) : (
          <span className="shrink-0 rounded-full bg-[#fb7185]/10 px-2.5 py-1 text-xs font-bold text-[#fb8fa5] ring-1 ring-[#fb7185]/60 sm:px-3.5 sm:py-1.5 sm:text-sm">
            Vacant
          </span>
        )}
      </div>

      <MilestoneList milestones={milestones} />
    </li>
  );
}

function MilestoneList({ milestones }: { milestones: Milestone[] }) {
  return (
    <div className="mt-4 border-t border-[#2a2e55]/80 pt-4 sm:mt-5">
      <div className="flex items-center gap-2">
        <Flag className="h-4 w-4 text-[#22d3ee]" aria-hidden="true" />
        <h3 className="font-display text-xs font-bold tracking-[0.22em] text-[#aab3d9] sm:text-sm">
          MILESTONES
        </h3>
        <span className="ml-auto text-xs text-[#9aa3c7] tabular-nums sm:text-sm">
          {milestones.length} {milestones.length === 1 ? 'milestone' : 'milestones'}
        </span>
      </div>

      {milestones.length === 0 ? (
        <div className="mt-3 flex items-center justify-center rounded-2xl border border-dashed border-[#2e3266] bg-[#0d0f26]/60 px-4 py-7 text-center sm:py-8">
          <p className="font-display text-sm font-bold tracking-[0.12em] text-[#9aa3c7] sm:text-base">
            Milestones coming soon
          </p>
        </div>
      ) : (
        <ol className="mt-3 flex flex-col gap-2.5">
          {milestones.map((ms, index) => (
            <li
              key={ms.id}
              className="flex items-center gap-3.5 rounded-2xl bg-[#0d0f26]/70 px-4 py-3 ring-1 ring-[#2a2e55] sm:gap-4 sm:px-5 sm:py-3.5"
            >
              <span
                className={
                  ms.completed
                    ? 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2ee6a8]/15 text-[#2ee6a8] ring-1 ring-[#2ee6a8]/70 sm:h-10 sm:w-10'
                    : 'font-display tabular-nums flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#2a1e5c] to-[#141636] text-xs font-black text-[#ffd94d] ring-1 ring-[#f5b921]/50 shadow-[0_0_14px_rgba(245,185,33,0.25)] sm:h-10 sm:w-10 sm:text-sm'
                }
              >
                {ms.completed ? <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" /> : index + 1}
              </span>
              <p
                className={`min-w-0 flex-1 break-words text-base leading-snug font-medium ${
                  ms.completed ? 'text-[#2ee6a8]' : 'text-[#eef0ff]'
                }`}
              >
                {ms.text}
              </p>
              {ms.completed && (
                <span className="shrink-0 text-xs font-semibold text-[#2ee6a8]">Done</span>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
