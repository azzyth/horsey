import { LogIn, Settings } from 'lucide-react';
import type { MemberProfile, PresenceStatus } from '../types';
import { MemberAvatar, PRESENCE_META } from './MemberAvatar';

interface UserDockProps {
  profile: MemberProfile | null;
  signedIn: boolean;
  onOpenSettings: () => void;
  onCyclePresence?: (next: PresenceStatus) => void;
  onSignIn: () => void;
}

const PRESENCE_ORDER: PresenceStatus[] = ['online', 'idle', 'dnd', 'invisible'];

export function UserDock({
  profile,
  signedIn,
  onOpenSettings,
  onCyclePresence,
  onSignIn,
}: UserDockProps) {
  if (!signedIn || !profile) {
    return (
      <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/35 px-2.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <MemberAvatar avatarMode="sprite" avatarKey="horse" presence="invisible" showPresence size={32} />
          <div className="min-w-0 leading-tight">
            <div className="truncate text-xs font-medium text-[var(--color-cream)]">Guest</div>
            <div className="truncate font-pixel text-[10px] text-[var(--color-sage-dim)]">
              sign in for DMs
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onSignIn}
          aria-label="Sign in"
          title="Sign in with Google"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--color-verified)]/18 text-[var(--color-verified)] transition hover:bg-[var(--color-verified)]/28"
        >
          <LogIn className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  const presence = profile.presence || 'online';
  const nextPresence =
    PRESENCE_ORDER[(PRESENCE_ORDER.indexOf(presence) + 1) % PRESENCE_ORDER.length];

  return (
    <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/40 px-2.5 py-2">
      <button
        type="button"
        onClick={() => onCyclePresence?.(nextPresence)}
        title={`Status: ${PRESENCE_META[presence].label} — click to cycle`}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-xl px-1 py-0.5 text-left transition hover:bg-white/[0.05]"
      >
        <MemberAvatar
          avatarMode={profile.avatarMode}
          avatarKey={profile.avatarKey}
          photoURL={profile.photoURL}
          presence={presence}
          showPresence
          size={32}
          label={profile.displayName}
        />
        <div className="min-w-0 leading-tight">
          <div className="truncate text-xs font-semibold text-[var(--color-cream)]">
            {profile.displayName}
          </div>
          <div className="truncate font-pixel text-[10px] text-[var(--color-sage-muted)]">
            {profile.customStatus || (profile.handle ? `@${profile.handle}` : PRESENCE_META[presence].label)}
          </div>
        </div>
      </button>

      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="User settings"
        title="Settings"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[var(--color-sage-muted)] transition hover:bg-white/[0.08] hover:text-[var(--color-cream)]"
      >
        <Settings className="h-4 w-4" />
      </button>
    </div>
  );
}
