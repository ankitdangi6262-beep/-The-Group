import { useState } from 'react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import { ArrowRight, Compass, Home, LogIn, LogOut, Plus, Users } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { PWAInstallButton } from './PWAInstallButton';

interface GroupShortcut {
  username: string;
  groupName: string;
}

interface TopBarProps {
  user: User | null;
  isHome: boolean;
  currentUsername: string | null;
  currentGroupName: string | null;
  lastGroup: GroupShortcut | null;
  onGoHome: () => void;
  onGoGroups: () => void;
  onOpenCreate: () => void;
  onOpenGroup: (username: string) => void;
}

export function TopBar({
  user,
  isHome,
  currentUsername,
  currentGroupName,
  lastGroup,
  onGoHome,
  onGoGroups,
  onOpenCreate,
  onOpenGroup,
}: TopBarProps) {
  const [signingIn, setSigningIn] = useState(false);

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch {
      // User closed popup or cancelled; ignore silently.
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch {
      // Ignore sign-out errors.
    }
  };

  // When inside a group, show the current group first (primary) and HOME as the secondary option.
  if (currentUsername) {
    const label = currentGroupName || `@${currentUsername}`;
    return (
      <div className="sticky top-0 z-30 border-b border-[#2a2e55]/70 bg-[#090a1e]/85 backdrop-blur-md">
        <div className="mx-auto flex h-12 w-full max-w-4xl items-center gap-2.5 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => onOpenGroup(currentUsername)}
            title={`Current group: ${label}`}
            className="font-display inline-flex min-h-8 max-w-[220px] min-w-0 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ffd94d]/20 to-[#22d3ee]/20 px-3.5 text-xs font-bold tracking-[0.06em] whitespace-nowrap text-[#ffd94d] ring-1 ring-[#f5b921]/55 transition-colors hover:text-white sm:max-w-[280px]"
          >
            <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{label}</span>
          </button>

          <button
            type="button"
            onClick={onGoHome}
            className="font-display inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#141636] px-3.5 text-xs font-semibold tracking-[0.1em] whitespace-nowrap text-[#aab3d9] ring-1 ring-[#2e3266] transition-colors hover:bg-[#1e2252] hover:text-white"
          >
            <Home className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
            <span>HOME</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="sticky top-0 z-30 border-b border-[#2a2e55]/70 bg-[#090a1e]/90 backdrop-blur-md">
      <div className="mx-auto w-full max-w-4xl px-4 sm:px-6">
        <div className="flex h-12 items-center justify-between gap-3">
          {/* Zone 1: Brand / Home link */}
          <button
            type="button"
            onClick={onGoHome}
            className="font-display inline-flex shrink-0 cursor-pointer items-center gap-2 text-sm font-black tracking-[0.12em] whitespace-nowrap text-white transition-colors hover:text-[#ffd94d]"
          >
            <img
              src="/aurex-logo.png"
              alt="Aurex"
              referrerPolicy="no-referrer"
              className="h-7 w-7 rounded-lg ring-1 ring-[#f5b921]/45"
            />
            <span className="title-gradient">AUREX</span>
          </button>

          {/* Zone 2: Navigation links + quick return to the group you're in */}
          <nav className="flex min-w-0 items-center gap-3 text-xs font-medium text-[#aab3d9] sm:gap-5 sm:text-sm">
            <button
              type="button"
              onClick={onGoHome}
              className="hidden shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap transition-colors hover:text-white sm:inline-flex"
            >
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Home</span>
            </button>

            {lastGroup && (
              <button
                type="button"
                onClick={() => onOpenGroup(lastGroup.username)}
                title={`Back to ${lastGroup.groupName}`}
                className="inline-flex min-h-7 max-w-[130px] min-w-0 cursor-pointer items-center gap-1 rounded-full bg-[#141636] px-2.5 text-xs font-semibold whitespace-nowrap text-[#5ee7ff] ring-1 ring-[#22d3ee]/40 transition-colors hover:bg-[#22d3ee]/15 sm:max-w-[180px]"
              >
                <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{lastGroup.groupName}</span>
              </button>
            )}

            {!isHome && (
              <button
                type="button"
                onClick={onGoGroups}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap transition-colors hover:text-white"
              >
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Groups</span>
              </button>
            )}
          </nav>

          {/* Zone 3: Compact action buttons + install + account control */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onOpenCreate}
              className="inline-flex min-h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-gradient-to-r from-[#ffd94d] via-[#a3e635] to-[#2ee6c8] px-2.5 text-[11px] font-bold whitespace-nowrap text-[#10131f] transition-opacity hover:opacity-90 sm:min-h-8 sm:px-3 sm:text-xs"
            >
              <Plus className="h-3 w-3 sm:h-3.5 sm:w-3.5" strokeWidth={2.8} aria-hidden="true" />
              <span>Create</span>
            </button>

            {isHome && (
              <button
                type="button"
                onClick={onGoGroups}
                className="inline-flex min-h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-[#141636] px-2.5 text-[11px] font-semibold whitespace-nowrap text-[#eef0ff] ring-1 ring-[#2e3266] transition-colors hover:text-[#ffd94d] hover:ring-[#f5b921]/50 sm:min-h-8 sm:px-3 sm:text-xs"
              >
                <span>Explore</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            )}

            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                title={`Sign out (${user.email ?? 'Account'})`}
                className="inline-flex min-h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-[#141636] px-2 text-[11px] font-medium whitespace-nowrap text-[#aab3d9] ring-1 ring-[#2e3266] transition-colors hover:text-white sm:min-h-8 sm:px-2.5 sm:text-xs"
              >
                <LogOut className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Out</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={signingIn}
                onClick={handleSignIn}
                className="inline-flex min-h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-[#141636] px-2 text-[11px] font-medium whitespace-nowrap text-[#eef0ff] ring-1 ring-[#2e3266] transition-colors hover:text-[#ffd94d] sm:min-h-8 sm:px-2.5 sm:text-xs"
              >
                <LogIn className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Sign In</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
