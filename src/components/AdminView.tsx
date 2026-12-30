import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Briefcase,
  Check,
  Cloud,
  Copy,
  Database,
  Download,
  Flag,
  Globe,
  HardDrive,
  Link2,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import {
  buildBackupPayload,
  createCloudBackup,
  deleteCloudBackup,
  getLocalCacheTimestamp,
  listCloudBackups,
  parseAndValidateBackupJson,
  restoreFromBackupPayload,
} from '../lib/backups';
import { MeetingsManager } from './MeetingsManager';
import {
  auth,
  createMilestone,
  createPost,
  createRule,
  deleteMilestone,
  deletePostWithMilestones,
  deleteRule,
  googleProvider,
  saveSettings,
  seedDefaultData,
  swapMilestoneOrders,
  swapPostOrders,
  swapRuleOrders,
  updateMilestone,
  updatePost,
  updateRule,
} from '../lib/firebase';
import {
  approveJoinRequest,
  assignMemberToPost,
  buildGroupUrl,
  buildInviteUrl,
  createGroupMilestone,
  createGroupPost,
  createGroupRule,
  declineJoinRequest,
  deleteGroupCompletely,
  deleteGroupMilestone,
  deleteGroupPostWithMilestones,
  deleteGroupRule,
  fetchGroupMembers,
  fetchJoinRequests,
  generateInviteCode,
  removeGroupMember,
  swapGroupMilestoneOrders,
  swapGroupPostOrders,
  swapGroupRuleOrders,
  updateGroupMeta,
  updateGroupMilestone,
  updateGroupPost,
  updateGroupRule,
} from '../lib/groups';
import { ICON_LABELS, ICON_MAP } from '../lib/icons';
import {
  ADMIN_EMAIL,
  ALLOWED_ICONS,
  LIMITS,
  type AdminTab,
  type BackupPayload,
  type GroupBackup,
  type GroupData,
  type GroupMember,
  type GroupRule,
  type GroupVisibility,
  type JoinMode,
  type JoinRequest,
  type Milestone,
  type PostIcon,
  type TeamPost,
} from '../types';

interface AdminViewProps {
  data: GroupData | null;
  user: User | null;
  authReady: boolean;
  groupUsername: string | null; // null = flagship NIOR Group at /admin
  onRefresh: () => Promise<void>;
  onBackToSite: () => void;
  onGroupDeleted: () => void;
}

interface ToastState {
  kind: 'success' | 'error';
  message: string;
}

