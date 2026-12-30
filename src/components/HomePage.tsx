import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Crown,
  Link2,
  Settings,
  Users,
} from 'lucide-react';
import {
  fetchPublicGroups,
  fetchUserMemberships,
} from '../lib/groups';
import type { User } from 'firebase/auth';
import type { GroupMeta, UserMembership } from '../types';

interface HomePageProps {
  user: User | null;
  flagshipName: string;
  flagshipFilled: number;
  flagshipTotal: number;
  onCreateGroup: () => void;
  onExploreGroups: () => void;
  onOpenFlagship: () => void;
  onOpenGroup: (username: string) => void;
  onOpenGroupAdmin: (username: string) => void;
}

export function HomePage({
  user,
  flagshipName,
  flagshipFilled,
  flagshipTotal,
  onExploreGroups,
  onOpenFlagship,
  onOpenGroup,
  onOpenGroupAdmin,
}: HomePageProps) {
  const [publicGroups, setPublicGroups] = useState<GroupMeta[]>([]);
  const [myGroups, setMyGroups] = useState<UserMembership[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingGroups(true);
      try {
        const list = await fetchPublicGroups();
        if (active) setPublicGroups(list.slice(0, 4));
      } catch {
        // Non-fatal on landing view
      }
      if (user) {
        try {
          const mine = await fetchUserMemberships(user.uid);
          if (active) setMyGroups(mine.slice(0, 4));
        } catch {
          // Non-fatal on landing view
        }
      } else if (active) {
        setMyGroups([]);
      }
      if (active) setLoadingGroups(false);
    };
    load();
    return () => {
      active = false;
    };
  }, [user]);

  const flagshipPct =
    flagshipTotal > 0 ? Math.round((flagshipFilled / flagshipTotal) * 100) : 0;

  return (
    <div className="nior-bg relative min-h-screen text-[var(--text)]">
      <div className="nior-grid pointer-events-none absolute inset-0" aria-hidden="true" />

      <main className="relative mx-auto w-full max-w-4xl px-4 pt-6 pb-16 sm:px-6">
        {/* My Groups (when signed in) */}
        {user && myGroups.length > 0 && (
          <section className="mb-6">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-display text-xs font-bold tracking-[0.18em] text-[#aab3d9] sm:text-sm">
                YOUR GROUPS
              </h2>
              <button
                type="button"
                onClick={onExploreGroups}
                className="cursor-pointer text-xs font-medium text-[#5ee7ff] hover:text-[#ffd94d]"
              >
                View all
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {myGroups.map((m) => (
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
                    <p className="mt-0.5 truncate text-xs text-[#5ee7ff]">
                      /g/{m.username}
                    </p>
                    <p className="mt-0.5 text-xs text-[#9aa3c7]">
                      {m.role === 'owner' ? 'Owner' : 'Member'}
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

        {/* Featured Showcase */}
        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="font-display text-xs font-bold tracking-[0.18em] text-[#aab3d9] sm:text-sm">
              FEATURED GROUP
            </h2>
          </div>

          <button
            type="button"
            onClick={onOpenFlagship}
            className="filled-glow group flex w-full cursor-pointer flex-col gap-4 rounded-[1.75rem] bg-[#12142e]/95 p-5 text-left ring-1 ring-[#f5b921]/60 transition-transform hover:-translate-y-0.5 sm:flex-row sm:items-center sm:p-6"
          >
            <div className="gold-tile flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl sm:h-16 sm:w-16">
              <Crown className="h-7 w-7 text-[#3a2700] sm:h-8 sm:w-8" strokeWidth={2.2} aria-hidden="true" />
            </div>

            <div className="min-w-0 flex-1">
              <h3 className="font-display title-gradient truncate text-xl font-black tracking-[0.06em] sm:text-2xl">
                {flagshipName}
              </h3>
              <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-[#5ee7ff] sm:text-sm">
                <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{window.location.origin}/g/nior-group</span>
              </p>
              <div className="mt-3 flex items-center gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#1b1e42] ring-1 ring-[#2a2e55]">
                  <div className="progress-fill h-full rounded-full" style={{ width: `${flagshipPct}%` }} />
                </div>
                <span className="font-display tabular-nums shrink-0 text-xs font-bold text-[#ffd94d] sm:text-sm">
                  {flagshipFilled}/{flagshipTotal} filled
                </span>
              </div>
            </div>

            <span className="font-display inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-5 text-xs font-black tracking-[0.1em] text-[#10131f]">
              <span>VIEW</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </button>
        </section>

        {/* Recent Public Groups */}
        {!loadingGroups && publicGroups.length > 0 && (
          <section className="mt-10">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-display text-xs font-bold tracking-[0.18em] text-[#aab3d9] sm:text-sm">
                RECENT PUBLIC GROUPS
              </h2>
              <button
                type="button"
                onClick={onExploreGroups}
                className="cursor-pointer text-xs font-medium text-[#5ee7ff] hover:text-[#ffd94d]"
              >
                Explore all
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {publicGroups.map((g) => (
                <button
                  key={g.username}
                  type="button"
                  onClick={() => onOpenGroup(g.username)}
                  className="flex cursor-pointer items-center gap-4 rounded-3xl bg-[#12142e]/90 p-4 text-left ring-1 ring-[#2a2e55] transition-colors hover:ring-[#22d3ee]/60"
                >
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1d2450] to-[#12142e] ring-1 ring-[#22d3ee]/45">
                    <Users className="h-5 w-5 text-[#5ee7ff]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display truncate text-sm font-bold text-white sm:text-base">
                      {g.groupName}
                    </h3>
                    <p className="mt-0.5 truncate text-xs text-[#5ee7ff]">/g/{g.username}</p>
                    <p className="mt-0.5 text-xs text-[#9aa3c7] tabular-nums">
                      {g.memberCount} {g.memberCount === 1 ? 'member' : 'members'} · {g.filledCount}/
                      {g.postCount} filled
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#9aa3c7]" aria-hidden="true" />
                </button>
              ))}
            </div>
          </section>
        )}

        <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-[#2a2e55]/60 pt-5 text-xs text-[#9aa3c7]">
          <span>NIOR Group Platform</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onOpenFlagship}
              className="cursor-pointer transition-colors hover:text-white"
            >
              NIOR Group
            </button>
            <button
              type="button"
              onClick={onExploreGroups}
              className="cursor-pointer transition-colors hover:text-white"
            >
              Groups
            </button>
          </div>
        </footer>
      </main>
    </div>
  );
}
