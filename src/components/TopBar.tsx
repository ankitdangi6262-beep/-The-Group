import { useState } from 'react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import { Compass, Crown, LogIn, LogOut, Plus } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  user: User | null;
  currentUsername: string | null;
  onGoHome: () => void;
  onGoGroups: () => void;
  onOpenCreate: () => void;
}

export function TopBar({
  user,
  currentUsername,
  onGoHome,
  onGoGroups,
  onOpenCreate,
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

  return (
    <div className="sticky top-0 z-30 border-b border-[#2a2e55]/70 bg-[#090a1e]/85 backdrop-blur-md">
      <div className="mx-auto flex h-12 w-full max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
        {/* Zone 1: Brand / Flagship link */}
        <button
          type="button"
          onClick={onGoHome}
          className="font-display inline-flex cursor-pointer items-center gap-2 text-sm font-black tracking-[0.08em] whitespace-nowrap text-white shrink-0 transition-colors hover:text-[#ffd94d]"
        >
          <Crown className="h-4 w-4 text-[#ffd94d]" strokeWidth={2.4} aria-hidden="true" />
          <span>NIOR</span>
        </button>

        {/* Zone 2: Navigation links */}
        <nav className="flex items-center gap-4 text-xs font-medium text-[#aab3d9] sm:gap-6 sm:text-sm">
          <button
            type="button"
            onClick={onGoGroups}
            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors hover:text-white"
          >
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Groups</span>
          </button>

          {currentUsername && (
            <span className="hidden truncate max-w-[140px] text-xs text-[#9aa3c7] sm:inline">
              @{currentUsername}
            </span>
          )}
        </nav>

        {/* Zone 3: Single primary action + install + account control */}
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-3 text-xs font-bold whitespace-nowrap shrink-0 text-[#10131f] transition-opacity hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.8} aria-hidden="true" />
            <span>Create</span>
          </button>

          {user ? (
            <button
              type="button"
              onClick={handleSignOut}
              title={`Sign out (${user.email ?? 'Account'})`}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-[#141636] px-2.5 text-xs font-medium whitespace-nowrap shrink-0 text-[#aab3d9] ring-1 ring-[#2e3266] transition-colors hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Out</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={signingIn}
              onClick={handleSignIn}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-[#141636] px-2.5 text-xs font-medium whitespace-nowrap shrink-0 text-[#eef0ff] ring-1 ring-[#2e3266] transition-colors hover:text-[#ffd94d]"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sign In</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
