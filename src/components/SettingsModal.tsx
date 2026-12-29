import { useState } from 'react';
import { Check, LogOut, Palette, Shield, User as UserIcon, X } from 'lucide-react';
import type {
  AccentTheme,
  AvatarMode,
  ChatDensity,
  DmPolicy,
  MemberProfile,
  PresenceStatus,
  RelationshipRecord,
  UserSettings,
} from '../types';
import { AsciiEmojiSprite } from './AsciiEmojiSprite';
import { MemberAvatar, PRESENCE_META } from './MemberAvatar';

type SettingsTab = 'profile' | 'appearance' | 'privacy';

const AVATAR_PRESETS = [
  { key: 'horse', label: 'Horsey' },
  { key: 'otaku', label: 'Otaku' },
  { key: 'controller', label: 'Gamepad' },
  { key: 'chip', label: 'Chip' },
  { key: 'palette', label: 'Palette' },
  { key: 'compass', label: 'Compass' },
  { key: 'coffee', label: 'Coffee' },
];

const BANNER_SWATCHES = ['#6AD9C5', '#B8A8F8', '#F2A39A', '#EAB668', '#7CB4E8', '#8ED1B2'];

const ACCENT_THEMES: { id: AccentTheme; name: string; hex: string }[] = [
  { id: 'mint', name: 'Meadow Mint', hex: '#6AD9C5' },
  { id: 'lavender', name: 'Otaku Lavender', hex: '#B8A8F8' },
  { id: 'coral', name: 'Coral Ember', hex: '#F2A39A' },
  { id: 'cyan', name: 'Sky Cyan', hex: '#7CB4E8' },
];

