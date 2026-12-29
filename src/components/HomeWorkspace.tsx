import { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  MessageSquare,
  Search,
  Send,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  ChatDensity,
  CommunityServer,
  DmMessage,
  DmThread,
  MemberProfile,
  PresenceStatus,
  ProofRecord,
  RelationshipRecord,
} from '../types';
import { AsciiEmojiSprite } from './AsciiEmojiSprite';
import { MemberAvatar, PRESENCE_META } from './MemberAvatar';
import { AntiLarpMeterList } from './AntiLarpMeterList';
import { MemberProfileCard } from './MemberProfileCard';
import { UserDock } from './UserDock';

type FriendsTab = 'overview' | 'online' | 'all' | 'pending' | 'blocked' | 'add';

const VERIFIED_TIERS = new Set(['newcomer', 'verified', 'core']);

function formatDmTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(
    new Date(ts)
  );
}

interface HomeWorkspaceProps {
  signedIn: boolean;
  currentUserId: string | null;
  profile: MemberProfile | null;
  servers: CommunityServer[];
  members: MemberProfile[];
  sampleMembers: MemberProfile[];
  memberMap: Map<string, MemberProfile>;
  relationships: RelationshipRecord[];
  dmThreads: DmThread[];
  activeDmThreadId: string | null;
  dmMessages: DmMessage[];
  myProofs: ProofRecord[];
  density: ChatDensity;
  mobilePanel: 'chat' | 'servers' | 'proof';
  onSelectDmThread: (threadId: string | null) => void;
  onStartDm: (targetUid: string) => Promise<void>;
  onSendDmMessage: (threadId: string, text: string) => Promise<void>;
  onDeleteDmMessage: (threadId: string, messageId: string) => Promise<void>;
  onSendFriendRequestByHandle: (handle: string) => Promise<void>;
  onSendFriendRequestByUid: (uid: string) => Promise<void>;
  onRelationshipAction: (
    pairId: string,
    targetUid: string,
    action: 'accept' | 'decline' | 'remove' | 'block' | 'unblock'
  ) => Promise<void>;
  onOpenServer: (serverId: string) => void;
  onInspectMember: (member: MemberProfile) => void;
  onOpenSettings: () => void;
  onCyclePresence: (next: PresenceStatus) => void;
  onSignIn: () => void;
}