function extractErrorMessage(err: unknown): string {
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

export function AdminView({
  data,
  user,
  authReady,
  groupUsername,
  onRefresh,
  onBackToSite,
  onGroupDeleted,
}: AdminViewProps) {
  const isUserGroup = Boolean(groupUsername && data?.meta);
  const meta = isUserGroup ? data?.meta ?? null : null;

  const isSuperAdmin = Boolean(
    user && user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
  const isOwner = Boolean(
    user &&
      user.emailVerified &&
      (isSuperAdmin || (meta && meta.ownerId === user.uid))
  );

  const [tab, setTab] = useState<AdminTab>(isUserGroup ? 'requests' : 'posts');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const notify = (kind: ToastState['kind'], message: string) => {
    setToast({ kind, message });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const loadPeople = async () => {
    if (!groupUsername || !isOwner) return;
    try {
      const [reqs, mems] = await Promise.all([
        fetchJoinRequests(groupUsername),
        fetchGroupMembers(groupUsername),
      ]);
      setRequests(reqs);
      setMembers(mems);
    } catch (err) {
      notify('error', extractErrorMessage(err));
    }
  };

  useEffect(() => {
    if (groupUsername && isOwner) {
      loadPeople();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupUsername, isOwner, user?.uid]);

  useEffect(() => {
    if (!isUserGroup && (tab === 'requests' || tab === 'members')) {
      setTab('posts');
    }
  }, [isUserGroup, tab]);

  const handleSignIn = async () => {
    setAuthError(null);
    setBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    try {
      await signOut(auth);
      notify('success', 'Signed out.');
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSeedDefaults = async (overwrite = false) => {
    setBusy(true);
    try {
      await seedDefaultData(
        data?.posts ?? [],
        data?.rules ?? [],
        data?.milestones ?? [],
        overwrite
      );
      await onRefresh();
      notify(
        'success',
        overwrite ? 'Restored original NIOR Group data.' : 'Default data saved to database.'
      );
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!meta) return;
    try {
      await navigator.clipboard.writeText(buildInviteUrl(meta.username, meta.inviteCode));
      setCopiedInvite(true);
      notify('success', 'Invite link copied!');
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      notify('error', 'Could not copy link automatically.');
    }
  };

  if (!authReady) {
    return (
      <div className="nior-bg flex min-h-screen items-center justify-center p-6 text-[#eef0ff]">
        <p className="text-sm text-[#9aa3c7]">Checking admin session…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="nior-bg relative flex min-h-screen items-center justify-center p-4 text-[#eef0ff]">
        <div className="nior-grid pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="relative w-full max-w-md rounded-3xl bg-[#12142e]/95 p-8 text-center ring-1 ring-[#2a2e55]">
          <div className="gold-tile mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl">
            <Lock className="h-7 w-7 text-[#3a2700]" strokeWidth={2.2} aria-hidden="true" />
          </div>
          <h1 className="font-display title-gradient text-2xl font-black tracking-[0.06em]">
            {groupUsername ? `@${groupUsername.toUpperCase()}` : 'AUREX ADMIN'}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#9aa3c7]">
            Sign in with the group owner&apos;s Google account to manage posts, rules, milestones,
            and join requests.
          </p>

          {authError && (
            <p className="mt-4 rounded-2xl bg-[#fb7185]/10 px-4 py-3 text-xs text-[#fb8fa5] ring-1 ring-[#fb7185]/40">
              {authError}
            </p>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={handleSignIn}
            className="font-display mt-6 flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ffd94d] via-[#a3e635] to-[#2ee6c8] px-6 text-sm font-black tracking-[0.12em] text-[#10131f] shadow-[0_0_22px_rgba(163,230,53,0.35)] disabled:opacity-60"
          >
            {busy ? 'SIGNING IN…' : 'SIGN IN WITH GOOGLE'}
          </button>

          <button
            type="button"
            onClick={onBackToSite}
            className="mt-4 inline-flex min-h-10 cursor-pointer items-center gap-1.5 text-sm font-medium text-[#aab3d9] transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to public page</span>
          </button>
        </div>
      </div>
    );
  }

  if (!isOwner) {
    return (
      <div className="nior-bg relative flex min-h-screen items-center justify-center p-4 text-[#eef0ff]">
        <div className="nior-grid pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="relative w-full max-w-md rounded-3xl bg-[#12142e]/95 p-8 text-center ring-1 ring-[#fb7185]/50">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#fb7185]/15 ring-1 ring-[#fb7185]/50">
            <ShieldAlert className="h-8 w-8 text-[#fb8fa5]" aria-hidden="true" />
          </div>
          <h1 className="font-display text-xl font-black tracking-[0.08em] text-white">
            READ-ONLY ACCESS
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#9aa3c7]">
            Signed in as <span className="font-semibold text-[#eef0ff]">{user.email}</span>. Only
            the group owner is authorized to edit this group.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={onBackToSite}
              className="flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-5 text-sm font-bold text-[#10131f]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>View Group</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleSignOut}
              className="flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#141636] px-5 text-sm font-semibold text-[#aab3d9] ring-1 ring-[#2e3266] hover:text-white"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const posts = data?.posts ?? [];
  const rules = data?.rules ?? [];
  const milestones = data?.milestones ?? [];
  const isSeeded = data?.isSeededInDb ?? false;
  const filledCount = posts.filter((p) => Boolean(p.personName)).length;
  const pendingCount = requests.filter((r) => r.status === 'pending').length;

  const tabs: { id: AdminTab; label: string; badge?: number }[] = isUserGroup
    ? [
        { id: 'requests', label: 'Requests', badge: pendingCount },
        { id: 'members', label: 'Members', badge: members.length },
        { id: 'posts', label: 'Posts' },
        { id: 'rules', label: 'Rules' },
        { id: 'milestones', label: 'Milestones' },
        { id: 'meetings', label: 'Meetings' },
        { id: 'branding', label: 'Settings' },
      ]
    : [
        { id: 'posts', label: 'Posts' },
        { id: 'rules', label: 'Rules' },
        { id: 'milestones', label: 'Milestones' },
        { id: 'meetings', label: 'Meetings' },
        { id: 'branding', label: 'Branding' },
      ];

  return (
    <div className="nior-bg relative min-h-screen text-[var(--text)]">
      <div className="nior-grid pointer-events-none absolute inset-0" aria-hidden="true" />

      <main className="relative mx-auto w-full max-w-4xl px-4 pb-16 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#2a2e55]/80 py-5">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src="/aurex-logo.png"
              alt="Aurex"
              referrerPolicy="no-referrer"
              className="h-11 w-11 shrink-0 rounded-xl ring-1 ring-[#f5b921]/50 shadow-[0_0_16px_rgba(34,211,238,0.2)]"
            />
            <div className="min-w-0">
              <h1 className="font-display title-gradient truncate text-lg font-black tracking-[0.06em] sm:text-2xl">
                {data?.settings.groupName || 'NIOR GROUP'}
              </h1>
              <button
                type="button"
                onClick={meta ? handleCopyInvite : onBackToSite}
                title={meta ? 'Copy group invite link' : 'Open group page'}
                className="mt-0.5 inline-flex max-w-full cursor-pointer items-center gap-1 truncate text-xs text-[#5ee7ff] transition-colors hover:text-[#ffd94d]"
              >
                <Link2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {`${window.location.origin}/g/${meta ? meta.username : 'nior-group'}`}
                </span>
              </button>
              <p className="truncate text-xs text-[#9aa3c7]">
                {meta ? `@${meta.username} · ` : ''}Admin Studio · {user.email}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {meta && (
              <button
                type="button"
                onClick={handleCopyInvite}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#141636] px-4 text-xs font-semibold whitespace-nowrap text-[#5ee7ff] ring-1 ring-[#22d3ee]/45 hover:bg-[#22d3ee]/10 sm:text-sm"
              >
                {copiedInvite ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedInvite ? 'Copied!' : 'Copy Invite'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onBackToSite}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#141636] px-4 text-xs font-semibold whitespace-nowrap text-[#eef0ff] ring-1 ring-[#2e3266] transition-colors hover:text-[#ffd94d] sm:text-sm"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>View Page</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleSignOut}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#141636] px-4 text-xs font-semibold whitespace-nowrap text-[#aab3d9] ring-1 ring-[#2e3266] transition-colors hover:text-white sm:text-sm"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {!isUserGroup && !isSeeded && (
          <div className="mt-5 flex flex-col gap-3 rounded-3xl bg-[#1a183f]/95 p-5 ring-1 ring-[#f5b921]/60 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <Database className="mt-0.5 h-5 w-5 shrink-0 text-[#ffd94d]" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-white">Initialize your live database</p>
                <p className="mt-0.5 text-xs text-[#c6cbf0]">
                  The public page is showing the cloned defaults. Click once to save all 7 posts,
                  16 rules, and 12 milestones to your database before making edits.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSeedDefaults(false)}
              className="font-display min-h-11 shrink-0 cursor-pointer rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-5 text-xs font-black tracking-[0.12em] whitespace-nowrap text-[#10131f] disabled:opacity-60"
            >
              {busy ? 'SAVING…' : 'SAVE DEFAULTS'}
            </button>
          </div>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label="Team Posts" value={posts.length} />
          <StatCard label="Filled Seats" value={`${filledCount}/${posts.length}`} accent="gold" />
          {isUserGroup ? (
            <>
              <StatCard label="Members" value={meta?.memberCount ?? members.length} accent="cyan" />
              <StatCard label="Pending Requests" value={pendingCount} accent={pendingCount > 0 ? 'rose' : undefined} />
            </>
          ) : (
            <>
              <StatCard label="Rules" value={rules.length} />
              <StatCard label="Milestones" value={milestones.length} accent="cyan" />
            </>
          )}
        </div>

        <nav className="mt-6 flex flex-wrap items-center gap-2" aria-label="Admin sections">
          {tabs.map(({ id, label, badge }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setTab(id)}
                className={
                  active
                    ? 'font-display inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ffd94d] via-[#a3e635] to-[#2ee6c8] px-4 text-xs font-black tracking-[0.12em] whitespace-nowrap text-[#10131f] shadow-[0_0_18px_rgba(163,230,53,0.35)] sm:px-5 sm:text-sm'
                    : 'font-display inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#141636]/90 px-4 text-xs font-bold tracking-[0.12em] whitespace-nowrap text-[#aab3d9] ring-1 ring-[#2e3266] transition-colors hover:text-white sm:px-5 sm:text-sm'
                }
              >
                <span>{label.toUpperCase()}</span>
                {typeof badge === 'number' && badge > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                      active ? 'bg-[#10131f]/20 text-[#10131f]' : 'bg-[#ffd94d]/20 text-[#ffd94d]'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <section className="mt-5">
          {!isUserGroup && !isSeeded ? (
            <div className="rounded-3xl bg-[#12142e]/85 p-8 text-center ring-1 ring-[#2a2e55]">
              <p className="text-sm text-[#c6cbf0]">
                Save the default NIOR Group data above to start editing posts, rules, milestones,
                and branding.
              </p>
            </div>
          ) : tab === 'requests' && meta ? (
            <RequestsManager
              meta={meta}
              requests={requests}
              posts={posts}
              busy={busy}
              setBusy={setBusy}
              onRefresh={async () => {
                await Promise.all([onRefresh(), loadPeople()]);
              }}
              notify={notify}
            />
          ) : tab === 'members' && meta ? (
            <MembersManager
              meta={meta}
              members={members}
              posts={posts}
              busy={busy}
              setBusy={setBusy}
              onRefresh={async () => {
                await Promise.all([onRefresh(), loadPeople()]);
              }}
              notify={notify}
            />
          ) : tab === 'posts' ? (
            <PostsManager
              groupUsername={meta?.username ?? null}
              posts={posts}
              milestones={milestones}
              busy={busy}
              setBusy={setBusy}
              onRefresh={onRefresh}
              notify={notify}
            />
          ) : tab === 'rules' ? (
            <RulesManager
              groupUsername={meta?.username ?? null}
              rules={rules}
              busy={busy}
              setBusy={setBusy}
              onRefresh={onRefresh}
              notify={notify}
            />
          ) : tab === 'milestones' ? (
            <MilestonesManager
              groupUsername={meta?.username ?? null}
              posts={posts}
              milestones={milestones}
              busy={busy}
              setBusy={setBusy}
              onRefresh={onRefresh}
              notify={notify}
            />
          ) : tab === 'meetings' ? (
            <MeetingsManager
              groupUsername={meta?.username ?? null}
              groupName={data?.settings.groupName || 'NIOR GROUP'}
              displayName={user.displayName || user.email?.split('@')[0] || 'Owner'}
              busy={busy}
              setBusy={setBusy}
              notify={notify}
            />
          ) : (
            <BrandingManager
              data={data!}
              userId={user.uid}
              busy={busy}
              setBusy={setBusy}
              onRefresh={onRefresh}
              notify={notify}
              onReset={() => handleSeedDefaults(true)}
              onGroupDeleted={onGroupDeleted}
            />
          )}
        </section>
      </main>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-4 bottom-4 z-50 flex max-w-sm items-center gap-2 rounded-2xl px-4 py-3 text-sm font-medium shadow-xl ring-1 ${
            toast.kind === 'success'
              ? 'bg-[#0f1f26]/95 text-[#2ee6a8] ring-[#2ee6a8]/60'
              : 'bg-[#2a1220]/95 text-[#fb8fa5] ring-[#fb7185]/60'
          }`}
        >
          {toast.kind === 'success' ? (
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span className="break-words">{toast.message}</span>
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: number | string;
  accent?: 'gold' | 'cyan' | 'rose';
}) {
  const valueClass =
    accent === 'gold'
      ? 'text-[#ffd94d]'
      : accent === 'cyan'
        ? 'text-[#5ee7ff]'
        : accent === 'rose'
          ? 'text-[#fb8fa5]'
          : 'text-white';
  return (
    <div className="rounded-2xl bg-[#12142e]/90 px-4 py-3.5 ring-1 ring-[#2a2e55]">
      <p className="text-xs text-[#9aa3c7]">{label}</p>
      <p className={`font-display tabular-nums mt-1 text-2xl font-black ${valueClass}`}>{value}</p>
    </div>
  );
}

/* ---------------- REQUESTS MANAGER ---------------- */

function RequestsManager({
  meta,
  requests,
  posts,
  busy,
  setBusy,
  onRefresh,
  notify,
}: {
  meta: NonNullable<GroupData['meta']>;
  requests: JoinRequest[];
  posts: TeamPost[];
  busy: boolean;
  setBusy: (b: boolean) => void;
  onRefresh: () => Promise<void>;
  notify: (kind: ToastState['kind'], message: string) => void;
}) {
  const [assignChoice, setAssignChoice] = useState<Record<string, string>>({});
  const vacantPosts = posts.filter((p) => !p.personName);
  const pending = requests.filter((r) => r.status === 'pending');
  const resolved = requests.filter((r) => r.status !== 'pending');

  const handleApprove = async (req: JoinRequest) => {
    setBusy(true);
    try {
      const selected = assignChoice[req.userId] ?? req.preferredPostId ?? '';
      const validPostId = posts.some((p) => p.id === selected) ? selected : null;
      await approveJoinRequest({
        meta,
        request: req,
        assignPostId: validPostId,
        currentPosts: posts,
      });
      await onRefresh();
      notify('success', `Approved ${req.displayName}!`);
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDecline = async (req: JoinRequest) => {
    setBusy(true);
    try {
      await declineJoinRequest(meta.username, req.userId);
      await onRefresh();
      notify('success', `Declined ${req.displayName}.`);
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-sm font-bold tracking-[0.14em] text-[#aab3d9]">
          PENDING JOIN REQUESTS ({pending.length})
        </h2>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#141636] px-3.5 text-xs font-semibold text-[#5ee7ff] ring-1 ring-[#22d3ee]/40"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {pending.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#2e3266] bg-[#0d0f26]/60 px-6 py-10 text-center">
          <UserCheck className="mx-auto mb-2 h-6 w-6 text-[#9aa3c7]" aria-hidden="true" />
          <p className="text-sm text-[#c6cbf0]">No pending join requests right now.</p>
          <p className="mt-1 text-xs text-[#9aa3c7]">
            Share your invite link so people can request to join @{meta.username}.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {pending.map((req) => {
            const preferred = posts.find((p) => p.id === req.preferredPostId);
            const selectedPostId = assignChoice[req.userId] ?? (preferred && !preferred.personName ? preferred.id : '');

            return (
              <li
                key={req.userId}
                className="rounded-3xl bg-[#12142e]/95 p-5 ring-1 ring-[#f5b921]/50"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-bold text-white">
                        {req.displayName}
                      </h3>
                      {req.invited && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#2ee6a8]">
                          <Link2 className="h-3 w-3" aria-hidden="true" />
                          via invite link
                        </span>
                      )}
                    </div>
                    {preferred && (
                      <p className="mt-1 text-xs text-[#5ee7ff]">
                        Requested role: {preferred.profession}
                      </p>
                    )}
                    {req.note && (
                      <p className="mt-2 rounded-2xl bg-[#0d0f26]/80 px-3.5 py-2.5 text-sm text-[#c6cbf0] ring-1 ring-[#2a2e55]">
                        {req.note}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <select
                    value={selectedPostId}
                    onChange={(e) =>
                      setAssignChoice((prev) => ({ ...prev, [req.userId]: e.target.value }))
                    }
                    aria-label="Assign role on approval"
                    className="min-h-10 flex-1 rounded-xl bg-[#0d0f26] px-3 text-xs text-white ring-1 ring-[#2e3266] outline-none sm:text-sm"
                  >
                    <option value="">Approve as general member (no seat assigned)</option>
                    {vacantPosts.map((p) => (
                      <option key={p.id} value={p.id}>
                        Assign to vacant seat: {p.profession}
                      </option>
                    ))}
                  </select>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleApprove(req)}
                      className="font-display inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-5 text-xs font-black tracking-[0.1em] text-[#10131f] disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" strokeWidth={2.8} aria-hidden="true" />
                      <span>APPROVE</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDecline(req)}
                      className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full bg-[#0d0f26] px-4 text-xs font-semibold text-[#fb8fa5] ring-1 ring-[#fb7185]/45 hover:bg-[#fb7185]/10"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      <span>Decline</span>
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {resolved.length > 0 && (
        <div>
          <h3 className="font-display mb-2.5 text-xs font-bold tracking-[0.14em] text-[#9aa3c7]">
            PAST REQUESTS ({resolved.length})
          </h3>
          <ul className="flex flex-col gap-2">
            {resolved.map((req) => (
              <li
                key={req.userId}
                className="flex items-center justify-between gap-3 rounded-2xl bg-[#12142e]/65 px-4 py-3 text-sm ring-1 ring-[#2a2e55]"
              >
                <span className="truncate font-medium text-[#c6cbf0]">{req.displayName}</span>
                <span
                  className={`text-xs font-semibold ${
                    req.status === 'approved' ? 'text-[#2ee6a8]' : 'text-[#fb8fa5]'
                  }`}
                >
                  {req.status === 'approved' ? 'Approved' : 'Declined'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ---------------- MEMBERS MANAGER ---------------- */

function MembersManager({
  meta,
  members,
  posts,
  busy,
  setBusy,
  onRefresh,
  notify,
}: {
  meta: NonNullable<GroupData['meta']>;
  members: GroupMember[];
  posts: TeamPost[];
  busy: boolean;
  setBusy: (b: boolean) => void;
  onRefresh: () => Promise<void>;
  notify: (kind: ToastState['kind'], message: string) => void;
}) {
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const handleAssignPost = async (member: GroupMember, postId: string) => {
    setBusy(true);
    try {
      await assignMemberToPost(meta.username, member, postId || null);
      await onRefresh();
      notify('success', `Updated role assignment for ${member.displayName}.`);
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (member: GroupMember) => {
    setBusy(true);
    try {
      await removeGroupMember(meta, member);
      setConfirmRemoveId(null);
      await onRefresh();
      notify('success', `Removed ${member.displayName}.`);
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h2 className="font-display mb-4 text-sm font-bold tracking-[0.14em] text-[#aab3d9]">
        MEMBERS ({members.length})
      </h2>

      {members.length === 0 ? (
        <div className="rounded-3xl bg-[#12142e]/85 p-8 text-center ring-1 ring-[#2a2e55]">
          <Users className="mx-auto mb-2 h-6 w-6 text-[#9aa3c7]" aria-hidden="true" />
          <p className="text-sm text-[#9aa3c7]">No members loaded yet.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {members.map((member) => (
            <li
              key={member.userId}
              className="rounded-3xl bg-[#12142e]/92 p-4 ring-1 ring-[#2a2e55] sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-bold text-white sm:text-base">
                      {member.displayName}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        member.role === 'owner' ? 'text-[#ffd94d]' : 'text-[#5ee7ff]'
                      }`}
                    >
                      · {member.role === 'owner' ? 'Owner' : 'Member'}
                    </span>
                    <span className="text-xs text-[#9aa3c7]">· joined via {member.joinedVia}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={member.assignedPostId ?? ''}
                    disabled={busy}
                    onChange={(e) => handleAssignPost(member, e.target.value)}
                    aria-label={`Assign seat for ${member.displayName}`}
                    className="min-h-9 rounded-xl bg-[#0d0f26] px-2.5 text-xs text-white ring-1 ring-[#2e3266]"
                  >
                    <option value="">No seat linked</option>
                    {posts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.profession}
                      </option>
                    ))}
                  </select>

                  {member.role !== 'owner' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setConfirmRemoveId(
                          confirmRemoveId === member.userId ? null : member.userId
                        )
                      }
                      aria-label={`Remove ${member.displayName}`}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-[#0d0f26] text-[#fb8fa5] ring-1 ring-[#fb7185]/40 hover:bg-[#fb7185]/10"
                    >
                      <UserMinus className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {confirmRemoveId === member.userId && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-[#fb7185]/10 px-4 py-2.5 ring-1 ring-[#fb7185]/40">
                  <p className="text-xs text-[#fb8fa5]">
                    Remove <strong>{member.displayName}</strong> from @{meta.username}?
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRemove(member)}
                      className="cursor-pointer rounded-full bg-[#fb7185] px-3 py-1 text-xs font-bold text-[#10131f]"
                    >
                      Remove
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveId(null)}
                      className="cursor-pointer rounded-full bg-[#0d0f26] px-3 py-1 text-xs font-medium text-[#aab3d9]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- POSTS MANAGER ---------------- */

interface PostsManagerProps {
  groupUsername: string | null;
  posts: TeamPost[];
  milestones: Milestone[];
  busy: boolean;
  setBusy: (b: boolean) => void;
  onRefresh: () => Promise<void>;
  notify: (kind: ToastState['kind'], message: string) => void;
}

function PostsManager({
  groupUsername,
  posts,
  milestones,
  busy,
  setBusy,
  onRefresh,
  notify,
}: PostsManagerProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [profession, setProfession] = useState('');
  const [personName, setPersonName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState<PostIcon>('briefcase');

  const resetForm = () => {
    setProfession('');
    setPersonName('');
    setDescription('');
    setIcon('briefcase');
    setEditingId(null);
    setShowCreate(false);
  };

  const startEdit = (post: TeamPost) => {
    setShowCreate(false);
    setEditingId(post.id);
    setProfession(post.profession);
    setPersonName(post.personName ?? '');
    setDescription(post.description);
    setIcon(post.icon);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!profession.trim() || !description.trim()) {
      notify('error', 'Profession and description are required.');
      return;
    }
    setBusy(true);
    try {
      if (editingId) {
        if (groupUsername) {
          await updateGroupPost(
            groupUsername,
            editingId,
            { profession, personName: personName.trim() || null, description, icon },
            posts
          );
        } else {
          await updatePost(editingId, {
            profession,
            personName: personName.trim() || null,
            description,
            icon,
          });
        }
        notify('success', 'Team post updated.');
      } else {
        const nextOrder = posts.length > 0 ? Math.max(...posts.map((p) => p.order)) + 1 : 0;
        if (groupUsername) {
          await createGroupPost(
            groupUsername,
            {
              profession,
              personName: personName.trim() || null,
              description,
              icon,
              order: nextOrder,
            },
            posts
          );
        } else {
          await createPost({
            profession,
            personName: personName.trim() || null,
            description,
            icon,
            order: nextOrder,
          });
        }
        notify('success', 'New team post created.');
      }
      await onRefresh();
      resetForm();
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (post: TeamPost) => {
    setBusy(true);
    try {
      const linked = milestones.filter((m) => m.postId === post.id);
      if (groupUsername) {
        await deleteGroupPostWithMilestones(groupUsername, post.id, linked, posts);
      } else {
        await deletePostWithMilestones(post.id, linked);
      }
      await onRefresh();
      setConfirmDeleteId(null);
      notify('success', `Deleted "${post.profession}".`);
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= posts.length) return;
    setBusy(true);
    try {
      if (groupUsername) {
        await swapGroupPostOrders(groupUsername, posts[index], posts[target]);
      } else {
        await swapPostOrders(posts[index], posts[target]);
      }
      await onRefresh();
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const renderForm = () => (
    <form
      onSubmit={handleSave}
      className="mb-4 rounded-3xl bg-[#16183b]/95 p-5 ring-1 ring-[#f5b921]/50"
    >
      <div className="mb-4 flex items-center justify-between">
        <h3 className="font-display text-sm font-bold tracking-[0.12em] text-[#ffd94d]">
          {editingId ? 'EDIT TEAM POST' : 'ADD NEW TEAM POST'}
        </h3>
        <button
          type="button"
          onClick={resetForm}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#9aa3c7] hover:bg-white/10 hover:text-white"
          aria-label="Cancel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">Profession / Role</span>
          <input
            type="text"
            required
            maxLength={LIMITS.PROFESSION_MAX}
            value={profession}
            onChange={(e) => setProfession(e.target.value)}
            placeholder="e.g. Lawyer"
            className="w-full rounded-xl bg-[#0d0f26] px-3.5 py-2.5 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#ffd94d]"
          />
        </label>

        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">
            Member Name (leave blank for Vacant)
          </span>
          <input
            type="text"
            maxLength={LIMITS.PERSON_NAME_MAX}
            value={personName}
            onChange={(e) => setPersonName(e.target.value)}
            placeholder="e.g. HEMANT"
            className="w-full rounded-xl bg-[#0d0f26] px-3.5 py-2.5 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#ffd94d]"
          />
        </label>
      </div>

      <label className="mt-4 block">
        <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">Description</span>
        <input
          type="text"
          required
          maxLength={LIMITS.DESCRIPTION_MAX}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short summary of what this role handles"
          className="w-full rounded-xl bg-[#0d0f26] px-3.5 py-2.5 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#ffd94d]"
        />
      </label>

      <div className="mt-4">
        <span className="mb-2 block text-xs font-medium text-[#aab3d9]">Icon</span>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {ALLOWED_ICONS.map((key) => {
            const Icon = ICON_MAP[key];
            const selected = icon === key;
            return (
              <button
                key={key}
                type="button"
                title={ICON_LABELS[key]}
                onClick={() => setIcon(key)}
                className={`flex min-h-11 cursor-pointer items-center justify-center rounded-xl transition-colors ${
                  selected
                    ? 'gold-tile text-[#3a2700]'
                    : 'bg-[#0d0f26] text-[#5ee7ff] ring-1 ring-[#2e3266] hover:ring-[#22d3ee]/60'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2.5">
        <button
          type="submit"
          disabled={busy}
          className="font-display inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-5 text-xs font-black tracking-[0.12em] text-[#10131f] disabled:opacity-60"
        >
          <Save className="h-4 w-4" aria-hidden="true" />
          <span>{busy ? 'SAVING…' : editingId ? 'UPDATE POST' : 'CREATE POST'}</span>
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
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-display text-sm font-bold tracking-[0.14em] text-[#aab3d9]">
          MANAGE TEAM POSTS ({posts.length})
        </h2>
        {!showCreate && !editingId && (
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowCreate(true);
            }}
            className="font-display inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-4 text-xs font-black tracking-[0.1em] text-[#10131f]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>ADD POST</span>
          </button>
        )}
      </div>

      {(showCreate || editingId) && renderForm()}

      {posts.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#2e3266] bg-[#0d0f26]/60 px-6 py-10 text-center">
          <p className="text-sm text-[#9aa3c7]">No team posts yet. Click Add Post to create one.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {posts.map((post, index) => {
            const Icon = ICON_MAP[post.icon] ?? Briefcase;
            const isFilled = Boolean(post.personName);
            const linkedCount = milestones.filter((m) => m.postId === post.id).length;

            return (
              <li
                key={post.id}
                className={`rounded-3xl bg-[#12142e]/92 p-4 ring-1 sm:p-5 ${
                  isFilled ? 'ring-[#f5b921]/50' : 'ring-[#2a2e55]'
                }`}
              >
                <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                  <div
                    className={
                      isFilled
                        ? 'gold-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl'
                        : 'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#1b224b] ring-1 ring-[#22d3ee]/40'
                    }
                  >
                    <Icon
                      className={`h-6 w-6 ${isFilled ? 'text-[#3a2700]' : 'text-[#5ee7ff]'}`}
                      aria-hidden="true"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-sm font-bold text-white sm:text-base">
                        {post.profession}
                      </h3>
                      <span
                        className={`text-xs font-bold ${
                          isFilled ? 'text-[#2ee6a8]' : 'text-[#fb8fa5]'
                        }`}
                      >
                        · {isFilled ? post.personName : 'Vacant'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#9aa3c7] sm:text-sm">{post.description}</p>
                    {linkedCount > 0 && (
                      <p className="mt-1 text-xs text-[#5ee7ff] tabular-nums">
                        {linkedCount} linked {linkedCount === 1 ? 'milestone' : 'milestones'}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy || index === 0}
                      onClick={() => handleMove(index, -1)}
                      aria-label="Move up"
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-[#0d0f26] text-[#aab3d9] ring-1 ring-[#2e3266] hover:text-white disabled:opacity-35"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busy || index === posts.length - 1}
                      onClick={() => handleMove(index, 1)}
                      aria-label="Move down"
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-[#0d0f26] text-[#aab3d9] ring-1 ring-[#2e3266] hover:text-white disabled:opacity-35"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => startEdit(post)}
                      aria-label={`Edit ${post.profession}`}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-[#0d0f26] text-[#ffd94d] ring-1 ring-[#f5b921]/40 hover:bg-[#f5b921]/10"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setConfirmDeleteId(confirmDeleteId === post.id ? null : post.id)
                      }
                      aria-label={`Delete ${post.profession}`}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-[#0d0f26] text-[#fb8fa5] ring-1 ring-[#fb7185]/40 hover:bg-[#fb7185]/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {confirmDeleteId === post.id && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#fb7185]/10 px-4 py-3 ring-1 ring-[#fb7185]/40">
                    <p className="text-xs text-[#fb8fa5]">
                      Delete <strong>{post.profession}</strong>
                      {linkedCount > 0 ? ` and its ${linkedCount} milestone(s)` : ''}?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(post)}
                        className="cursor-pointer rounded-full bg-[#fb7185] px-3.5 py-1.5 text-xs font-bold text-[#10131f]"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="cursor-pointer rounded-full bg-[#0d0f26] px-3 py-1.5 text-xs font-medium text-[#aab3d9]"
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
    </div>
  );
}

/* ---------------- RULES MANAGER ---------------- */

interface RulesManagerProps {
  groupUsername: string | null;
  rules: GroupRule[];
  busy: boolean;
  setBusy: (b: boolean) => void;
  onRefresh: () => Promise<void>;
  notify: (kind: ToastState['kind'], message: string) => void;
}

function RulesManager({
  groupUsername,
  rules,
  busy,
  setBusy,
  onRefresh,
  notify,
}: RulesManagerProps) {
  const [newText, setNewText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;
    setBusy(true);
    try {
      const nextOrder = rules.length > 0 ? Math.max(...rules.map((r) => r.order)) + 1 : 0;
      if (groupUsername) {
        await createGroupRule(groupUsername, newText, nextOrder);
      } else {
        await createRule(newText, nextOrder);
      }
      setNewText('');
      await onRefresh();
      notify('success', 'Rule added.');
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!editText.trim()) return;
    setBusy(true);
    try {
      if (groupUsername) {
        await updateGroupRule(groupUsername, id, editText);
      } else {
        await updateRule(id, { text: editText });
      }
      setEditingId(null);
      await onRefresh();
      notify('success', 'Rule updated.');
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    try {
      if (groupUsername) {
        await deleteGroupRule(groupUsername, id);
      } else {
        await deleteRule(id);
      }
      setConfirmDeleteId(null);
      await onRefresh();
      notify('success', 'Rule deleted.');
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= rules.length) return;
    setBusy(true);
    try {
      if (groupUsername) {
        await swapGroupRuleOrders(groupUsername, rules[index], rules[target]);
      } else {
        await swapRuleOrders(rules[index], rules[target]);
      }
      await onRefresh();
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h2 className="font-display mb-4 text-sm font-bold tracking-[0.14em] text-[#aab3d9]">
        MANAGE RULES ({rules.length})
      </h2>

      <form
        onSubmit={handleAdd}
        className="mb-5 flex flex-col gap-3 rounded-3xl bg-[#12142e]/95 p-4 ring-1 ring-[#2a2e55] sm:flex-row"
      >
        <input
          type="text"
          maxLength={LIMITS.RULE_TEXT_MAX}
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          placeholder="Write a new group rule…"
          className="min-h-11 flex-1 rounded-xl bg-[#0d0f26] px-4 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#ffd94d]"
        />
        <button
          type="submit"
          disabled={busy || !newText.trim()}
          className="font-display inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-6 text-xs font-black tracking-[0.1em] text-[#10131f] disabled:opacity-50"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>ADD RULE</span>
        </button>
      </form>

      {rules.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#2e3266] bg-[#0d0f26]/60 px-6 py-10 text-center">
          <p className="text-sm text-[#9aa3c7]">No rules yet. Add your first rule above.</p>
        </div>
      ) : (
        <ol className="flex flex-col gap-2.5">
          {rules.map((rule, index) => (
            <li
              key={rule.id}
              className="rounded-3xl bg-[#12142e]/90 px-4 py-3.5 ring-1 ring-[#2a2e55] sm:px-5"
            >
              {editingId === rule.id ? (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    maxLength={LIMITS.RULE_TEXT_MAX}
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    className="min-h-10 flex-1 rounded-xl bg-[#0d0f26] px-3.5 text-sm text-white ring-1 ring-[#ffd94d] outline-none"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSaveEdit(rule.id)}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full bg-[#2ee6a8] px-4 text-xs font-bold text-[#10131f]"
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="min-h-9 cursor-pointer rounded-full bg-[#0d0f26] px-3 text-xs font-medium text-[#aab3d9]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-display tabular-nums flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#2a1e5c] to-[#141636] text-xs font-black text-[#ffd94d] ring-1 ring-[#f5b921]/50">
                    {index + 1}
                  </span>
                  <p className="min-w-0 flex-1 break-words text-sm font-medium text-[#eef0ff] sm:text-base">
                    {rule.text}
                  </p>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy || index === 0}
                      onClick={() => handleMove(index, -1)}
                      aria-label="Move rule up"
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-[#0d0f26] text-[#aab3d9] ring-1 ring-[#2e3266] hover:text-white disabled:opacity-35"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busy || index === rules.length - 1}
                      onClick={() => handleMove(index, 1)}
                      aria-label="Move rule down"
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-[#0d0f26] text-[#aab3d9] ring-1 ring-[#2e3266] hover:text-white disabled:opacity-35"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setEditingId(rule.id);
                        setEditText(rule.text);
                      }}
                      aria-label="Edit rule"
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-[#0d0f26] text-[#ffd94d] ring-1 ring-[#f5b921]/40"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setConfirmDeleteId(confirmDeleteId === rule.id ? null : rule.id)
                      }
                      aria-label="Delete rule"
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-[#0d0f26] text-[#fb8fa5] ring-1 ring-[#fb7185]/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {confirmDeleteId === rule.id && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-[#fb7185]/10 px-4 py-2.5 ring-1 ring-[#fb7185]/40">
                  <p className="text-xs text-[#fb8fa5]">Delete rule #{index + 1}?</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(rule.id)}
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
          ))}
        </ol>
      )}
    </div>
  );
}

/* ---------------- MILESTONES MANAGER ---------------- */

interface MilestonesManagerProps {
  groupUsername: string | null;
  posts: TeamPost[];
  milestones: Milestone[];
  busy: boolean;
  setBusy: (b: boolean) => void;
  onRefresh: () => Promise<void>;
  notify: (kind: ToastState['kind'], message: string) => void;
}

function MilestonesManager({
  groupUsername,
  posts,
  milestones,
  busy,
  setBusy,
  onRefresh,
  notify,
}: MilestonesManagerProps) {
  const [filterPostId, setFilterPostId] = useState<string>('all');
  const [newText, setNewText] = useState('');
  const [newPostId, setNewPostId] = useState<string>(posts[0]?.id ?? 'general');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editPostId, setEditPostId] = useState<string>('general');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const visibleMilestones = milestones.filter((m) => {
    if (filterPostId === 'all') return true;
    if (filterPostId === 'general') return m.postId === null;
    return m.postId === filterPostId;
  });

  const getPostLabel = (postId: string | null) => {
    if (!postId) return 'General Group';
    const post = posts.find((p) => p.id === postId);
    if (!post) return 'Unassigned';
    return post.personName ? `${post.profession} — ${post.personName}` : post.profession;
  };

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;
    setBusy(true);
    try {
      const nextOrder =
        milestones.length > 0 ? Math.max(...milestones.map((m) => m.order)) + 1 : 0;
      const targetPostId = newPostId === 'general' ? null : newPostId;
      if (groupUsername) {
        await createGroupMilestone(groupUsername, {
          postId: targetPostId,
          text: newText,
          completed: false,
          order: nextOrder,
        });
      } else {
        await createMilestone({
          postId: targetPostId,
          text: newText,
          completed: false,
          order: nextOrder,
        });
      }
      setNewText('');
      await onRefresh();
      notify('success', 'Milestone added.');
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCompleted = async (ms: Milestone) => {
    setBusy(true);
    try {
      if (groupUsername) {
        await updateGroupMilestone(groupUsername, ms.id, { completed: !ms.completed });
      } else {
        await updateMilestone(ms.id, { completed: !ms.completed });
      }
      await onRefresh();
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!editText.trim()) return;
    setBusy(true);
    try {
      const targetPostId = editPostId === 'general' ? null : editPostId;
      if (groupUsername) {
        await updateGroupMilestone(groupUsername, id, { text: editText, postId: targetPostId });
      } else {
        await updateMilestone(id, { text: editText, postId: targetPostId });
      }
      setEditingId(null);
      await onRefresh();
      notify('success', 'Milestone updated.');
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    try {
      if (groupUsername) {
        await deleteGroupMilestone(groupUsername, id);
      } else {
        await deleteMilestone(id);
      }
      setConfirmDeleteId(null);
      await onRefresh();
      notify('success', 'Milestone deleted.');
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleMove = async (list: Milestone[], index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    setBusy(true);
    try {
      if (groupUsername) {
        await swapGroupMilestoneOrders(groupUsername, list[index], list[target]);
      } else {
        await swapMilestoneOrders(list[index], list[target]);
      }
      await onRefresh();
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h2 className="font-display mb-4 text-sm font-bold tracking-[0.14em] text-[#aab3d9]">
        MANAGE MILESTONES ({milestones.length})
      </h2>

      <form
        onSubmit={handleAdd}
        className="mb-5 rounded-3xl bg-[#12142e]/95 p-4 ring-1 ring-[#2a2e55]"
      >
        <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
          <input
            type="text"
            maxLength={LIMITS.MILESTONE_TEXT_MAX}
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            placeholder="Write a new milestone…"
            className="min-h-11 rounded-xl bg-[#0d0f26] px-4 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#ffd94d]"
          />
          <select
            value={newPostId}
            onChange={(e) => setNewPostId(e.target.value)}
            aria-label="Target field"
            className="min-h-11 rounded-xl bg-[#0d0f26] px-3 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#ffd94d]"
          >
            {posts.map((post) => (
              <option key={post.id} value={post.id}>
                {post.personName ? `${post.profession} (${post.personName})` : post.profession}
              </option>
            ))}
            <option value="general">General Group</option>
          </select>
        </div>
        <button
          type="submit"
          disabled={busy || !newText.trim()}
          className="font-display mt-3 inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-5 text-xs font-black tracking-[0.1em] text-[#10131f] disabled:opacity-50"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>ADD MILESTONE</span>
        </button>
      </form>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setFilterPostId('all')}
          className={`min-h-9 cursor-pointer rounded-full px-3.5 text-xs font-semibold ${
            filterPostId === 'all'
              ? 'bg-[#22d3ee]/20 text-[#5ee7ff] ring-1 ring-[#22d3ee]/60'
              : 'bg-[#141636] text-[#9aa3c7] ring-1 ring-[#2e3266] hover:text-white'
          }`}
        >
          All ({milestones.length})
        </button>
        {posts.map((post) => {
          const count = milestones.filter((m) => m.postId === post.id).length;
          return (
            <button
              key={post.id}
              type="button"
              onClick={() => setFilterPostId(post.id)}
              className={`min-h-9 cursor-pointer rounded-full px-3.5 text-xs font-semibold ${
                filterPostId === post.id
                  ? 'bg-[#22d3ee]/20 text-[#5ee7ff] ring-1 ring-[#22d3ee]/60'
                  : 'bg-[#141636] text-[#9aa3c7] ring-1 ring-[#2e3266] hover:text-white'
              }`}
            >
              {post.personName || post.profession} ({count})
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setFilterPostId('general')}
          className={`min-h-9 cursor-pointer rounded-full px-3.5 text-xs font-semibold ${
            filterPostId === 'general'
              ? 'bg-[#22d3ee]/20 text-[#5ee7ff] ring-1 ring-[#22d3ee]/60'
              : 'bg-[#141636] text-[#9aa3c7] ring-1 ring-[#2e3266] hover:text-white'
          }`}
        >
          General ({milestones.filter((m) => m.postId === null).length})
        </button>
      </div>

      {visibleMilestones.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#2e3266] bg-[#0d0f26]/60 px-4 py-10 text-center">
          <Flag className="mx-auto mb-2 h-5 w-5 text-[#9aa3c7]" aria-hidden="true" />
          <p className="text-sm text-[#9aa3c7]">No milestones in this filter yet.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {visibleMilestones.map((ms, index) => (
            <li
              key={ms.id}
              className="rounded-3xl bg-[#12142e]/90 px-4 py-3.5 ring-1 ring-[#2a2e55] sm:px-5"
            >
              {editingId === ms.id ? (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
                    <input
                      type="text"
                      maxLength={LIMITS.MILESTONE_TEXT_MAX}
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      className="min-h-10 rounded-xl bg-[#0d0f26] px-3.5 text-sm text-white ring-1 ring-[#ffd94d] outline-none"
                    />
                    <select
                      value={editPostId}
                      onChange={(e) => setEditPostId(e.target.value)}
                      className="min-h-10 rounded-xl bg-[#0d0f26] px-3 text-sm text-white ring-1 ring-[#2e3266] outline-none"
                    >
                      {posts.map((post) => (
                        <option key={post.id} value={post.id}>
                          {post.personName
                            ? `${post.profession} (${post.personName})`
                            : post.profession}
                        </option>
                      ))}
                      <option value="general">General Group</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSaveEdit(ms.id)}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full bg-[#2ee6a8] px-4 text-xs font-bold text-[#10131f]"
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="min-h-9 cursor-pointer rounded-full bg-[#0d0f26] px-3 text-xs font-medium text-[#aab3d9]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleToggleCompleted(ms)}
                    aria-label={ms.completed ? 'Mark incomplete' : 'Mark completed'}
                    className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full ring-1 transition-colors ${
                      ms.completed
                        ? 'bg-[#2ee6a8]/20 text-[#2ee6a8] ring-[#2ee6a8]'
                        : 'bg-[#0d0f26] text-[#9aa3c7] ring-[#2e3266] hover:text-white'
                    }`}
                  >
                    <Check className="h-4 w-4" strokeWidth={ms.completed ? 3 : 2} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`break-words text-sm font-medium sm:text-base ${
                        ms.completed ? 'text-[#2ee6a8]' : 'text-[#eef0ff]'
                      }`}
                    >
                      {ms.text}
                    </p>
                    <p className="mt-0.5 text-xs text-[#9aa3c7]">
                      {getPostLabel(ms.postId)}
                      {ms.completed ? ' · Completed' : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy || index === 0}
                      onClick={() => handleMove(visibleMilestones, index, -1)}
                      aria-label="Move milestone up"
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-[#0d0f26] text-[#aab3d9] ring-1 ring-[#2e3266] disabled:opacity-35"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busy || index === visibleMilestones.length - 1}
                      onClick={() => handleMove(visibleMilestones, index, 1)}
                      aria-label="Move milestone down"
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-[#0d0f26] text-[#aab3d9] ring-1 ring-[#2e3266] disabled:opacity-35"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setEditingId(ms.id);
                        setEditText(ms.text);
                        setEditPostId(ms.postId ?? 'general');
                      }}
                      aria-label="Edit milestone"
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-[#0d0f26] text-[#ffd94d] ring-1 ring-[#f5b921]/40"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDeleteId(confirmDeleteId === ms.id ? null : ms.id)}
                      aria-label="Delete milestone"
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-[#0d0f26] text-[#fb8fa5] ring-1 ring-[#fb7185]/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {confirmDeleteId === ms.id && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-[#fb7185]/10 px-4 py-2.5 ring-1 ring-[#fb7185]/40">
                  <p className="text-xs text-[#fb8fa5]">Delete this milestone?</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(ms.id)}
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
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- BRANDING, INVITE LINK & SETTINGS ---------------- */

interface BrandingManagerProps {
  data: GroupData;
  userId: string;
  busy: boolean;
  setBusy: (b: boolean) => void;
  onRefresh: () => Promise<void>;
  notify: (kind: ToastState['kind'], message: string) => void;
  onReset: () => Promise<void>;
  onGroupDeleted: () => void;
}

function formatBackupTime(date: Date | null): string {
  if (!date) return 'Just now';
  try {
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return date.toISOString();
  }
}

function BrandingManager({
  data,
  userId,
  busy,
  setBusy,
  onRefresh,
  notify,
  onReset,
  onGroupDeleted,
}: BrandingManagerProps) {
  const meta = data.meta ?? null;
  const scopeUsername = meta?.username ?? null;
  const [groupName, setGroupName] = useState(data.settings.groupName);
  const [subtitle, setSubtitle] = useState(data.settings.subtitle);
  const [visibility, setVisibility] = useState<GroupVisibility>(meta?.visibility ?? 'public');
  const [joinMode, setJoinMode] = useState<JoinMode>(meta?.joinMode ?? 'request');
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState(false);

  // Backup storage state
  const [backups, setBackups] = useState<GroupBackup[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [backupLabel, setBackupLabel] = useState('');
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [confirmDeleteBackupId, setConfirmDeleteBackupId] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    payload: BackupPayload;
  } | null>(null);
  const [localCacheTime, setLocalCacheTime] = useState<Date | null>(() =>
    getLocalCacheTimestamp(scopeUsername)
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setGroupName(data.settings.groupName);
    setSubtitle(data.settings.subtitle);
    if (meta) {
      setVisibility(meta.visibility);
      setJoinMode(meta.joinMode);
    }
    setLocalCacheTime(getLocalCacheTimestamp(scopeUsername));
  }, [data.settings.groupName, data.settings.subtitle, meta, scopeUsername]);

  const loadBackups = async () => {
    setBackupsLoading(true);
    try {
      const list = await listCloudBackups(scopeUsername);
      setBackups(list);
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBackupsLoading(false);
    }
  };

  useEffect(() => {
    loadBackups();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeUsername]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) {
      notify('error', 'Group name is required.');
      return;
    }
    setBusy(true);
    try {
      if (meta) {
        await updateGroupMeta(meta.username, { groupName, subtitle, visibility, joinMode });
      } else {
        await saveSettings({ groupName, subtitle });
      }
      await onRefresh();
      notify('success', 'Settings saved.');
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateInvite = async () => {
    if (!meta) return;
    setBusy(true);
    try {
      const code = generateInviteCode(10);
      await updateGroupMeta(meta.username, { inviteCode: code });
      await onRefresh();
      notify('success', 'New invite link generated. Previous link no longer works.');
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify('success', `${label} copied!`);
    } catch {
      notify('error', 'Could not copy automatically.');
    }
  };

  const handleCreateBackup = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const defaultLabel = `Snapshot ${new Date().toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      })}`;
      await createCloudBackup(scopeUsername, data, userId, backupLabel.trim() || defaultLabel);
      setBackupLabel('');
      await loadBackups();
      notify('success', 'Cloud backup saved.');
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreBackup = async (backup: GroupBackup) => {
    setBusy(true);
    try {
      await restoreFromBackupPayload(scopeUsername, {
        settings: backup.settings,
        posts: backup.posts,
        rules: backup.rules,
        milestones: backup.milestones,
      });
      setConfirmRestoreId(null);
      await onRefresh();
      notify('success', `Restored backup "${backup.label}".`);
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBackup = async (backup: GroupBackup) => {
    setBusy(true);
    try {
      await deleteCloudBackup(scopeUsername, backup.id);
      setConfirmDeleteBackupId(null);
      await loadBackups();
      notify('success', `Deleted backup "${backup.label}".`);
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleExport = () => {
    const clean = buildBackupPayload(data);
    const payload = {
      username: scopeUsername ?? 'nior-group',
      exportedAt: new Date().toISOString(),
      ...clean,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${scopeUsername ?? 'nior-group'}-backup.json`;
    link.click();
    URL.revokeObjectURL(url);
    notify('success', 'Backup JSON downloaded.');
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      notify('error', 'Backup file must be smaller than 2 MB.');
      return;
    }
    try {
      const text = await file.text();
      const payload = parseAndValidateBackupJson(text);
      setPendingImport({ fileName: file.name, payload });
    } catch (err) {
      notify('error', extractErrorMessage(err));
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    setBusy(true);
    try {
      await restoreFromBackupPayload(scopeUsername, pendingImport.payload);
      setPendingImport(null);
      await onRefresh();
      notify('success', 'Backup imported and restored.');
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteGroup = async () => {
    if (!meta) return;
    setBusy(true);
    try {
      await deleteGroupCompletely(meta.username);
      notify('success', `Deleted @${meta.username}.`);
      onGroupDeleted();
    } catch (err) {
      notify('error', extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {meta && (
        <div className="rounded-3xl bg-[#12142e]/95 p-5 ring-1 ring-[#22d3ee]/45 sm:p-6">
          <h2 className="font-display mb-3 text-sm font-bold tracking-[0.14em] text-[#5ee7ff]">
            INVITE &amp; SHARE LINKS
          </h2>

          <div className="space-y-3">
            <div>
              <span className="mb-1 block text-xs text-[#9aa3c7]">Public Group Link</span>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  readOnly
                  value={buildGroupUrl(meta.username)}
                  className="min-h-10 flex-1 rounded-xl bg-[#0d0f26] px-3.5 text-xs text-[#eef0ff] ring-1 ring-[#2e3266]"
                />
                <button
                  type="button"
                  onClick={() => handleCopy(buildGroupUrl(meta.username), 'Group link')}
                  className="inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#1a1e46] px-4 text-xs font-semibold text-[#5ee7ff] ring-1 ring-[#22d3ee]/40"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </button>
              </div>
            </div>

            <div>
              <span className="mb-1 block text-xs text-[#9aa3c7]">
                Secret Invite Link (marks requests as invited or auto-joins in Invite mode)
              </span>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  readOnly
                  value={buildInviteUrl(meta.username, meta.inviteCode)}
                  className="min-h-10 flex-1 rounded-xl bg-[#0d0f26] px-3.5 text-xs text-[#2ee6a8] ring-1 ring-[#2ee6a8]/40"
                />
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(buildInviteUrl(meta.username, meta.inviteCode), 'Invite link')
                    }
                    className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-4 text-xs font-bold text-[#10131f]"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy Invite</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRegenerateInvite}
                    title="Generate a new invite code and invalidate the old link"
                    className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full bg-[#0d0f26] px-3 text-xs font-semibold text-[#aab3d9] ring-1 ring-[#2e3266] hover:text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="rounded-3xl bg-[#12142e]/95 p-5 ring-1 ring-[#2a2e55] sm:p-6"
      >
        <h2 className="font-display mb-4 text-sm font-bold tracking-[0.14em] text-[#ffd94d]">
          {meta ? 'GROUP DETAILS & ACCESS POLICY' : 'SITE BRANDING'}
        </h2>

        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">Group Title</span>
          <input
            type="text"
            required
            maxLength={LIMITS.GROUP_NAME_MAX}
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            className="w-full rounded-xl bg-[#0d0f26] px-4 py-2.5 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#ffd94d]"
          />
        </label>

        <label className="mt-4 block">
          <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">
            Optional Tagline (shown quietly under the title)
          </span>
          <input
            type="text"
            maxLength={LIMITS.SUBTITLE_MAX}
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="Leave blank for the exact minimal header"
            className="w-full rounded-xl bg-[#0d0f26] px-4 py-2.5 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#ffd94d]"
          />
        </label>

        {meta && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">Join Policy</span>
              <select
                value={joinMode}
                onChange={(e) => setJoinMode(e.target.value as JoinMode)}
                className="min-h-11 w-full rounded-xl bg-[#0d0f26] px-3 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#ffd94d]"
              >
                <option value="request">Approval Required (review join requests)</option>
                <option value="invite_auto">Instant Join with Invite Link</option>
                <option value="open">Open (anyone signed in can join)</option>
              </select>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">Visibility</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setVisibility('public')}
                  className={`flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-semibold ${
                    visibility === 'public'
                      ? 'bg-[#22d3ee]/20 text-[#5ee7ff] ring-1 ring-[#22d3ee]/60'
                      : 'bg-[#0d0f26] text-[#9aa3c7] ring-1 ring-[#2e3266]'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Public</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVisibility('unlisted')}
                  className={`flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-semibold ${
                    visibility === 'unlisted'
                      ? 'bg-[#f5b921]/20 text-[#ffd94d] ring-1 ring-[#f5b921]/60'
                      : 'bg-[#0d0f26] text-[#9aa3c7] ring-1 ring-[#2e3266]'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Link Only</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="font-display mt-5 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-6 text-xs font-black tracking-[0.12em] text-[#10131f] disabled:opacity-60"
        >
          <Save className="h-4 w-4" aria-hidden="true" />
          <span>{busy ? 'SAVING…' : 'SAVE SETTINGS'}</span>
        </button>
      </form>

      {/* Cloud Backup Storage & Restore */}
      <div className="rounded-3xl bg-[#12142e]/95 p-5 ring-1 ring-[#2ee6a8]/40 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display flex items-center gap-2 text-sm font-bold tracking-[0.14em] text-[#2ee6a8]">
              <Cloud className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>CLOUD BACKUP STORAGE</span>
            </h2>
            <p className="mt-1 text-xs text-[#9aa3c7]">
              Save snapshots of branding, posts, rules, and milestones to cloud storage so you can
              restore any version anytime.
            </p>
          </div>
          <button
            type="button"
            disabled={backupsLoading || busy}
            onClick={loadBackups}
            className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#0d0f26] px-3.5 text-xs font-semibold text-[#5ee7ff] ring-1 ring-[#22d3ee]/40 hover:bg-[#22d3ee]/10 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${backupsLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>

        <form onSubmit={handleCreateBackup} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            maxLength={LIMITS.BACKUP_LABEL_MAX}
            value={backupLabel}
            onChange={(e) => setBackupLabel(e.target.value)}
            placeholder="Backup label (e.g. Before team update)"
            className="min-h-11 flex-1 rounded-xl bg-[#0d0f26] px-3.5 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#2ee6a8]"
          />
          <button
            type="submit"
            disabled={busy}
            className="font-display inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-5 text-xs font-black tracking-[0.1em] whitespace-nowrap text-[#10131f] disabled:opacity-60"
          >
            <Cloud className="h-4 w-4" aria-hidden="true" />
            <span>{busy ? 'SAVING…' : 'SAVE CLOUD BACKUP'}</span>
          </button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#9aa3c7]">
          <HardDrive className="h-3.5 w-3.5 text-[#5ee7ff]" aria-hidden="true" />
          <span>
            {localCacheTime
              ? `Device cache updated ${formatBackupTime(localCacheTime)} (offline fallback active).`
              : 'Device cache will save automatically after loading group data.'}
          </span>
        </div>

        <div className="mt-4">
          {backupsLoading && backups.length === 0 ? (
            <p className="rounded-2xl bg-[#0d0f26]/70 px-4 py-5 text-center text-xs text-[#9aa3c7] ring-1 ring-[#2a2e55]">
              Loading saved backups…
            </p>
          ) : backups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#2e3266] bg-[#0d0f26]/60 px-4 py-6 text-center">
              <p className="text-xs text-[#c6cbf0]">No cloud backups saved yet.</p>
              <p className="mt-1 text-xs text-[#9aa3c7]">
                Click Save Cloud Backup above to create your first restore point.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {backups.map((bkp) => (
                <li
                  key={bkp.id}
                  className="rounded-2xl bg-[#0d0f26]/85 p-3.5 ring-1 ring-[#2a2e55] sm:p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-white">{bkp.label}</p>
                      <p className="mt-0.5 text-xs text-[#9aa3c7] tabular-nums">
                        {formatBackupTime(bkp.createdAt)} · {bkp.postCount} posts · {bkp.ruleCount}{' '}
                        rules · {bkp.milestoneCount} milestones
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setConfirmDeleteBackupId(null);
                          setConfirmRestoreId(confirmRestoreId === bkp.id ? null : bkp.id);
                        }}
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#141636] px-3.5 text-xs font-semibold text-[#ffd94d] ring-1 ring-[#f5b921]/45 hover:bg-[#f5b921]/10 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Restore</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setConfirmRestoreId(null);
                          setConfirmDeleteBackupId(confirmDeleteBackupId === bkp.id ? null : bkp.id);
                        }}
                        aria-label={`Delete backup ${bkp.label}`}
                        className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#141636] text-[#fb8fa5] ring-1 ring-[#fb7185]/40 hover:bg-[#fb7185]/10 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {confirmRestoreId === bkp.id && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#f5b921]/10 px-4 py-2.5 ring-1 ring-[#f5b921]/45">
                      <p className="text-xs text-[#ffd94d]">
                        Replace current data with <strong>{bkp.label}</strong>?
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRestoreBackup(bkp)}
                          className="cursor-pointer rounded-full bg-[#ffd94d] px-3.5 py-1 text-xs font-bold text-[#10131f] disabled:opacity-60"
                        >
                          Confirm Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreId(null)}
                          className="cursor-pointer rounded-full bg-[#0d0f26] px-3 py-1 text-xs font-medium text-[#aab3d9]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {confirmDeleteBackupId === bkp.id && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#fb7185]/10 px-4 py-2.5 ring-1 ring-[#fb7185]/45">
                      <p className="text-xs text-[#fb8fa5]">
                        Delete backup <strong>{bkp.label}</strong>?
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteBackup(bkp)}
                          className="cursor-pointer rounded-full bg-[#fb7185] px-3.5 py-1 text-xs font-bold text-[#10131f] disabled:opacity-60"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteBackupId(null)}
                          className="cursor-pointer rounded-full bg-[#0d0f26] px-3 py-1 text-xs font-medium text-[#aab3d9]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* JSON File Export/Import & Danger Zone */}
      <div className="rounded-3xl bg-[#12142e]/95 p-5 ring-1 ring-[#2a2e55] sm:p-6">
        <h3 className="font-display text-sm font-bold tracking-[0.14em] text-[#aab3d9]">
          FILE BACKUP &amp; DANGER ZONE
        </h3>
        <p className="mt-1.5 text-xs text-[#9aa3c7]">
          Download or import a JSON backup file
          {meta ? ', or permanently delete this group.' : ', or restore the original cloned defaults.'}
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportFile}
          className="hidden"
          aria-hidden="true"
        />

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={handleExport}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full bg-[#0d0f26] px-4 text-xs font-semibold text-[#5ee7ff] ring-1 ring-[#22d3ee]/40 hover:bg-[#22d3ee]/10 disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export JSON Backup</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full bg-[#0d0f26] px-4 text-xs font-semibold text-[#2ee6a8] ring-1 ring-[#2ee6a8]/40 hover:bg-[#2ee6a8]/10 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Import JSON Backup</span>
          </button>

          {!meta ? (
            !confirmReset ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmReset(true)}
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full bg-[#0d0f26] px-4 text-xs font-semibold text-[#fb8fa5] ring-1 ring-[#fb7185]/40 hover:bg-[#fb7185]/10"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Restore Original Defaults</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 rounded-full bg-[#fb7185]/10 px-4 py-1.5 ring-1 ring-[#fb7185]/50">
                <span className="text-xs text-[#fb8fa5]">Overwrite all edits?</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await onReset();
                    setConfirmReset(false);
                  }}
                  className="cursor-pointer rounded-full bg-[#fb7185] px-3 py-1 text-xs font-bold text-[#10131f]"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="cursor-pointer rounded-full bg-[#0d0f26] px-3 py-1 text-xs font-medium text-[#aab3d9]"
                >
                  Cancel
                </button>
              </div>
            )
          ) : !confirmDeleteGroup ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDeleteGroup(true)}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full bg-[#0d0f26] px-4 text-xs font-semibold text-[#fb8fa5] ring-1 ring-[#fb7185]/40 hover:bg-[#fb7185]/10"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Delete @{meta.username}</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2 rounded-full bg-[#fb7185]/10 px-4 py-1.5 ring-1 ring-[#fb7185]/50">
              <span className="text-xs text-[#fb8fa5]">Permanently delete this group?</span>
              <button
                type="button"
                disabled={busy}
                onClick={handleDeleteGroup}
                className="cursor-pointer rounded-full bg-[#fb7185] px-3 py-1 text-xs font-bold text-[#10131f]"
              >
                Confirm Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteGroup(false)}
                className="cursor-pointer rounded-full bg-[#0d0f26] px-3 py-1 text-xs font-medium text-[#aab3d9]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        {pendingImport && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#2ee6a8]/10 px-4 py-3 ring-1 ring-[#2ee6a8]/45">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[#2ee6a8]">
                Ready to import {pendingImport.fileName}
              </p>
              <p className="mt-0.5 text-xs text-[#c6cbf0] tabular-nums">
                {pendingImport.payload.settings.groupName} · {pendingImport.payload.posts.length}{' '}
                posts · {pendingImport.payload.rules.length} rules ·{' '}
                {pendingImport.payload.milestones.length} milestones
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmImport}
                className="cursor-pointer rounded-full bg-[#2ee6a8] px-4 py-1.5 text-xs font-bold text-[#10131f] disabled:opacity-60"
              >
                {busy ? 'Restoring…' : 'Restore from JSON'}
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="cursor-pointer rounded-full bg-[#0d0f26] px-3 py-1.5 text-xs font-medium text-[#aab3d9]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
