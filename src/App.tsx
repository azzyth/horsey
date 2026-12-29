import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  Camera,
  Check,
  Download,
  ExternalLink,
  Hash,
  LogIn,
  LogOut,
  MessageSquare,
  Plus,
  Search,
  Send,
  Shield,
  Users,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  isEmbeddedPreview,
  normalizeLocalhostIfNeeded,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import type {
  ChatMessage,
  CommunityServer,
  MemberProfile,
  ProofChallenge,
  ProofRecord,
  TrustTier,
} from './types';
import { MeadowAsciiBackdrop } from './components/MeadowAsciiBackdrop';
import { HorseyLogo } from './components/HorseyLogo';
import { AsciiEmojiSprite } from './components/AsciiEmojiSprite';
import { ProofModal } from './components/ProofModal';
import { NichePreviewModal } from './components/NichePreviewModal';

const TIER_BADGE: Record<TrustTier, { label: string; className: string }> = {
  core: { label: 'Core', className: 'bg-[#EAB668]/20 text-[#EAB668] ring-1 ring-[#EAB668]/35' },
  verified: { label: 'Verified', className: 'bg-[#6AD9C5]/18 text-[#6AD9C5] ring-1 ring-[#6AD9C5]/35' },
  newcomer: { label: 'Newcomer', className: 'bg-[#B8A8F8]/18 text-[#B8A8F8] ring-1 ring-[#B8A8F8]/35' },
  provisional: { label: 'Provisional', className: 'bg-[#7CB4E8]/18 text-[#7CB4E8] ring-1 ring-[#7CB4E8]/35' },
  flagged: { label: 'Review', className: 'bg-[#F28B7D]/18 text-[#F28B7D] ring-1 ring-[#F28B7D]/35' },
  lobby: { label: 'Guest', className: 'bg-white/10 text-[#9AA6A0]' },
};

function formatMsgTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