export function HomeWorkspace({
  signedIn,
  currentUserId,
  profile,
  servers,
  members,
  sampleMembers,
  memberMap,
  relationships,
  dmThreads,
  activeDmThreadId,
  dmMessages,
  myProofs,
  density,
  mobilePanel,
  onSelectDmThread,
  onStartDm,
  onSendDmMessage,
  onDeleteDmMessage,
  onSendFriendRequestByHandle,
  onSendFriendRequestByUid,
  onRelationshipAction,
  onOpenServer,
  onInspectMember,
  onOpenSettings,
  onCyclePresence,
  onSignIn,
}: HomeWorkspaceProps) {
  const [friendsTab, setFriendsTab] = useState<FriendsTab>('overview');
  const [dmFilter, setDmFilter] = useState('');
  const [addHandle, setAddHandle] = useState('');
  const [addFeedback, setAddFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [dmComposer, setDmComposer] = useState('');
  const [dmError, setDmError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const acceptedRels = useMemo(
    () => relationships.filter((r) => r.status === 'accepted'),
    [relationships]
  );
  const pendingRels = useMemo(
    () => relationships.filter((r) => r.status === 'pending'),
    [relationships]
  );
  const blockedRels = useMemo(
    () => relationships.filter((r) => r.status === 'blocked' && r.blockedBy === currentUserId),
    [relationships, currentUserId]
  );

  const relByOtherUid = useMemo(() => {
    const map = new Map<string, RelationshipRecord>();
    for (const r of relationships) {
      const other = r.participants.find((u) => u !== currentUserId);
      if (other) map.set(other, r);
    }
    return map;
  }, [relationships, currentUserId]);

  const activeThread = useMemo(
    () => dmThreads.find((t) => t.threadId === activeDmThreadId) || null,
    [dmThreads, activeDmThreadId]
  );

  const activePeer = useMemo(() => {
    if (!activeThread || !currentUserId) return null;
    const otherUid = activeThread.participants.find((u) => u !== currentUserId) || '';
    return memberMap.get(otherUid) || null;
  }, [activeThread, currentUserId, memberMap]);

  const filteredThreads = useMemo(() => {
    const q = dmFilter.trim().toLowerCase();
    return dmThreads.filter((t) => {
      if (!q) return true;
      const otherUid = t.participants.find((u) => u !== currentUserId) || '';
      const peer = memberMap.get(otherUid);
      return (
        (peer?.displayName || '').toLowerCase().includes(q) ||
        (peer?.handle || '').toLowerCase().includes(q) ||
        t.lastMessageText.toLowerCase().includes(q)
      );
    });
  }, [dmThreads, dmFilter, currentUserId, memberMap]);

  const onlineFriends = useMemo(
    () =>
      acceptedRels.filter((r) => {
        const other = r.participants.find((u) => u !== currentUserId) || '';
        const peer = memberMap.get(other);
        const p = peer?.presence || 'online';
        return p === 'online' || p === 'idle' || p === 'dnd';
      }),
    [acceptedRels, currentUserId, memberMap]
  );

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addHandle.trim()) return;
    setBusy(true);
    setAddFeedback(null);
    try {
      await onSendFriendRequestByHandle(addHandle.trim());
      setAddFeedback({ kind: 'ok', text: `Friend request sent to @${addHandle.replace(/^@+/, '')}.` });
      setAddHandle('');
    } catch (err) {
      setAddFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not send request.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSendDm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !dmComposer.trim()) return;
    setBusy(true);
    setDmError(null);
    try {
      await onSendDmMessage(activeThread.threadId, dmComposer.trim());
      setDmComposer('');
    } catch (err) {
      setDmError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setBusy(false);
    }
  };

  const discoverList = members.filter((m) => m.uid !== currentUserId).slice(0, 6);
  const displayDiscover = discoverList.length > 0 ? discoverList : sampleMembers;

  return (
    <>
      {/* 2) Home & Direct Messages Sidebar + Discord-style Bottom User Dock */}
      <aside
        aria-label="Home and direct messages"
        className={`horsey-glass flex-col justify-between overflow-hidden p-3.5 ${
          mobilePanel === 'servers' ? 'flex' : 'hidden lg:flex'
        }`}
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <button
            type="button"
            onClick={() => onSelectDmThread(null)}
            className={`horsey-ease flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-medium transition ${
              !activeDmThreadId
                ? 'border-[var(--color-verified)]/45 bg-white/[0.09] text-[var(--color-cream)]'
                : 'border-transparent text-[var(--color-sage-muted)] hover:bg-white/[0.05] hover:text-[var(--color-cream)]'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Users className="h-3.5 w-3.5 text-[var(--color-verified)]" />
              <span>Friends &amp; Home</span>
            </span>
            {pendingRels.filter((r) => r.targetId === currentUserId).length > 0 && (
              <span className="rounded-full bg-[var(--color-flagged)] px-1.5 py-0.5 font-pixel text-[10px] text-[#0F1513]">
                {pendingRels.filter((r) => r.targetId === currentUserId).length}
              </span>
            )}
          </button>

          <div className="mt-3 flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/30 px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-[var(--color-sage-dim)]" />
            <input
              type="search"
              value={dmFilter}
              onChange={(e) => setDmFilter(e.target.value)}
              placeholder="Find a conversation..."
              className="w-full bg-transparent text-xs text-[var(--color-cream)] placeholder:text-[var(--color-sage-dim)] focus:outline-none"
            />
          </div>

          <div className="mt-3 mb-1.5 flex items-center justify-between px-1.5 text-[11px] text-[var(--color-sage-dim)]">
            <span>Direct Messages</span>
            <span className="font-pixel text-[10px]">{filteredThreads.length}</span>
          </div>

          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
            {!signedIn ? (
              <div className="horsey-inset p-3 text-xs text-[var(--color-sage-muted)]">
                <p className="leading-relaxed">
                  Sign in with Google to open private 1-on-1 DMs, add friends by @handle, and sync your profile.
                </p>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="mt-2.5 w-full rounded-full bg-[var(--color-verified)] px-3 py-1.5 text-xs font-semibold text-[#0F1513]"
                >
                  Sign in with Google
                </button>
              </div>
            ) : filteredThreads.length === 0 ? (
              <p className="px-2 py-3 text-[11px] leading-relaxed text-[var(--color-sage-dim)]">
                No direct messages yet. Add a friend or click any member in a board to start a private chat.
              </p>
            ) : (
              filteredThreads.map((t) => {
                const otherUid = t.participants.find((u) => u !== currentUserId) || '';
                const peer = memberMap.get(otherUid);
                const active = t.threadId === activeDmThreadId;
                const unread = Boolean(currentUserId && t.unreadBy?.includes(currentUserId));
                return (
                  <button
                    key={t.threadId}
                    type="button"
                    onClick={() => onSelectDmThread(t.threadId)}
                    className={`horsey-ease flex w-full items-center gap-2.5 rounded-xl border px-2 py-2 text-left transition ${
                      active
                        ? 'border-[var(--color-verified)]/45 bg-white/[0.09]'
                        : 'border-transparent hover:bg-white/[0.05]'
                    }`}
                  >
                    <MemberAvatar
                      avatarMode={peer?.avatarMode}
                      avatarKey={peer?.avatarKey}
                      photoURL={peer?.photoURL}
                      presence={peer?.presence || 'online'}
                      showPresence
                      size={32}
                      label={peer?.displayName || 'Member'}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`truncate text-xs ${
                            unread || active
                              ? 'font-semibold text-[var(--color-cream)]'
                              : 'font-medium text-[var(--color-sage-muted)]'
                          }`}
                        >
                          {peer?.displayName || otherUid.slice(0, 10)}
                        </span>
                        {unread && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--color-verified)]" />
                        )}
                      </div>
                      <p className="truncate text-[11px] text-[var(--color-sage-dim)]">
                        {t.lastMessageText || 'Say hi...'}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <UserDock
          profile={profile}
          signedIn={signedIn}
          onOpenSettings={onOpenSettings}
          onCyclePresence={onCyclePresence}
          onSignIn={onSignIn}
        />
      </aside>

      {/* 3) Center: Private Home Dashboard (Overview + Friends) OR Active 1-on-1 DM Thread */}
      <section
        aria-label={activeThread ? 'Direct message chat' : 'Home dashboard'}
        className={`horsey-glass flex min-h-[58vh] flex-col overflow-hidden lg:min-h-0 ${
          mobilePanel === 'chat' ? 'flex' : 'hidden lg:flex'
        }`}
      >
        {activeThread && activePeer ? (
          <>
            {/* Active DM Header */}
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <MemberAvatar
                  avatarMode={activePeer.avatarMode}
                  avatarKey={activePeer.avatarKey}
                  photoURL={activePeer.photoURL}
                  presence={activePeer.presence || 'online'}
                  showPresence
                  size={34}
                  label={activePeer.displayName}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-[var(--color-cream)]">
                      {activePeer.displayName}
                    </span>
                    {activePeer.handle && (
                      <span className="font-pixel text-[11px] text-[var(--color-sage-dim)]">
                        @{activePeer.handle}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-[11px] text-[var(--color-sage-muted)]">
                    {activePeer.customStatus || PRESENCE_META[activePeer.presence || 'online'].label}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectDmThread(null)}
                className="rounded-full border border-white/10 px-2.5 py-1 text-[11px] text-[var(--color-sage-muted)] hover:text-[var(--color-cream)] lg:hidden"
              >
                Back
              </button>
            </div>

            {/* DM Message Stream */}
            <div
              className={`flex-1 overflow-y-auto px-4 py-4 ${
                density === 'compact' ? 'space-y-1.5' : 'space-y-3'
              }`}
            >
              {dmMessages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                  <MemberAvatar
                    avatarMode={activePeer.avatarMode}
                    avatarKey={activePeer.avatarKey}
                    photoURL={activePeer.photoURL}
                    size={54}
                    label={activePeer.displayName}
                  />
                  <p className="mt-3 text-sm font-semibold text-[var(--color-cream)]">
                    {activePeer.displayName}
                  </p>
                  <p className="mt-1 max-w-xs text-xs text-[var(--color-sage-muted)]">
                    This is the start of your private conversation with @{activePeer.handle || activePeer.displayName}.
                  </p>
                </div>
              ) : (
                dmMessages.map((msg) => {
                  const isMine = msg.senderId === currentUserId;
                  const sender = isMine ? profile : activePeer;
                  return (
                    <article
                      key={msg.id}
                      className={`group animate-msg-in flex items-start gap-2.5 rounded-2xl px-2 transition hover:bg-white/[0.03] ${
                        density === 'compact' ? 'py-1' : 'py-1.5'
                      }`}
                    >
                      <MemberAvatar
                        avatarMode={sender?.avatarMode}
                        avatarKey={sender?.avatarKey}
                        photoURL={sender?.photoURL}
                        size={density === 'compact' ? 28 : 34}
                        label={sender?.displayName || 'Member'}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[13px] font-semibold text-[var(--color-cream)]">
                              {sender?.displayName || 'Member'}
                            </span>
                            <span className="font-pixel text-[10px] text-[var(--color-sage-dim)]">
                              {formatDmTime(msg.createdAt)}
                            </span>
                          </div>
                          {isMine && (
                            <button
                              type="button"
                              onClick={() => onDeleteDmMessage(activeThread.threadId, msg.id)}
                              aria-label="Delete message"
                              title="Delete your message"
                              className="opacity-0 transition group-hover:opacity-100 hover:text-[var(--color-flagged)] text-[var(--color-sage-dim)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--color-cream)]/90">
                          {msg.text}
                        </p>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {/* DM Composer */}
            <div className="border-t border-white/10 p-3">
              {dmError && (
                <div
                  role="alert"
                  className="mb-2 rounded-xl border border-[var(--color-flagged)]/35 bg-[var(--color-flagged)]/10 px-3 py-1.5 text-xs text-[var(--color-flagged)]"
                >
                  {dmError}
                </div>
              )}
              <form
                onSubmit={handleSendDm}
                className="flex items-center gap-2 rounded-2xl border border-white/10 bg-black/30 px-3 py-2"
              >
                <input
                  type="text"
                  value={dmComposer}
                  onChange={(e) => setDmComposer(e.target.value)}
                  maxLength={1000}
                  placeholder={`Message @${activePeer.handle || activePeer.displayName}...`}
                  className="min-w-0 flex-1 bg-transparent text-sm text-[var(--color-cream)] placeholder:text-[var(--color-sage-dim)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !dmComposer.trim()}
                  aria-label="Send direct message"
                  className="horsey-ease flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--color-verified)] text-[#0F1513] transition hover:brightness-105 disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </>
        ) : (
          <>
            {/* Discord-style Friends & Home Tab Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'overview', label: 'Overview' },
                    { id: 'online', label: `Online (${onlineFriends.length})` },
                    { id: 'all', label: `All (${acceptedRels.length})` },
                    { id: 'pending', label: `Pending (${pendingRels.length})` },
                    { id: 'blocked', label: `Blocked (${blockedRels.length})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFriendsTab(t.id)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      friendsTab === t.id
                        ? 'bg-[var(--color-verified)]/20 text-[var(--color-verified)] ring-1 ring-[var(--color-verified)]/35'
                        : 'text-[var(--color-sage-muted)] hover:bg-white/[0.05] hover:text-[var(--color-cream)]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setFriendsTab('add')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                  friendsTab === 'add'
                    ? 'bg-[var(--color-verified)] text-[#0F1513]'
                    : 'bg-[var(--color-verified)]/18 text-[var(--color-verified)] ring-1 ring-[var(--color-verified)]/35 hover:bg-[var(--color-verified)]/28'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Add Friend</span>
              </button>
            </div>

            {/* Center Home Content */}
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {friendsTab === 'overview' && (
                <>
                  {/* Category Verification Matrix */}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-[var(--color-cream)]">
                        Your category access
                      </h2>
                      <span className="font-pixel text-[10px] text-[var(--color-sage-dim)]">
                        1 check unlocks every board inside
                      </span>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {servers.map((srv) => {
                        const tier = profile?.verifiedMajors?.[srv.id] || 'lobby';
                        const unlocked = VERIFIED_TIERS.has(tier);
                        return (
                          <button
                            key={srv.id}
                            type="button"
                            onClick={() => onOpenServer(srv.id)}
                            className="horsey-inset horsey-ease flex items-center gap-2.5 p-2.5 text-left transition hover:border-[var(--color-verified)]/40 hover:bg-white/[0.05]"
                          >
                            <AsciiEmojiSprite
                              iconKey={srv.iconKey}
                              emoji={srv.emoji}
                              size={36}
                              label={srv.name}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-semibold text-[var(--color-cream)]">
                                {srv.name}
                              </div>
                              <div className="mt-0.5 font-pixel text-[10px] text-[var(--color-sage-muted)]">
                                {unlocked ? `${tier} · unlocked` : 'verify once'}
                              </div>
                            </div>
                            {unlocked ? (
                              <Check className="h-3.5 w-3.5 shrink-0 text-[var(--color-verified)]" />
                            ) : (
                              <Camera className="h-3.5 w-3.5 shrink-0 text-[var(--color-sage-dim)]" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* People & Anti-LARP Meters Spotlight */}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-[var(--color-cream)]">
                        Community Anti-LARP Meters
                      </h2>
                      <span className="font-pixel text-[10px] text-[var(--color-sage-dim)]">
                        click any member to inspect or DM
                      </span>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {displayDiscover.map((m) => {
                        const topNiches = Object.entries(m.nicheMeters || {})
                          .sort((a, b) => b[1].score - a[1].score)
                          .slice(0, 3);
                        return (
                          <button
                            key={m.uid}
                            type="button"
                            onClick={() => onInspectMember(m)}
                            className="horsey-inset horsey-ease flex flex-col gap-2 p-3 text-left transition hover:border-[var(--color-verified)]/45 hover:bg-white/[0.04]"
                          >
                            <div className="flex items-center gap-2.5">
                              <MemberAvatar
                                avatarMode={m.avatarMode}
                                avatarKey={m.avatarKey}
                                photoURL={m.photoURL}
                                presence={m.presence || 'online'}
                                showPresence
                                size={36}
                                label={m.displayName}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-xs font-semibold text-[var(--color-cream)]">
                                  {m.displayName}
                                </div>
                                <div className="truncate font-pixel text-[10px] text-[var(--color-sage-muted)]">
                                  @{m.handle || m.displayName}
                                </div>
                              </div>
                            </div>
                            {topNiches.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {topNiches.map(([tag, meter]) => (
                                  <span
                                    key={tag}
                                    className={`rounded-full px-2 py-0.5 font-pixel text-[10px] ${
                                      meter.level === 'core'
                                        ? 'bg-[#EAB668]/18 text-[#EAB668]'
                                        : meter.level === 'high'
                                          ? 'bg-[#6AD9C5]/18 text-[#6AD9C5]'
                                          : 'bg-[#B8A8F8]/18 text-[#B8A8F8]'
                                    }`}
                                  >
                                    #{tag} {meter.score}%
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-[11px] text-[var(--color-sage-dim)]">
                                No niche checks yet
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Personal Proof Vault Summary */}
                  {signedIn && (
                    <div className="horsey-inset p-3.5">
                      <div className="flex items-center justify-between text-xs font-medium text-[var(--color-cream)]">
                        <span className="inline-flex items-center gap-1.5">
                          <Shield className="h-3.5 w-3.5 text-[var(--color-verified)]" />
                          Your private proof vault ({myProofs.length})
                        </span>
                        <span className="font-pixel text-[10px] text-[var(--color-sage-dim)]">
                          7-day auto-purge
                        </span>
                      </div>
                      {myProofs.length === 0 ? (
                        <p className="mt-1.5 text-xs text-[var(--color-sage-muted)]">
                          No check-ins yet. Pick a category above and run a 1-second live check to raise your Anti-LARP Meter.
                        </p>
                      ) : (
                        <ul className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
                          {myProofs.slice(0, 4).map((p) => (
                            <li
                              key={p.id}
                              className="flex items-center justify-between rounded-xl border border-white/8 bg-black/30 px-2.5 py-2 text-[11px]"
                            >
                              <span className="font-pixel text-[var(--color-cream)]">
                                #{p.nicheTag || p.serverId}
                              </span>
                              <span className="font-pixel text-[10px] text-[var(--color-sage-muted)]">
                                {p.verdictTier} · {p.confidence}%
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </>
              )}

              {(friendsTab === 'online' || friendsTab === 'all') && (
                <div className="space-y-2">
                  {(friendsTab === 'online' ? onlineFriends : acceptedRels).length === 0 ? (
                    <p className="py-8 text-center text-xs text-[var(--color-sage-muted)]">
                      {friendsTab === 'online'
                        ? 'No friends online right now.'
                        : 'No friends yet — use Add Friend or click any member in a board.'}
                    </p>
                  ) : (
                    (friendsTab === 'online' ? onlineFriends : acceptedRels).map((rel) => {
                      const otherUid = rel.participants.find((u) => u !== currentUserId) || '';
                      const peer = memberMap.get(otherUid);
                      return (
                        <div
                          key={rel.pairId}
                          className="horsey-inset flex items-center justify-between gap-2 px-3 py-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => peer && onInspectMember(peer)}
                            className="flex min-w-0 items-center gap-2.5 text-left"
                          >
                            <MemberAvatar
                              avatarMode={peer?.avatarMode}
                              avatarKey={peer?.avatarKey}
                              photoURL={peer?.photoURL}
                              presence={peer?.presence || 'online'}
                              showPresence
                              size={36}
                            />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-[var(--color-cream)]">
                                {peer?.displayName || otherUid.slice(0, 10)}
                              </div>
                              <div className="truncate font-pixel text-[10px] text-[var(--color-sage-muted)]">
                                @{peer?.handle || 'member'} ·{' '}
                                {peer?.customStatus || PRESENCE_META[peer?.presence || 'online'].label}
                              </div>
                            </div>
                          </button>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onStartDm(otherUid)}
                              className="inline-flex items-center gap-1 rounded-full bg-[var(--color-verified)]/18 px-3 py-1 text-xs font-medium text-[var(--color-verified)] hover:bg-[var(--color-verified)]/28"
                            >
                              <MessageSquare className="h-3 w-3" />
                              <span>Message</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onRelationshipAction(rel.pairId, otherUid, 'remove')}
                              title="Remove friend"
                              className="rounded-full border border-white/10 p-1.5 text-[var(--color-sage-dim)] hover:text-[var(--color-flagged)]"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {friendsTab === 'pending' && (
                <div className="space-y-2">
                  {pendingRels.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[var(--color-sage-muted)]">
                      No pending friend requests.
                    </p>
                  ) : (
                    pendingRels.map((rel) => {
                      const incoming = rel.targetId === currentUserId;
                      const otherUid = rel.participants.find((u) => u !== currentUserId) || '';
                      const peer = memberMap.get(otherUid);
                      return (
                        <div
                          key={rel.pairId}
                          className="horsey-inset flex items-center justify-between gap-2 px-3 py-2.5"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <MemberAvatar
                              avatarMode={peer?.avatarMode}
                              avatarKey={peer?.avatarKey}
                              photoURL={peer?.photoURL}
                              size={34}
                            />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-[var(--color-cream)]">
                                {peer?.displayName || otherUid.slice(0, 10)}
                              </div>
                              <div className="font-pixel text-[10px] text-[var(--color-sage-muted)]">
                                {incoming ? 'Incoming request' : 'Outgoing request'}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {incoming && (
                              <button
                                type="button"
                                onClick={() => onRelationshipAction(rel.pairId, otherUid, 'accept')}
                                className="inline-flex items-center gap-1 rounded-full bg-[var(--color-verified)] px-3 py-1 text-xs font-semibold text-[#0F1513]"
                              >
                                <Check className="h-3 w-3" />
                                <span>Accept</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onRelationshipAction(rel.pairId, otherUid, 'decline')}
                              className="rounded-full border border-white/12 px-2.5 py-1 text-xs text-[var(--color-sage-muted)] hover:text-[var(--color-cream)]"
                            >
                              {incoming ? 'Decline' : 'Cancel'}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {friendsTab === 'blocked' && (
                <div className="space-y-2">
                  {blockedRels.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[var(--color-sage-muted)]">
                      No blocked accounts.
                    </p>
                  ) : (
                    blockedRels.map((rel) => {
                      const otherUid = rel.participants.find((u) => u !== currentUserId) || '';
                      const peer = memberMap.get(otherUid);
                      return (
                        <div
                          key={rel.pairId}
                          className="horsey-inset flex items-center justify-between gap-2 px-3 py-2.5"
                        >
                          <span className="text-xs text-[var(--color-cream)]">
                            {peer?.displayName || otherUid.slice(0, 10)}
                            {peer?.handle ? ` (@${peer.handle})` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => onRelationshipAction(rel.pairId, otherUid, 'unblock')}
                            className="rounded-full border border-white/15 px-3 py-1 text-xs text-[var(--color-sage-muted)] hover:text-[var(--color-cream)]"
                          >
                            Unblock
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {friendsTab === 'add' && (
                <div className="space-y-4">
                  <div className="horsey-inset p-4">
                    <h3 className="text-sm font-semibold text-[var(--color-cream)]">
                      Add friend by @handle
                    </h3>
                    <p className="mt-1 text-xs text-[var(--color-sage-muted)]">
                      Enter someone&apos;s Horsey handle (for example, <span className="font-pixel">@azzy_dev</span>) or click any member in a board.
                    </p>
                    <form onSubmit={handleAddSubmit} className="mt-3 flex gap-2">
                      <input
                        type="text"
                        value={addHandle}
                        onChange={(e) => setAddHandle(e.target.value)}
                        placeholder="@username"
                        className="min-w-0 flex-1 rounded-xl border border-white/12 bg-black/35 px-3 py-2 font-pixel text-xs text-[var(--color-cream)] placeholder:text-[var(--color-sage-dim)]"
                      />
                      <button
                        type="submit"
                        disabled={busy || !addHandle.trim()}
                        className="rounded-xl bg-[var(--color-verified)] px-4 py-2 text-xs font-semibold text-[#0F1513] disabled:opacity-45"
                      >
                        Send request
                      </button>
                    </form>
                    {addFeedback && (
                      <p
                        role="status"
                        className={`mt-2 text-xs ${
                          addFeedback.kind === 'ok'
                            ? 'text-[var(--color-verified)]'
                            : 'text-[var(--color-flagged)]'
                        }`}
                      >
                        {addFeedback.text}
                      </p>
                    )}
                  </div>

                  {discoverList.length > 0 && (
                    <div>
                      <div className="mb-2 text-xs font-medium text-[var(--color-sage-muted)]">
                        People active on Horsey
                      </div>
                      <div className="space-y-1.5">
                        {discoverList.map((m) => (
                          <div
                            key={m.uid}
                            className="horsey-inset flex items-center justify-between gap-2 px-3 py-2"
                          >
                            <button
                              type="button"
                              onClick={() => onInspectMember(m)}
                              className="flex min-w-0 items-center gap-2 text-left"
                            >
                              <MemberAvatar
                                avatarMode={m.avatarMode}
                                avatarKey={m.avatarKey}
                                photoURL={m.photoURL}
                                size={30}
                              />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-medium text-[var(--color-cream)]">
                                  {m.displayName}
                                </div>
                                {m.handle && (
                                  <div className="font-pixel text-[10px] text-[var(--color-sage-dim)]">
                                    @{m.handle}
                                  </div>
                                )}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => onSendFriendRequestByUid(m.uid)}
                              className="rounded-full border border-white/15 px-2.5 py-1 text-[11px] text-[var(--color-cream)] hover:border-[var(--color-verified)]/50"
                            >
                              Add
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {/* 4) Right Panel: Peer Profile Card (in DM) OR Your Own Card Preview (in Home) */}
      <aside
        aria-label="Profile and Anti-LARP meter"
        className={`horsey-glass flex-col gap-3 overflow-y-auto p-3.5 ${
          mobilePanel === 'proof' ? 'flex' : 'hidden lg:flex'
        }`}
      >
        {activeThread && activePeer ? (
          <MemberProfileCard
            member={activePeer}
            currentUserId={currentUserId}
            currentUserProfile={profile}
            servers={servers}
            relationship={relByOtherUid.get(activePeer.uid) || null}
            onFriendRequest={(uid) => onSendFriendRequestByUid(uid)}
            onRelationshipAction={(pairId, uid, act) => onRelationshipAction(pairId, uid, act)}
          />
        ) : profile ? (
          <MemberProfileCard
            member={profile}
            currentUserId={currentUserId}
            currentUserProfile={profile}
            servers={servers}
            onOpenSettings={onOpenSettings}
          />
        ) : (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#121816]/90 p-4">
              <div className="flex items-center gap-2.5">
                <AsciiEmojiSprite iconKey="horse" size={40} label="Horsey" />
                <div>
                  <div className="text-sm font-semibold text-[var(--color-cream)]">Your Horsey Card</div>
                  <div className="font-pixel text-[10px] text-[var(--color-sage-muted)]">
                    private DMs + custom profile
                  </div>
                </div>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-[var(--color-sage-muted)]">
                Sign in to claim your unique @handle, customize your 8-bit avatar and banner, and grow your per-niche Anti-LARP Meter.
              </p>
              <button
                type="button"
                onClick={onSignIn}
                className="mt-3 w-full rounded-full bg-[var(--color-verified)] px-3 py-2 text-xs font-semibold text-[#0F1513]"
              >
                Sign in with Google
              </button>
            </div>

            <div className="horsey-inset p-3">
              <div className="mb-2 text-[11px] font-medium text-[var(--color-sage-muted)]">
                Example meter: @eval_hound
              </div>
              <AntiLarpMeterList
                meters={sampleMembers[0]?.nicheMeters}
                pinnedNiches={sampleMembers[0]?.pinnedNiches}
                maxVisible={3}
                compact
              />
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
