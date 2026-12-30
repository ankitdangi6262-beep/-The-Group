import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { signInWithPopup, type User } from 'firebase/auth';
import {
  ArrowRight,
  Check,
  Crown,
  Globe,
  Link2,
  Lock,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import {
  checkUsernameAvailable,
  createGroup,
  fetchPublicGroups,
  fetchUserMemberships,
  normalizeUsername,
  validateUsernameFormat,
} from '../lib/groups';
import {
  LIMITS,
  type GroupMeta,
  type GroupVisibility,
  type JoinMode,
  type UserMembership,
} from '../types';

interface GroupsHubProps {
  user: User | null;
  flagshipName: string;
  flagshipFilled: number;
  flagshipTotal: number;
  initialOpenCreate?: boolean;
  onConsumeOpenCreate?: () => void;
  onOpenFlagship: () => void;
  onOpenGroup: (username: string) => void;
  onOpenGroupAdmin: (username: string) => void;
}

export function GroupsHub({
  user,
  flagshipName,
  flagshipFilled,
  flagshipTotal,
  initialOpenCreate,
  onConsumeOpenCreate,
  onOpenFlagship,
  onOpenGroup,
  onOpenGroupAdmin,
}: GroupsHubProps) {
  const [groups, setGroups] = useState<GroupMeta[]>([]);
  const [memberships, setMemberships] = useState<UserMembership[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [jumpUsername, setJumpUsername] = useState('');
  const [showCreate, setShowCreate] = useState(Boolean(initialOpenCreate));

  useEffect(() => {
    if (initialOpenCreate) {
      setShowCreate(true);
      onConsumeOpenCreate?.();
    }
  }, [initialOpenCreate, onConsumeOpenCreate]);

  const loadDirectory = async () => {
    setLoading(true);
    setError(null);
    try {
      const publicGroups = await fetchPublicGroups();
      setGroups(publicGroups);
      if (user) {
        const myList = await fetchUserMemberships(user.uid);
        setMemberships(myList);
      } else {
        setMemberships([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load groups.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDirectory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) =>
        g.groupName.toLowerCase().includes(q) ||
        g.username.toLowerCase().includes(q) ||
        g.subtitle.toLowerCase().includes(q)
    );
  }, [groups, search]);

  const handleJump = (e: FormEvent) => {
    e.preventDefault();
    const slug = normalizeUsername(jumpUsername.replace(/^@/, ''));
    if (!slug) return;
    if (slug === 'nior-group') {
      onOpenFlagship();
      return;
    }
    onOpenGroup(slug);
  };

  return (
    <div className="nior-bg relative min-h-screen text-[var(--text)]">
      <div className="nior-grid pointer-events-none absolute inset-0" aria-hidden="true" />

      <main className="relative mx-auto w-full max-w-4xl px-4 pb-16 sm:px-6">
        <header className="flex flex-col gap-5 pt-7 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display title-gradient text-[clamp(1.6rem,5vw,2.6rem)] leading-tight font-black tracking-[0.06em]">
              GROUPS
            </h1>
            <p className="mt-1.5 max-w-xl text-sm text-[#9aa3c7] sm:text-base">
              Create your own group with a unique username, share an invite link, and approve
              member requests right from your admin panel.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="font-display inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ffd94d] via-[#a3e635] to-[#2ee6c8] px-6 text-xs font-black tracking-[0.12em] whitespace-nowrap text-[#10131f] shadow-[0_0_22px_rgba(163,230,53,0.4)] sm:text-sm"
          >
            <Plus className="h-4 w-4" strokeWidth={2.8} aria-hidden="true" />
            <span>CREATE GROUP</span>
          </button>
        </header>

        {/* Quick join by @username */}
        <form
          onSubmit={handleJump}
          className="mt-6 flex flex-col gap-3 rounded-3xl bg-[#12142e]/90 p-4 ring-1 ring-[#2a2e55] sm:flex-row sm:items-center"
        >
          <div className="relative flex-1">
            <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 font-semibold text-[#ffd94d]">
              @
            </span>
            <input
              type="text"
              value={jumpUsername}
              onChange={(e) => setJumpUsername(e.target.value)}
              placeholder="Enter a group username to open or request to join…"
              className="min-h-11 w-full rounded-xl bg-[#0d0f26] pr-4 pl-9 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#22d3ee]"
            />
          </div>
          <button
            type="submit"
            disabled={!jumpUsername.trim()}
            className="font-display inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1a1e46] px-6 text-xs font-bold tracking-[0.12em] text-[#5ee7ff] ring-1 ring-[#22d3ee]/45 transition-colors hover:bg-[#22d3ee]/15 disabled:opacity-45"
          >
            <span>OPEN GROUP</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>

        {/* Create Group Modal / Inline Panel */}
        {showCreate && (
          <CreateGroupPanel
            user={user}
            onClose={() => setShowCreate(false)}
            onCreated={async (meta) => {
              setShowCreate(false);
              await loadDirectory();
              onOpenGroupAdmin(meta.username);
            }}
          />
        )}

        {/* My Groups */}
        {user && memberships.length > 0 && (
          <section className="mt-8">
            <h2 className="font-display mb-3 text-xs font-bold tracking-[0.18em] text-[#aab3d9] sm:text-sm">
              MY GROUPS ({memberships.length})
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {memberships.map((m) => (
                <div
                  key={m.username}
                  className="flex items-center justify-between gap-3 rounded-3xl bg-[#12142e]/92 px-5 py-4 ring-1 ring-[#f5b921]/45"
                >
                  <button
                    type="button"
                    onClick={() => onOpenGroup(m.username)}
                    className="min-w-0 flex-1 cursor-pointer text-left"
                  >
                    <p className="font-display truncate text-sm font-bold text-white sm:text-base">
                      {m.groupName}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-[#9aa3c7]">
                      @{m.username} · {m.role === 'owner' ? 'Owner' : 'Member'}
                    </p>
                  </button>
                  <div className="flex shrink-0 items-center gap-2">
                    {m.role === 'owner' && (
                      <button
                        type="button"
                        onClick={() => onOpenGroupAdmin(m.username)}
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full bg-[#0d0f26] px-3 text-xs font-semibold text-[#ffd94d] ring-1 ring-[#f5b921]/45 hover:bg-[#f5b921]/10"
                      >
                        <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Manage</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenGroup(m.username)}
                      className="inline-flex min-h-9 cursor-pointer items-center rounded-full bg-[#1a1e46] px-3 text-xs font-semibold text-[#5ee7ff] ring-1 ring-[#22d3ee]/40 hover:bg-[#22d3ee]/15"
                    >
                      Open
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Public Directory */}
        <section className="mt-8">
          <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="font-display text-xs font-bold tracking-[0.18em] text-[#aab3d9] sm:text-sm">
              PUBLIC GROUPS
            </h2>
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9aa3c7]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search groups…"
                className="min-h-9 w-full rounded-full bg-[#12142e] pr-4 pl-9 text-xs text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#22d3ee]"
              />
            </div>
          </div>

          {error && (
            <div className="mb-4 rounded-2xl bg-[#fb7185]/10 px-4 py-3 text-xs text-[#fb8fa5] ring-1 ring-[#fb7185]/40">
              {error}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {/* Flagship NIOR Group always featured */}
            {(!search.trim() ||
              flagshipName.toLowerCase().includes(search.toLowerCase()) ||
              'nior-group'.includes(search.toLowerCase())) && (
              <button
                type="button"
                onClick={onOpenFlagship}
                className="filled-glow group flex cursor-pointer items-center gap-4 rounded-3xl bg-[#12142e]/92 p-5 text-left ring-1 ring-[#f5b921]/60 transition-transform hover:-translate-y-0.5"
              >
                <div className="gold-tile flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl">
                  <Crown className="h-6 w-6 text-[#3a2700]" strokeWidth={2.2} aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-display truncate text-base font-bold text-white">
                    {flagshipName}
                  </h3>
                  <p className="mt-0.5 truncate text-xs text-[#ffd94d]">
                    /g/nior-group · Official Showcase
                  </p>
                  <p className="mt-1 text-xs text-[#9aa3c7] tabular-nums">
                    {flagshipFilled}/{flagshipTotal} posts filled
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-[#ffd94d]" aria-hidden="true" />
              </button>
            )}

            {loading && groups.length === 0 ? (
              <div className="rounded-3xl bg-[#12142e]/70 p-6 text-center text-sm text-[#9aa3c7] ring-1 ring-[#2a2e55]">
                Loading community groups…
              </div>
            ) : (
              filteredGroups.map((g) => (
                <button
                  key={g.username}
                  type="button"
                  onClick={() => onOpenGroup(g.username)}
                  className="flex cursor-pointer items-center gap-4 rounded-3xl bg-[#12142e]/92 p-5 text-left ring-1 ring-[#2a2e55] transition-colors hover:ring-[#22d3ee]/60"
                >
                  <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1d2450] to-[#12142e] ring-1 ring-[#22d3ee]/45">
                    <Users className="h-6 w-6 text-[#5ee7ff]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display truncate text-base font-bold text-white">
                      {g.groupName}
                    </h3>
                    <p className="mt-0.5 truncate text-xs text-[#5ee7ff]">
                      /g/{g.username}
                    </p>
                    <p className="mt-1 text-xs text-[#9aa3c7] tabular-nums">
                      {g.memberCount} {g.memberCount === 1 ? 'member' : 'members'} · {g.filledCount}/
                      {g.postCount} posts filled ·{' '}
                      {g.joinMode === 'open'
                        ? 'Open'
                        : g.joinMode === 'invite_auto'
                          ? 'Invite link'
                          : 'Request'}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#9aa3c7]" aria-hidden="true" />
                </button>
              ))
            )}
          </div>

          {!loading && filteredGroups.length === 0 && search.trim() && (
            <p className="py-10 text-center text-sm text-[#9aa3c7]">
              No public groups matched &ldquo;{search}&rdquo;.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}

/* ---------------- CREATE GROUP PANEL ---------------- */

function CreateGroupPanel({
  user,
  onClose,
  onCreated,
}: {
  user: User | null;
  onClose: () => void;
  onCreated: (meta: GroupMeta) => Promise<void>;
}) {
  const [groupName, setGroupName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [subtitle, setSubtitle] = useState('');
  const [visibility, setVisibility] = useState<GroupVisibility>('public');
  const [joinMode, setJoinMode] = useState<JoinMode>('request');
  const [useStarterTemplate, setUseStarterTemplate] = useState(true);
  const [availState, setAvailState] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [formatError, setFormatError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleNameChange = (val: string) => {
    setGroupName(val);
    if (!usernameEdited) {
      setUsername(normalizeUsername(val));
    }
  };

  useEffect(() => {
    if (!username) {
      setFormatError(null);
      setAvailState('idle');
      return;
    }
    const err = validateUsernameFormat(username);
    if (err) {
      setFormatError(err);
      setAvailState('idle');
      return;
    }
    setFormatError(null);
    setAvailState('checking');
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const free = await checkUsernameAvailable(username);
        if (!cancelled) {
          setAvailState(free ? 'available' : 'taken');
        }
      } catch {
        if (!cancelled) setAvailState('idle');
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username]);

  const handleSignInFirst = async () => {
    setSubmitError(null);
    setBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitError(null);
    const err = validateUsernameFormat(username);
    if (err) {
      setFormatError(err);
      return;
    }
    if (availState === 'taken') {
      setSubmitError(`@${username} is already taken.`);
      return;
    }
    setBusy(true);
    try {
      const meta = await createGroup({
        username,
        groupName,
        subtitle,
        visibility,
        joinMode,
        ownerId: user.uid,
        ownerName: user.displayName || user.email?.split('@')[0] || 'Owner',
        useStarterTemplate,
      });
      await onCreated(meta);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not create group.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-6 rounded-3xl bg-[#16183b]/95 p-5 ring-1 ring-[#f5b921]/60 sm:p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-display text-sm font-bold tracking-[0.14em] text-[#ffd94d] sm:text-base">
          CREATE A NEW GROUP
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close create group form"
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#9aa3c7] hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {!user ? (
        <div className="py-4 text-center">
          <p className="text-sm text-[#c6cbf0]">
            Sign in with Google to claim your unique group username and become its owner.
          </p>
          {submitError && (
            <p className="mt-3 text-xs text-[#fb8fa5]">{submitError}</p>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={handleSignInFirst}
            className="font-display mt-4 min-h-11 cursor-pointer rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-6 text-xs font-black tracking-[0.12em] text-[#10131f]"
          >
            {busy ? 'SIGNING IN…' : 'SIGN IN WITH GOOGLE'}
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">Group Name</span>
              <input
                type="text"
                required
                maxLength={LIMITS.GROUP_NAME_MAX}
                value={groupName}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g. Apex Builders"
                className="w-full rounded-xl bg-[#0d0f26] px-3.5 py-2.5 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#ffd94d]"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">
                Unique Username
              </span>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 font-semibold text-[#ffd94d]">
                  @
                </span>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.USERNAME_MAX}
                  value={username}
                  onChange={(e) => {
                    setUsernameEdited(true);
                    setUsername(normalizeUsername(e.target.value));
                  }}
                  placeholder="apex-builders"
                  className="w-full rounded-xl bg-[#0d0f26] py-2.5 pr-3.5 pl-8 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#ffd94d]"
                />
              </div>
              {formatError ? (
                <p className="mt-1 text-xs text-[#fb8fa5]">{formatError}</p>
              ) : availState === 'checking' ? (
                <p className="mt-1 text-xs text-[#9aa3c7]">Checking availability…</p>
              ) : availState === 'available' ? (
                <p className="mt-1 flex items-center gap-1 text-xs text-[#2ee6a8]">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>@{username} is available!</span>
                </p>
              ) : availState === 'taken' ? (
                <p className="mt-1 flex items-center gap-1 text-xs text-[#fb8fa5]">
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>@{username} is already taken.</span>
                </p>
              ) : (
                <p className="mt-1 text-xs text-[#9aa3c7]">
                  Shareable link: /g/{username || 'your-username'}
                </p>
              )}
            </label>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-[#aab3d9]">
              Tagline / Purpose (optional)
            </span>
            <input
              type="text"
              maxLength={LIMITS.SUBTITLE_MAX}
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="e.g. Builders, traders, and engineers shipping together"
              className="w-full rounded-xl bg-[#0d0f26] px-3.5 py-2.5 text-sm text-white ring-1 ring-[#2e3266] outline-none focus:ring-[#ffd94d]"
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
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

          <label className="flex cursor-pointer items-center gap-3 rounded-2xl bg-[#0d0f26]/80 px-4 py-3 ring-1 ring-[#2e3266]">
            <input
              type="checkbox"
              checked={useStarterTemplate}
              onChange={(e) => setUseStarterTemplate(e.target.checked)}
              className="h-4 w-4 accent-[#2ee6c8]"
            />
            <span className="text-xs text-[#c6cbf0] sm:text-sm">
              Start with 7 vacant role templates &amp; 6 starter rules (you can customize everything)
            </span>
          </label>

          {submitError && (
            <p className="rounded-2xl bg-[#fb7185]/10 px-4 py-3 text-xs text-[#fb8fa5] ring-1 ring-[#fb7185]/40">
              {submitError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={busy || Boolean(formatError) || availState === 'taken'}
              className="font-display inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-6 text-xs font-black tracking-[0.12em] text-[#10131f] disabled:opacity-50"
            >
              <Link2 className="h-4 w-4" aria-hidden="true" />
              <span>{busy ? 'CREATING…' : 'CREATE & GET INVITE LINK'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 cursor-pointer rounded-full bg-[#0d0f26] px-5 text-xs font-semibold text-[#aab3d9] ring-1 ring-[#2e3266] hover:text-white"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