export default function App() {
  const [servers, setServers] = useState<CommunityServer[]>([]);
  const [activeServerId, setActiveServerId] = useState('interests');
  const [activeChannelId, setActiveChannelId] = useState('g');
  const [activeTag, setActiveTag] = useState<string>('all');
  const [postTag, setPostTag] = useState<string>('');
  const [publicMessages, setPublicMessages] = useState<ChatMessage[]>([]);
  const [liveMessages, setLiveMessages] = useState<ChatMessage[]>([]);
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [myProofs, setMyProofs] = useState<ProofRecord[]>([]);
  const [profile, setProfile] = useState<MemberProfile | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [showBrowserLink, setShowBrowserLink] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [searchText, setSearchText] = useState('');
  const [composer, setComposer] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  const [showProofModal, setShowProofModal] = useState(false);
  const [showNichePreview, setShowNichePreview] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<'chat' | 'servers' | 'proof'>('chat');
  const [installEvent, setInstallEvent] = useState<{ prompt: () => Promise<void> } | null>(null);

  useEffect(() => {
    normalizeLocalhostIfNeeded();
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as unknown as { prompt: () => Promise<void> });
    };
    const onInstalled = () => setInstallEvent(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/bootstrap')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        if (!active) return;
        setServers(data.servers || []);
        setPublicMessages(data.lobbyMessages || []);
      })
      .catch(() => {
        if (active) setSendError('Could not load boards right now. Try refreshing the page.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let unsubMe: (() => void) | null = null;
    let unsubMsgs: (() => void) | null = null;
    let unsubMembers: (() => void) | null = null;
    let unsubProofs: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (currentUser) => {
      unsubMe?.();
      unsubMsgs?.();
      unsubMembers?.();
      unsubProofs?.();
      unsubMe = null;
      unsubMsgs = null;
      unsubMembers = null;
      unsubProofs = null;
      setUser(currentUser);

      if (!currentUser) {
        setProfile(null);
        setLiveMessages([]);
        setMembers([]);
        setMyProofs([]);
        return;
      }

      const userRef = doc(db, 'users', currentUser.uid);
      try {
        const snap = await getDoc(userRef);
        const now = new Date().toISOString();
        if (!snap.exists()) {
          const initial: MemberProfile = {
            uid: currentUser.uid,
            displayName: (currentUser.displayName || `rider-${currentUser.uid.slice(0, 6)}`).slice(0, 64),
            photoURL: (currentUser.photoURL || '').slice(0, 500),
            trustTier: 'lobby',
            verifiedMajors: {},
            streakDays: 0,
            streakPct: 0,
            joinedAt: now,
            updatedAt: now,
          };
          await setDoc(userRef, initial);
          setProfile(initial);
        } else {
          setProfile(snap.data() as MemberProfile);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${currentUser.uid}`);
      }

      unsubMe = onSnapshot(
        userRef,
        (snap) => {
          if (snap.exists()) setProfile(snap.data() as MemberProfile);
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${currentUser.uid}`)
      );

      unsubMembers = onSnapshot(
        query(collection(db, 'users'), limit(25)),
        (snap) => {
          setMembers(snap.docs.map((d) => d.data() as MemberProfile));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'users')
      );

      unsubProofs = onSnapshot(
        query(collection(db, 'proofs'), where('ownerId', '==', currentUser.uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ProofRecord, 'id'>) }))
            .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
          setMyProofs(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'proofs')
      );

      unsubMsgs = onSnapshot(
        query(collection(db, 'messages'), where('serverId', '==', activeServerId)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
            .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
          setLiveMessages(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'messages')
      );
    });

    return () => {
      unsubAuth();
      unsubMe?.();
      unsubMsgs?.();
      unsubMembers?.();
      unsubProofs?.();
    };
  }, [activeServerId]);

  const activeServer = useMemo(
    () => servers.find((s) => s.id === activeServerId) || servers[0] || null,
    [servers, activeServerId]
  );

  const activeChannel = useMemo(
    () =>
      activeServer?.channels.find((c) => c.id === activeChannelId) ||
      activeServer?.channels[0] ||
      null,
    [activeServer, activeChannelId]
  );

  const channelTags = activeChannel?.tags || [];

  const visibleMessages = useMemo(() => {
    const source = user ? liveMessages : publicMessages;
    const q = searchText.trim().toLowerCase();
    return source.filter((m) => {
      if (m.serverId !== activeServerId) return false;
      if (m.channelId !== (activeChannel?.id || 'lobby')) return false;
      if (activeTag !== 'all' && m.tag !== activeTag) return false;
      if (!q) return true;
      return (
        m.text.toLowerCase().includes(q) ||
        m.authorName.toLowerCase().includes(q) ||
        (m.tag || '').toLowerCase().includes(q)
      );
    });
  }, [user, liveMessages, publicMessages, activeServerId, activeChannel, activeTag, searchText]);

  const handleSignIn = useCallback(async (): Promise<User | null> => {
    setAuthNotice(null);
    if (isEmbeddedPreview()) setShowBrowserLink(true);
    try {
      const signed = await signInWithGoogle();
      setShowBrowserLink(false);
      return signed;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setShowBrowserLink(true);
        setAuthNotice('Sign-in popup was blocked in this frame. Open Horsey in a regular browser tab to sign in.');
      } else {
        setAuthNotice(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
      }
      return null;
    }
  }, []);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = composer.trim();
    if (!clean || !activeServer || !activeChannel) return;
    setSendError(null);

    let current = auth.currentUser;
    if (!current) {
      current = await handleSignIn();
      if (!current) return;
    }

    setIsSending(true);
    try {
      const token = await current.getIdToken();
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          serverId: activeServer.id,
          channelId: activeChannel.id,
          tag: postTag || (activeTag !== 'all' ? activeTag : ''),
          text: clean,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setComposer('');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Could not post right now.');
    } finally {
      setIsSending(false);
    }
  };

  const handleOpenProof = async () => {
    let current = auth.currentUser;
    if (!current) {
      current = await handleSignIn();
      if (!current) return;
    }
    setShowProofModal(true);
  };

  const handleRequestChallenge = useCallback(
    async (serverId: string, mode: 'camera' | 'digital_api'): Promise<ProofChallenge> => {
      const current = auth.currentUser;
      if (!current) throw new Error('Sign in with Google to verify.');
      const token = await current.getIdToken();
      const res = await fetch('/api/challenge', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ serverId, mode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      return data.challenge as ProofChallenge;
    },
    []
  );

  const handleSubmitProof = async (payload: {
    serverId: string;
    mode: 'camera' | 'screenshot' | 'digital_api' | 'android_usage';
    challengeId?: string;
    isGalleryUpload?: boolean;
    mimeType?: string;
    byteSize?: number;
    luminanceGrid?: number[];
    livenessDelta?: number;
    panShiftX?: number;
    gyroDeltaGamma?: number;
    hasGyro?: boolean;
    provider?: string;
    handle?: string;
    isNewcomerSelfReport?: boolean;
  }) => {
    const current = auth.currentUser;
    if (!current) throw new Error('Sign in with Google to verify.');
    const token = await current.getIdToken();
    const res = await fetch('/api/verify-proof', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    if (data.profile) setProfile(data.profile);
    return {
      proof: data.proof as ProofRecord,
      profile: data.profile as MemberProfile,
      digitalSummary: data.digitalSummary || null,
    };
  };

  const handleSubmitAppeal = async (proofId: string, serverId: string, note: string) => {
    const current = auth.currentUser;
    if (!current) throw new Error('Sign in first.');
    const token = await current.getIdToken();
    const res = await fetch('/api/appeals', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ proofId, serverId, note }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  };

  const streakPct = profile?.streakPct ?? 0;
  const streakDays = profile?.streakDays ?? 0;
  const ringRadius = 42;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - Math.max(0, Math.min(100, streakPct)) / 100);
  const activeMajorTier: TrustTier =
    (profile?.verifiedMajors && profile.verifiedMajors[activeServerId]) || 'lobby';
  const isVerifiedInActiveMajor = ['newcomer', 'verified', 'core'].includes(activeMajorTier);
  const myBadge = TIER_BADGE[activeMajorTier] || TIER_BADGE.lobby;
  const standaloneUrl = typeof window !== 'undefined' ? window.location.href : '';

  const rosterFallback: { name: string; avatar: string; tier: TrustTier }[] = [
    { name: 'moss_spirit', avatar: '🌿', tier: 'core' },
    { name: 'eval_hound', avatar: '🧪', tier: 'core' },
    { name: 'packet_fox', avatar: '🦊', tier: 'verified' },
    { name: 'fable_fox', avatar: '🌙', tier: 'newcomer' },
  ];

  return (
    <div className="relative min-h-screen pb-20 text-[var(--color-cream)] lg:pb-4">
      <MeadowAsciiBackdrop />

      {/* Top Glass Header */}
      <header className="relative z-20 mx-auto max-w-[1480px] px-3 pt-3 sm:px-5 sm:pt-4">
        <div className="horsey-glass flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <HorseyLogo />

          <div className="hidden max-w-sm flex-1 items-center gap-2 rounded-full border border-white/10 bg-black/25 px-3.5 py-1.5 md:flex">
            <Search className="h-3.5 w-3.5 text-[var(--color-sage-dim)]" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter posts, people, or #tags..."
              className="w-full bg-transparent text-xs text-[var(--color-cream)] placeholder:text-[var(--color-sage-dim)] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2.5">
            {installEvent && (
              <button
                type="button"
                onClick={async () => {
                  await installEvent.prompt();
                  setInstallEvent(null);
                }}
                className="horsey-ease inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-[var(--color-cream)] transition hover:border-[var(--color-verified)]/50 hover:text-[var(--color-verified)]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Install app</span>
              </button>
            )}

            {activeServer && (
              <span className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-[var(--color-sage-muted)] xl:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-verified)]" />
                {activeServer.memberCount} here
              </span>
            )}

            {user ? (
              <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1">
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${myBadge.className}`}>
                  {myBadge.label}
                </span>
                <span className="max-w-[110px] truncate text-xs text-[var(--color-cream)]">
                  {profile?.displayName || user.displayName}
                </span>
                <button
                  type="button"
                  onClick={signOutUser}
                  aria-label="Sign out"
                  title="Sign out"
                  className="text-[var(--color-sage-muted)] transition hover:text-[var(--color-flagged)]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="horsey-ease inline-flex items-center gap-1.5 rounded-full bg-[var(--color-verified)] px-3.5 py-1.5 text-xs font-semibold text-[#0F1513] transition hover:brightness-105 active:scale-[0.97]"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign in with Google</span>
              </button>
            )}
          </div>
        </div>

        {(authNotice || showBrowserLink) && (
          <div
            role="alert"
            className="horsey-glass mt-2 flex flex-wrap items-center justify-between gap-2 border-[var(--color-core)]/40 px-4 py-2 text-xs text-[var(--color-cream)]"
          >
            <span>{authNotice || 'Open Horsey in a regular browser tab to sign in with Google.'}</span>
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full bg-[var(--color-core)] px-3 py-1 text-[11px] font-semibold text-[#111514]"
            >
              <span>Open in Browser to Sign In</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        )}
      </header>

      {/* Main 4-Pane Floating Glass Workspace */}
      <main className="relative z-10 mx-auto max-w-[1480px] px-3 pt-3 sm:px-5 sm:pt-4">
        <div className="grid gap-3 lg:h-[calc(100vh-118px)] lg:grid-cols-[90px_252px_minmax(0,1fr)_284px]">
          {/* 1) Left Rail — 5 Major Categories (Strict-Grid Crisp ASCII Icons) */}
          <aside
            aria-label="Major categories"
            className={`horsey-glass flex-col items-center gap-2 overflow-y-auto px-2 py-3 ${
              mobilePanel === 'servers' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {servers.map((srv) => {
              const active = srv.id === activeServerId;
              const verifiedHere = Boolean(
                profile?.verifiedMajors &&
                  ['newcomer', 'verified', 'core'].includes(profile.verifiedMajors[srv.id])
              );
              return (
                <button
                  key={srv.id}
                  type="button"
                  onClick={() => {
                    setActiveServerId(srv.id);
                    const defaultBoard = srv.channels[1]?.id || srv.channels[0]?.id || 'lobby';
                    setActiveChannelId(defaultBoard);
                    setActiveTag('all');
                    setPostTag('');
                    setSendError(null);
                    setMobilePanel('chat');
                  }}
                  title={srv.name}
                  className={`horsey-ease group relative flex w-full flex-col items-center gap-1 rounded-2xl border px-1.5 py-2 transition active:scale-[0.96] ${
                    active
                      ? 'border-[var(--color-verified)]/45 bg-white/[0.09] shadow-[0_0_16px_rgba(106,217,197,0.16)]'
                      : 'border-transparent bg-transparent hover:border-white/10 hover:bg-white/[0.04]'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute top-3 -left-2 h-7 w-1 rounded-r-full bg-[var(--color-verified)]"
                    />
                  )}
                  {verifiedHere && (
                    <span
                      title={`Verified in ${srv.name}`}
                      className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[var(--color-verified)]"
                    />
                  )}
                  <AsciiEmojiSprite
                    iconKey={srv.iconKey}
                    emoji={srv.emoji}
                    accentHex={srv.accentHex}
                    size={48}
                    density="fine"
                    label={srv.name}
                  />
                  <span
                    className={`font-pixel text-[10px] ${
                      active
                        ? 'text-[var(--color-cream)]'
                        : 'text-[var(--color-sage-muted)] group-hover:text-[var(--color-cream)]'
                    }`}
                  >
                    {srv.shortName}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setShowNichePreview(true)}
              title="Preview custom board ASCII icon"
              aria-label="Preview custom board ASCII icon"
              className="mt-1 flex h-11 w-11 items-center justify-center rounded-2xl border border-dashed border-white/20 text-[var(--color-sage-muted)] transition hover:border-[var(--color-verified)]/60 hover:text-[var(--color-verified)]"
            >
              <Plus className="h-4 w-4" />
            </button>
          </aside>

          {/* 2) Boards Column (/code/ sub-divisions inside the active Major Category) */}
          <aside
            aria-label="Boards"
            className={`horsey-glass flex-col justify-between overflow-y-auto p-3.5 ${
              mobilePanel === 'servers' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <div>
              <div className="border-b border-white/10 pb-3">
                <h2 className="truncate text-sm font-semibold text-[var(--color-cream)]">
                  {activeServer?.name || 'Interests'}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[var(--color-sage-muted)]">
                  {activeServer?.description || 'Pick a category to browse boards.'}
                </p>
              </div>

              <div className="mt-3">
                <div className="mb-2 flex items-center justify-between px-2 text-[11px] text-[var(--color-sage-dim)]">
                  <span>Boards</span>
                  <span className="font-pixel text-[10px]">
                    {isVerifiedInActiveMajor ? 'unlocked' : '1 check unlocks all'}
                  </span>
                </div>
                <nav className="space-y-1">
                  {(activeServer?.channels || []).map((ch) => {
                    const active = ch.id === (activeChannel?.id || 'lobby');
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          setActiveChannelId(ch.id);
                          setActiveTag('all');
                          setPostTag('');
                          setSendError(null);
                          setMobilePanel('chat');
                        }}
                        className={`horsey-ease flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                          active
                            ? 'border-[var(--color-verified)]/45 bg-white/[0.09] font-medium text-[var(--color-cream)]'
                            : 'border-transparent text-[var(--color-sage-muted)] hover:bg-white/[0.05] hover:text-[var(--color-cream)]'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="w-11 shrink-0 font-pixel text-[11px] text-[var(--color-verified)]">
                            {ch.code}
                          </span>
                          <span className="truncate">{ch.name}</span>
                        </span>
                        {ch.verifiedOnly ? (
                          <Check
                            className={`h-3.5 w-3.5 shrink-0 ${
                              isVerifiedInActiveMajor
                                ? 'text-[var(--color-verified)]'
                                : 'text-[var(--color-sage-dim)]'
                            }`}
                          />
                        ) : (
                          <Hash className="h-3.5 w-3.5 shrink-0 text-[var(--color-sage-dim)]" />
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>
            </div>

            <div className="horsey-inset mt-4 p-3 text-xs text-[var(--color-sage-muted)]">
              <div className="flex items-center gap-1.5 font-medium text-[var(--color-cream)]">
                <Shield className="h-3.5 w-3.5 text-[var(--color-verified)]" />
                <span>Verify once per category</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed">
                Pass one check in {activeServer?.name || 'this category'} and every board and sub-tag under it opens up. Newcomers are always welcome.
              </p>
            </div>
          </aside>

          {/* 3) Center Board Stream + Sub-Niche Tag Filter */}
          <section
            aria-label="Board messages"
            className={`horsey-glass flex min-h-[58vh] flex-col overflow-hidden lg:min-h-0 ${
              mobilePanel === 'chat' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {/* Board Header & Sub-Niche Tags */}
            <div className="border-b border-white/10 px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-cream)]">
                    <span className="font-pixel text-xs text-[var(--color-verified)]">
                      {activeChannel?.code || '#lobby'}
                    </span>
                    <span className="truncate">{activeChannel?.name || 'Lobby'}</span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-[var(--color-sage-muted)]">
                    {activeChannel?.topic || 'Friendly, family-safe board.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOpenProof}
                  className="shrink-0 rounded-full bg-[var(--color-verified)]/15 px-3 py-1 text-[11px] font-medium text-[var(--color-verified)] ring-1 ring-[var(--color-verified)]/30 transition hover:bg-[var(--color-verified)]/25 lg:hidden"
                >
                  Verify
                </button>
              </div>

              {channelTags.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveTag('all')}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] transition ${
                      activeTag === 'all'
                        ? 'bg-[var(--color-verified)]/20 font-medium text-[var(--color-verified)] ring-1 ring-[var(--color-verified)]/35'
                        : 'bg-white/[0.04] text-[var(--color-sage-muted)] hover:text-[var(--color-cream)]'
                    }`}
                  >
                    All
                  </button>
                  {channelTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setActiveTag(activeTag === tag ? 'all' : tag)}
                      className={`rounded-full px-2.5 py-0.5 font-pixel text-[11px] transition ${
                        activeTag === tag
                          ? 'bg-[var(--color-verified)]/20 text-[var(--color-verified)] ring-1 ring-[var(--color-verified)]/35'
                          : 'bg-white/[0.04] text-[var(--color-sage-muted)] hover:text-[var(--color-cream)]'
                      }`}
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Messages */}
            <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-4">
              {isLoading ? (
                <div className="space-y-3">
                  {[0, 1, 2].map((n) => (
                    <div key={n} className="h-14 animate-pulse rounded-2xl bg-white/[0.04]" />
                  ))}
                </div>
              ) : visibleMessages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center py-10 text-center">
                  <AsciiEmojiSprite
                    iconKey="horse"
                    accentHex="#6AD9C5"
                    size={58}
                    label="Smiling horsey"
                  />
                  <p className="mt-3 text-sm font-medium text-[var(--color-cream)]">
                    Nothing posted in {activeChannel?.code || '#lobby'}
                    {activeTag !== 'all' ? ` #${activeTag}` : ''} yet
                  </p>
                  <p className="mt-1 max-w-xs text-xs text-[var(--color-sage-muted)]">
                    {activeChannel?.verifiedOnly && !isVerifiedInActiveMajor
                      ? `Run one quick check in ${activeServer?.name} to start a thread here.`
                      : 'Start the first thread and share what you are working on.'}
                  </p>
                </div>
              ) : (
                visibleMessages.map((msg) => {
                  const badge = TIER_BADGE[msg.authorTier] || TIER_BADGE.lobby;
                  const isUrlAvatar = msg.authorAvatar && msg.authorAvatar.startsWith('http');
                  return (
                    <article
                      key={msg.id}
                      className="animate-msg-in flex items-start gap-3 rounded-2xl px-2 py-1.5 transition hover:bg-white/[0.03]"
                    >
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-[#1a2420] text-base">
                        {isUrlAvatar ? (
                          <img src={msg.authorAvatar} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                        ) : (
                          <span aria-hidden="true">{msg.authorAvatar || '🐴'}</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13px] font-semibold text-[var(--color-cream)]">
                            {msg.authorName}
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.className}`}>
                            {badge.label}
                          </span>
                          {msg.tag && (
                            <span className="rounded-full bg-white/[0.05] px-2 py-0.5 font-pixel text-[10px] text-[var(--color-sage-muted)]">
                              #{msg.tag}
                            </span>
                          )}
                          <span className="font-pixel text-[10px] text-[var(--color-sage-dim)]">
                            {formatMsgTime(msg.createdAt)}
                          </span>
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

            {/* Composer */}
            <div className="border-t border-white/10 p-3">
              {sendError && (
                <div
                  role="alert"
                  className="mb-2 rounded-xl border border-[var(--color-flagged)]/35 bg-[var(--color-flagged)]/10 px-3 py-1.5 text-xs text-[var(--color-flagged)]"
                >
                  {sendError}
                </div>
              )}
              <form onSubmit={handleSendMessage} className="flex items-center gap-2 rounded-2xl border border-white/10 bg-black/30 px-3 py-2">
                {channelTags.length > 0 && (
                  <select
                    aria-label="Pick a topic tag"
                    value={postTag || (activeTag !== 'all' ? activeTag : '')}
                    onChange={(e) => setPostTag(e.target.value)}
                    className="rounded-lg border border-white/10 bg-[#141a18] px-2 py-1 font-pixel text-[11px] text-[var(--color-sage-muted)] focus:outline-none"
                  >
                    <option value="">#tag</option>
                    {channelTags.map((t) => (
                      <option key={t} value={t}>
                        #{t}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  value={composer}
                  onChange={(e) => setComposer(e.target.value)}
                  maxLength={1000}
                  placeholder={`Post in ${activeChannel?.code || '#lobby'}...`}
                  className="min-w-0 flex-1 bg-transparent text-sm text-[var(--color-cream)] placeholder:text-[var(--color-sage-dim)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isSending || !composer.trim()}
                  aria-label="Send message"
                  className="horsey-ease flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--color-verified)] text-[#0F1513] transition hover:brightness-105 active:scale-[0.95] disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </section>

          {/* 4) Right Verification & Members Panel */}
          <aside
            aria-label="Category verification and members"
            className={`horsey-glass flex-col gap-4 overflow-y-auto p-4 ${
              mobilePanel === 'proof' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <div className="flex flex-col items-center text-center">
              <div className="flex w-full items-center justify-between text-sm font-semibold text-[var(--color-cream)]">
                <span>{activeServer?.name || 'Interests'}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${myBadge.className}`}>
                  {myBadge.label}
                </span>
              </div>

              <div className="relative my-3 flex h-28 w-28 items-center justify-center">
                <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100">
                  <defs>
                    <linearGradient id="horseyRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#6AD9C5" />
                      <stop offset="100%" stopColor="#B8A8F8" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="50"
                    cy="50"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="6.5"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r={ringRadius}
                    fill="none"
                    stroke="url(#horseyRingGrad)"
                    strokeWidth="6.5"
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={ringOffset}
                    style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xl font-semibold text-[var(--color-cream)]">
                    {streakPct}%
                  </span>
                  <span className="font-pixel text-[10px] text-[var(--color-sage-muted)]">
                    {streakDays}d streak
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleOpenProof}
                className="horsey-ease inline-flex w-full items-center justify-center gap-2 rounded-full bg-[var(--color-verified)] px-4 py-2.5 text-xs font-semibold text-[#0F1513] shadow-[0_6px_24px_rgba(106,217,197,0.22)] transition hover:brightness-105 active:scale-[0.97]"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>
                  {isVerifiedInActiveMajor
                    ? `Check in (${activeServer?.shortName})`
                    : `Verify for ${activeServer?.shortName || 'board'}`}
                </span>
              </button>

              <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-sage-dim)]">
                One check unlocks every board in {activeServer?.name || 'this category'}. Raw frames are never posted.
              </p>
            </div>

            {myProofs.length > 0 && (
              <div className="border-t border-white/10 pt-3">
                <div className="mb-2 text-xs font-medium text-[var(--color-sage-muted)]">
                  Your recent checks ({myProofs.length})
                </div>
                <ul className="space-y-1.5">
                  {myProofs.slice(0, 3).map((p) => {
                    const badge = TIER_BADGE[p.verdictTier] || TIER_BADGE.lobby;
                    return (
                      <li key={p.id} className="horsey-inset flex items-center justify-between px-2.5 py-2 text-[11px]">
                        <span className={`rounded-full px-2 py-0.5 font-medium ${badge.className}`}>
                          {badge.label}
                        </span>
                        <span className="font-pixel text-[10px] text-[var(--color-sage-muted)]">
                          {p.serverId} · {p.confidence}%
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <div className="border-t border-white/10 pt-3">
              <div className="mb-2 flex items-center justify-between text-xs font-medium text-[var(--color-cream)]">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-[var(--color-sage-muted)]" />
                  People here
                </span>
                <span className="font-pixel text-[10px] text-[var(--color-sage-dim)]">
                  {members.length || rosterFallback.length}
                </span>
              </div>
              <ul className="space-y-2">
                {(members.length > 0
                  ? members.slice(0, 6).map((m) => ({
                      name: m.displayName,
                      avatar: m.photoURL || '🐴',
                      tier: (m.verifiedMajors && m.verifiedMajors[activeServerId]) || m.trustTier,
                    }))
                  : rosterFallback
                ).map((m, i) => {
                  const badge = TIER_BADGE[m.tier] || TIER_BADGE.lobby;
                  const isUrl = m.avatar.startsWith('http');
                  return (
                    <li key={`${m.name}-${i}`} className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-[#1a2420] text-xs">
                          {isUrl ? (
                            <img src={m.avatar} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                          ) : (
                            <span>{m.avatar}</span>
                          )}
                        </div>
                        <span className="truncate text-xs text-[var(--color-cream)]">{m.name}</span>
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.className}`}>
                        {badge.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </aside>
        </div>
      </main>

      {/* Mobile / Android Bottom Nav */}
      <nav
        aria-label="Mobile navigation"
        className="fixed right-3 bottom-3 left-3 z-30 horsey-glass px-2 py-1.5 pb-safe lg:hidden"
      >
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              { id: 'servers', label: 'Boards', icon: Users },
              { id: 'chat', label: 'Chat', icon: MessageSquare },
              { id: 'proof', label: 'Verify', icon: Shield },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = mobilePanel === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMobilePanel(item.id)}
                className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium transition ${
                  active
                    ? 'bg-[var(--color-verified)]/18 text-[var(--color-verified)]'
                    : 'text-[var(--color-sage-muted)]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {showProofModal && activeServer && (
        <ProofModal
          server={activeServer}
          onClose={() => setShowProofModal(false)}
          onRequestChallenge={handleRequestChallenge}
          onSubmitProof={handleSubmitProof}
          onSubmitAppeal={handleSubmitAppeal}
        />
      )}

      {showNichePreview && (
        <NichePreviewModal onClose={() => setShowNichePreview(false)} />
      )}
    </div>
  );
}