interface SettingsModalProps {
  profile: MemberProfile;
  settings: UserSettings;
  blockedRelationships: RelationshipRecord[];
  memberMap: Map<string, MemberProfile>;
  onSaveProfile: (patch: {
    displayName: string;
    handle: string;
    bio: string;
    customStatus: string;
    presence: PresenceStatus;
    avatarMode: AvatarMode;
    avatarKey: string;
    bannerHex: string;
    showStreak: boolean;
    pinnedNiches: string[];
  }) => Promise<void>;
  onSaveSettings: (patch: {
    dmPolicy: DmPolicy;
    accentTheme: AccentTheme;
    density: ChatDensity;
    backdropMotion: boolean;
  }) => Promise<void>;
  onUnblock: (pairId: string, targetUid: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({
  profile,
  settings,
  blockedRelationships,
  memberMap,
  onSaveProfile,
  onSaveSettings,
  onUnblock,
  onSignOut,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('profile');

  // Profile form state
  const [displayName, setDisplayName] = useState(profile.displayName || '');
  const [handle, setHandle] = useState(profile.handle || '');
  const [bio, setBio] = useState(profile.bio || '');
  const [customStatus, setCustomStatus] = useState(profile.customStatus || '');
  const [presence, setPresence] = useState<PresenceStatus>(profile.presence || 'online');
  const [avatarMode, setAvatarMode] = useState<AvatarMode>(profile.avatarMode || 'sprite');
  const [avatarKey, setAvatarKey] = useState(profile.avatarKey || 'horse');
  const [customEmoji, setCustomEmoji] = useState(
    profile.avatarMode === 'emoji' ? profile.avatarKey || '🦊' : '🦊'
  );
  const [bannerHex, setBannerHex] = useState(profile.bannerHex || '#6AD9C5');
  const [showStreak, setShowStreak] = useState(profile.showStreak !== false);
  const [pinnedNiches, setPinnedNiches] = useState<string[]>(profile.pinnedNiches || []);

  // Settings form state
  const [dmPolicy, setDmPolicy] = useState<DmPolicy>(settings.dmPolicy || 'friends_or_verified');
  const [accentTheme, setAccentTheme] = useState<AccentTheme>(settings.accentTheme || 'mint');
  const [density, setDensity] = useState<ChatDensity>(settings.density || 'cozy');
  const [backdropMotion, setBackdropMotion] = useState<boolean>(settings.backdropMotion !== false);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const earnedNiches = Object.keys(profile.nicheMeters || {});

  const togglePinned = (niche: string) => {
    setPinnedNiches((prev) => {
      if (prev.includes(niche)) return prev.filter((n) => n !== niche);
      if (prev.length >= 3) return [...prev.slice(1), niche];
      return [...prev, niche];
    });
  };

  const handleSaveProfileClick = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveProfile({
        displayName,
        handle,
        bio,
        customStatus,
        presence,
        avatarMode,
        avatarKey: avatarMode === 'emoji' ? customEmoji || '🐴' : avatarKey,
        bannerHex,
        showStreak,
        pinnedNiches,
      });
      setFeedback({ kind: 'ok', text: 'Profile updated.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not save profile.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSettingsClick = async (nextShowStreak = showStreak) => {
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveSettings({ dmPolicy, accentTheme, density, backdropMotion });
      if (nextShowStreak !== (profile.showStreak !== false)) {
        await onSaveProfile({
          displayName,
          handle,
          bio,
          customStatus,
          presence,
          avatarMode,
          avatarKey: avatarMode === 'emoji' ? customEmoji || '🐴' : avatarKey,
          bannerHex,
          showStreak: nextShowStreak,
          pinnedNiches,
        });
      }
      setFeedback({ kind: 'ok', text: 'Settings saved across your devices.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Account settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-in horsey-glass flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden md:flex-row">
        {/* Sidebar */}
        <aside className="flex flex-row items-center justify-between border-b border-white/10 bg-black/30 p-3 md:w-56 md:flex-col md:items-stretch md:border-r md:border-b-0">
          <div className="flex flex-row gap-1 md:flex-col">
            <div className="mb-2 hidden px-2.5 font-pixel text-[10px] tracking-wide text-[var(--color-sage-dim)] uppercase md:block">
              Settings
            </div>
            {(
              [
                { id: 'profile', label: 'My Profile', icon: UserIcon },
                { id: 'appearance', label: 'Appearance', icon: Palette },
                { id: 'privacy', label: 'Privacy & DMs', icon: Shield },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setFeedback(null);
                  }}
                  className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition ${
                    active
                      ? 'bg-[var(--color-verified)]/18 text-[var(--color-verified)] ring-1 ring-[var(--color-verified)]/30'
                      : 'text-[var(--color-sage-muted)] hover:bg-white/[0.05] hover:text-[var(--color-cream)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 md:mt-auto md:flex-col md:items-stretch md:border-t md:border-white/10 md:pt-3">
            <button
              type="button"
              onClick={async () => {
                await onSignOut();
                onClose();
              }}
              className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--color-flagged)] transition hover:bg-[var(--color-flagged)]/12"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </aside>

        {/* Main Panel */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--color-cream)]">
                {tab === 'profile'
                  ? 'My Account & Profile'
                  : tab === 'appearance'
                    ? 'Appearance'
                    : 'Privacy & Direct Messages'}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--color-sage-muted)]">
                {tab === 'profile'
                  ? 'Customize how your card looks in Home, DMs, and boards.'
                  : tab === 'appearance'
                    ? 'Synced to your account across desktop and mobile.'
                    : 'Control who can message you and what shows on your public card.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 text-[var(--color-sage-muted)] transition hover:text-[var(--color-cream)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {feedback && (
            <div
              role="status"
              className={`mb-4 rounded-xl border px-3 py-2 text-xs ${
                feedback.kind === 'ok'
                  ? 'border-[var(--color-verified)]/35 bg-[var(--color-verified)]/12 text-[var(--color-verified)]'
                  : 'border-[var(--color-flagged)]/35 bg-[var(--color-flagged)]/12 text-[var(--color-flagged)]'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {tab === 'profile' && (
            <div className="space-y-4">
              {/* Live Mini Preview */}
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-black/30">
                <div
                  className="h-14"
                  style={{
                    background: `linear-gradient(135deg, ${bannerHex}55 0%, ${bannerHex}14 70%, transparent 100%)`,
                  }}
                />
                <div className="flex items-center gap-3 px-4 pb-3.5">
                  <div className="-mt-7 rounded-full bg-[#121816] p-1">
                    <MemberAvatar
                      avatarMode={avatarMode}
                      avatarKey={avatarMode === 'emoji' ? customEmoji : avatarKey}
                      photoURL={profile.photoURL}
                      presence={presence}
                      showPresence
                      size={50}
                      label={displayName}
                    />
                  </div>
                  <div className="min-w-0 pt-1">
                    <div className="truncate text-sm font-semibold text-[var(--color-cream)]">
                      {displayName || 'Your name'}
                    </div>
                    <div className="truncate font-pixel text-[11px] text-[var(--color-sage-muted)]">
                      @{handle || 'handle'} · {customStatus || PRESENCE_META[presence].label}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="text-[var(--color-sage-muted)]">Display name</span>
                  <input
                    type="text"
                    value={displayName}
                    maxLength={64}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/12 bg-black/35 px-3 py-2 text-xs text-[var(--color-cream)]"
                  />
                </label>

                <label className="block text-xs">
                  <span className="text-[var(--color-sage-muted)]">Unique @handle</span>
                  <div className="mt-1 flex items-center rounded-xl border border-white/12 bg-black/35 px-3 py-2">
                    <span className="font-pixel text-xs text-[var(--color-sage-dim)]">@</span>
                    <input
                      type="text"
                      value={handle}
                      maxLength={24}
                      onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                      className="ml-1 w-full bg-transparent font-pixel text-xs text-[var(--color-cream)] focus:outline-none"
                    />
                  </div>
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="text-[var(--color-sage-muted)]">Custom status</span>
                  <input
                    type="text"
                    value={customStatus}
                    maxLength={80}
                    placeholder="Reading vol. 4, training ML, at the gym..."
                    onChange={(e) => setCustomStatus(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/12 bg-black/35 px-3 py-2 text-xs text-[var(--color-cream)] placeholder:text-[var(--color-sage-dim)]"
                  />
                </label>

                <div className="text-xs">
                  <span className="text-[var(--color-sage-muted)]">Presence</span>
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    {(['online', 'idle', 'dnd', 'invisible'] as PresenceStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setPresence(st)}
                        className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] transition ${
                          presence === st
                            ? 'border-[var(--color-verified)]/50 bg-white/[0.08] text-[var(--color-cream)]'
                            : 'border-white/10 bg-black/25 text-[var(--color-sage-muted)]'
                        }`}
                      >
                        <span className={`h-2 w-2 rounded-full ${PRESENCE_META[st].dotClass}`} />
                        <span className="truncate">{PRESENCE_META[st].label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <label className="block text-xs">
                <span className="text-[var(--color-sage-muted)]">Short bio ({bio.length}/180)</span>
                <textarea
                  value={bio}
                  maxLength={180}
                  rows={2}
                  placeholder="Tell people what you actually build, read, or collect."
                  onChange={(e) => setBio(e.target.value)}
                  className="mt-1 w-full resize-none rounded-xl border border-white/12 bg-black/35 px-3 py-2 text-xs text-[var(--color-cream)] placeholder:text-[var(--color-sage-dim)]"
                />
              </label>

              {/* Avatar Picker */}
              <div className="horsey-inset p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-[var(--color-cream)]">Avatar style</span>
                  <div className="flex gap-1">
                    {(
                      [
                        { id: 'sprite', label: '8-bit Sprite' },
                        { id: 'emoji', label: '8-bit Emoji' },
                        { id: 'google', label: 'Google Photo' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setAvatarMode(m.id)}
                        className={`rounded-full px-2.5 py-1 text-[11px] transition ${
                          avatarMode === m.id
                            ? 'bg-[var(--color-verified)]/20 text-[var(--color-verified)] ring-1 ring-[var(--color-verified)]/35'
                            : 'bg-white/[0.04] text-[var(--color-sage-muted)]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {avatarMode === 'sprite' && (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {AVATAR_PRESETS.map((p) => (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => setAvatarKey(p.key)}
                        className={`flex flex-col items-center gap-1 rounded-xl border px-2.5 py-2 transition ${
                          avatarKey === p.key
                            ? 'border-[var(--color-verified)] bg-[var(--color-verified)]/12'
                            : 'border-white/10 bg-black/25 hover:border-white/25'
                        }`}
                      >
                        <AsciiEmojiSprite iconKey={p.key} size={28} label={p.label} />
                        <span className="font-pixel text-[9px] text-[var(--color-sage-muted)]">
                          {p.label}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {avatarMode === 'emoji' && (
                  <div className="mt-2.5 flex items-center gap-3">
                    <input
                      type="text"
                      value={customEmoji}
                      maxLength={8}
                      onChange={(e) => setCustomEmoji(e.target.value)}
                      placeholder="🦊"
                      className="w-24 rounded-xl border border-white/12 bg-black/35 px-3 py-2 text-center text-base"
                    />
                    <AsciiEmojiSprite iconKey="custom" emoji={customEmoji || '🐴'} size={36} />
                    <span className="text-[11px] text-[var(--color-sage-muted)]">
                      Any emoji converts into a crisp 8-bit avatar automatically.
                    </span>
                  </div>
                )}

                {avatarMode === 'google' && (
                  <p className="mt-2 text-[11px] text-[var(--color-sage-muted)]">
                    Uses your Google profile photo when available (falls back to 8-bit Horsey if empty).
                  </p>
                )}
              </div>

              {/* Banner Accent */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[var(--color-sage-muted)]">Profile banner accent</span>
                <div className="flex items-center gap-2">
                  {BANNER_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setBannerHex(hex)}
                      aria-label={`Banner color ${hex}`}
                      className={`flex h-7 w-7 items-center justify-center rounded-full border-2 transition ${
                        bannerHex === hex ? 'scale-110 border-white' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: hex }}
                    >
                      {bannerHex === hex && <Check className="h-3.5 w-3.5 text-[#0F1513]" />}
                    </button>
                  ))}
                </div>
              </div>

              {/* Pin 3 Favorite Niches */}
              <div className="horsey-inset p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[var(--color-cream)]">
                    Pin up to 3 Anti-LARP Meter niches
                  </span>
                  <span className="font-pixel text-[10px] text-[var(--color-sage-dim)]">
                    {pinnedNiches.length}/3 pinned
                  </span>
                </div>
                {earnedNiches.length === 0 ? (
                  <p className="mt-1.5 text-[11px] text-[var(--color-sage-dim)]">
                    Run a check-in inside any category first — your verified niches will appear here to pin at the top of your card.
                  </p>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {earnedNiches.map((niche) => {
                      const active = pinnedNiches.includes(niche);
                      const score = profile.nicheMeters?.[niche]?.score ?? 0;
                      return (
                        <button
                          key={niche}
                          type="button"
                          onClick={() => togglePinned(niche)}
                          className={`rounded-full px-2.5 py-1 font-pixel text-[11px] transition ${
                            active
                              ? 'bg-[var(--color-verified)]/20 text-[var(--color-verified)] ring-1 ring-[var(--color-verified)]/40'
                              : 'bg-white/[0.05] text-[var(--color-sage-muted)] hover:text-[var(--color-cream)]'
                          }`}
                        >
                          #{niche} ({score}%)
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveProfileClick}
                  className="horsey-ease rounded-full bg-[var(--color-verified)] px-5 py-2 text-xs font-semibold text-[#0F1513] transition hover:brightness-105 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save profile'}
                </button>
              </div>
            </div>
          )}

          {tab === 'appearance' && (
            <div className="space-y-4">
              <div className="horsey-inset p-3.5 text-xs">
                <div className="font-medium text-[var(--color-cream)]">Accent theme</div>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  {ACCENT_THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setAccentTheme(t.id)}
                      className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition ${
                        accentTheme === t.id
                          ? 'border-[var(--color-verified)] bg-white/[0.08] text-[var(--color-cream)]'
                          : 'border-white/10 bg-black/25 text-[var(--color-sage-muted)]'
                      }`}
                    >
                      <span
                        className="h-4 w-4 shrink-0 rounded-full"
                        style={{ backgroundColor: t.hex }}
                      />
                      <span className="font-medium">{t.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="horsey-inset p-3.5 text-xs">
                <div className="font-medium text-[var(--color-cream)]">Chat message density</div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'cozy', title: 'Cozy', desc: 'Roomy spacing and larger avatars' },
                      { id: 'compact', title: 'Compact', desc: 'Tighter rows to scan more posts' },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDensity(d.id)}
                      className={`rounded-xl border px-3 py-2.5 text-left transition ${
                        density === d.id
                          ? 'border-[var(--color-verified)] bg-white/[0.08]'
                          : 'border-white/10 bg-black/25'
                      }`}
                    >
                      <div className="font-medium text-[var(--color-cream)]">{d.title}</div>
                      <div className="mt-0.5 text-[11px] text-[var(--color-sage-muted)]">{d.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <label className="horsey-inset flex cursor-pointer items-center justify-between gap-3 p-3.5 text-xs">
                <div>
                  <div className="font-medium text-[var(--color-cream)]">Animated ASCII backdrop</div>
                  <div className="mt-0.5 text-[11px] text-[var(--color-sage-muted)]">
                    Turn off for a still meadow frame and lower battery use.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={backdropMotion}
                  onChange={(e) => setBackdropMotion(e.target.checked)}
                  className="h-4 w-4 accent-[var(--color-verified)]"
                />
              </label>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveSettingsClick()}
                  className="horsey-ease rounded-full bg-[var(--color-verified)] px-5 py-2 text-xs font-semibold text-[#0F1513] transition hover:brightness-105 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save appearance'}
                </button>
              </div>
            </div>
          )}

          {tab === 'privacy' && (
            <div className="space-y-4">
              <div className="horsey-inset p-3.5 text-xs">
                <div className="font-medium text-[var(--color-cream)]">Who can direct message you</div>
                <div className="mt-2.5 space-y-2">
                  {(
                    [
                      {
                        id: 'friends_or_verified',
                        title: 'Friends or shared verified category (Default)',
                        desc: 'Anyone on your friends list or verified in at least one category with you.',
                      },
                      {
                        id: 'everyone',
                        title: 'Everyone signed in',
                        desc: 'Any Horsey account can start a DM unless blocked.',
                      },
                      {
                        id: 'friends_only',
                        title: 'Friends only',
                        desc: 'Require an accepted friend request before anyone can DM you.',
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDmPolicy(opt.id)}
                      className={`block w-full rounded-xl border px-3 py-2.5 text-left transition ${
                        dmPolicy === opt.id
                          ? 'border-[var(--color-verified)] bg-white/[0.08]'
                          : 'border-white/10 bg-black/25'
                      }`}
                    >
                      <div className="font-medium text-[var(--color-cream)]">{opt.title}</div>
                      <div className="mt-0.5 text-[11px] text-[var(--color-sage-muted)]">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <label className="horsey-inset flex cursor-pointer items-center justify-between gap-3 p-3.5 text-xs">
                <div>
                  <div className="font-medium text-[var(--color-cream)]">Show check-in streak publicly</div>
                  <div className="mt-0.5 text-[11px] text-[var(--color-sage-muted)]">
                    Your Anti-LARP Meter stays visible on your card; this only toggles your day streak badge.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={showStreak}
                  onChange={(e) => setShowStreak(e.target.checked)}
                  className="h-4 w-4 accent-[var(--color-verified)]"
                />
              </label>

              <div className="horsey-inset p-3.5 text-xs">
                <div className="font-medium text-[var(--color-cream)]">
                  Blocked accounts ({blockedRelationships.length})
                </div>
                {blockedRelationships.length === 0 ? (
                  <p className="mt-1.5 text-[11px] text-[var(--color-sage-dim)]">
                    No blocked accounts.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {blockedRelationships.map((rel) => {
                      const otherUid = rel.participants.find((u) => u !== profile.uid) || '';
                      const peer = memberMap.get(otherUid);
                      return (
                        <li
                          key={rel.pairId}
                          className="flex items-center justify-between rounded-xl border border-white/8 bg-black/30 px-2.5 py-2"
                        >
                          <span className="truncate text-xs text-[var(--color-cream)]">
                            {peer?.displayName || otherUid.slice(0, 10)}
                            {peer?.handle ? ` (@${peer.handle})` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUnblock(rel.pairId, otherUid)}
                            className="rounded-full border border-white/15 px-2.5 py-0.5 text-[11px] text-[var(--color-sage-muted)] hover:text-[var(--color-cream)]"
                          >
                            Unblock
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveSettingsClick(showStreak)}
                  className="horsey-ease rounded-full bg-[var(--color-verified)] px-5 py-2 text-xs font-semibold text-[#0F1513] transition hover:brightness-105 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save privacy'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
