import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  Camera,
  Check,
  Download,
  ExternalLink,
  Hash,
  Home,
  LogIn,
  MessageSquare,
  Plus,
  Search,
  Send,
  Settings,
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
  AccentTheme,
  AvatarMode,
  ChatDensity,
  ChatMessage,
  CommunityServer,
  DmMessage,
  DmPolicy,
  DmThread,
  MemberProfile,
  PresenceStatus,
  ProofChallenge,
  ProofRecord,
  RelationshipRecord,
  TrustTier,
  UserSettings,
} from './types';
import { MeadowAsciiBackdrop } from './components/MeadowAsciiBackdrop';
import { HorseyLogo } from './components/HorseyLogo';
import { AsciiEmojiSprite } from './components/AsciiEmojiSprite';
import { ProofModal } from './components/ProofModal';
import { NichePreviewModal } from './components/NichePreviewModal';
import { HomeWorkspace } from './components/HomeWorkspace';
import { MemberAvatar } from './components/MemberAvatar';
import { MemberProfileCard } from './components/MemberProfileCard';
import { SettingsModal } from './components/SettingsModal';
import { UserDock } from './components/UserDock';

const APPEARANCE_CACHE_KEY = 'horsey_appearance_v1';

const TIER_BADGE: Record<TrustTier, { label: string; className: string }> = {
  core: { label: 'Core', className: 'bg-[#EAB668]/20 text-[#EAB668] ring-1 ring-[#EAB668]/35' },
  verified: { label: 'Verified', className: 'bg-[#6AD9C5]/18 text-[#6AD9C5] ring-1 ring-[#6AD9C5]/35' },
  newcomer: { label: 'Newcomer', className: 'bg-[#B8A8F8]/18 text-[#B8A8F8] ring-1 ring-[#B8A8F8]/35' },
  provisional: { label: 'Provisional', className: 'bg-[#7CB4E8]/18 text-[#7CB4E8] ring-1 ring-[#7CB4E8]/35' },
  flagged: { label: 'Review', className: 'bg-[#F28B7D]/18 text-[#F28B7D] ring-1 ring-[#F28B7D]/35' },
  lobby: { label: 'Guest', className: 'bg-white/10 text-[#9AA6A0]' },
};

const SAMPLE_MEMBERS: MemberProfile[] = [
  {
    uid: 'demo-eval-hound',
    displayName: 'eval_hound',
    handle: 'eval_hound',
    bio: 'Benchmarking small GBDTs, lifting 4x a week, and slowly catching up on sci-fi manga.',
    customStatus: 'Training LightGBM folds',
    presence: 'online',
    avatarMode: 'sprite',
    avatarKey: 'chip',
    bannerHex: '#6AD9C5',
    showStreak: true,
    pinnedNiches: ['ml-ai', 'gym', 'manga'],
    trustTier: 'core',
    verifiedMajors: { interests: 'core', jp: 'verified' },
    nicheMeters: {
      'ml-ai': { score: 94, level: 'core', checks: 6, physical: true, digital: true, lastDate: '2026-12-28' },
      gym: { score: 82, level: 'high', checks: 4, physical: true, digital: false, lastDate: '2026-12-27' },
      manga: { score: 52, level: 'mid', checks: 1, physical: false, digital: true, lastDate: '2026-12-24' },
    },
    streakDays: 14,
    streakPct: 100,
    joinedAt: '2026-11-10T08:00:00.000Z',
    updatedAt: '2026-12-28T08:00:00.000Z',
  },
  {
    uid: 'demo-moss-spirit',
    displayName: 'moss_spirit',
    handle: 'moss_spirit',
    bio: 'Morning 5k runner, gym log keeper, and ink sketchbook collector.',
    customStatus: 'Stretch & coffee',
    presence: 'online',
    avatarMode: 'sprite',
    avatarKey: 'palette',
    bannerHex: '#8ED1B2',
    showStreak: true,
    pinnedNiches: ['gym', 'running', 'sketch'],
    trustTier: 'core',
    verifiedMajors: { interests: 'core', creative: 'verified' },
    nicheMeters: {
      gym: { score: 90, level: 'core', checks: 5, physical: true, digital: true, lastDate: '2026-12-28' },
      running: { score: 78, level: 'high', checks: 3, physical: true, digital: false, lastDate: '2026-12-27' },
      sketch: { score: 54, level: 'mid', checks: 1, physical: true, digital: false, lastDate: '2026-12-22' },
    },
    streakDays: 12,
    streakPct: 86,
    joinedAt: '2026-11-14T08:00:00.000Z',
    updatedAt: '2026-12-28T08:00:00.000Z',
  },
  {
    uid: 'demo-packet-fox',
    displayName: 'packet_fox',
    handle: 'packet_fox',
    bio: 'Web security boxes, ThinkPad Linux setups, and handheld retro consoles.',
    customStatus: 'Debugging local containers',
    presence: 'idle',
    avatarMode: 'sprite',
    avatarKey: 'controller',
    bannerHex: '#F2A39A',
    showStreak: true,
    pinnedNiches: ['cybersec', 'linux', 'retro'],
    trustTier: 'verified',
    verifiedMajors: { interests: 'verified', games: 'verified' },
    nicheMeters: {
      cybersec: { score: 86, level: 'high', checks: 4, physical: false, digital: true, lastDate: '2026-12-28' },
      linux: { score: 74, level: 'high', checks: 3, physical: true, digital: false, lastDate: '2026-12-26' },
      retro: { score: 50, level: 'mid', checks: 1, physical: true, digital: false, lastDate: '2026-12-20' },
    },
    streakDays: 7,
    streakPct: 50,
    joinedAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-28T08:00:00.000Z',
  },
  {
    uid: 'demo-fable-fox',
    displayName: 'fable_fox',
    handle: 'fable_fox',
    bio: 'Building my first paperback manga shelf and learning Japanese kanji.',
    customStatus: 'Reading vol. 4',
    presence: 'online',
    avatarMode: 'sprite',
    avatarKey: 'otaku',
    bannerHex: '#B8A8F8',
    showStreak: true,
    pinnedNiches: ['manga', 'anime'],
    trustTier: 'newcomer',
    verifiedMajors: { jp: 'newcomer' },
    nicheMeters: {
      manga: { score: 54, level: 'mid', checks: 2, physical: true, digital: true, lastDate: '2026-12-28' },
      anime: { score: 46, level: 'mid', checks: 1, physical: false, digital: true, lastDate: '2026-12-26' },
    },
    streakDays: 3,
    streakPct: 21,
    joinedAt: '2026-12-20T08:00:00.000Z',
    updatedAt: '2026-12-28T08:00:00.000Z',
  },
];

function readCachedSettings(): UserSettings {
  const fallback: UserSettings = {
    uid: '',
    dmPolicy: 'friends_or_verified',
    accentTheme: 'mint',
    density: 'cozy',
    backdropMotion: true,
    updatedAt: '',
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(APPEARANCE_CACHE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return {
      ...fallback,
      accentTheme: (['mint', 'lavender', 'coral', 'cyan'] as AccentTheme[]).includes(
        parsed.accentTheme as AccentTheme
      )
        ? (parsed.accentTheme as AccentTheme)
        : 'mint',
      density: parsed.density === 'compact' ? 'compact' : 'cozy',
      backdropMotion: typeof parsed.backdropMotion === 'boolean' ? parsed.backdropMotion : true,
    };
  } catch {
    return fallback;
  }
}

function writeCachedSettings(s: Pick<UserSettings, 'accentTheme' | 'density' | 'backdropMotion'>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      APPEARANCE_CACHE_KEY,
      JSON.stringify({
        accentTheme: s.accentTheme,
        density: s.density,
        backdropMotion: s.backdropMotion,
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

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
  const [viewMode, setViewMode] = useState<'home' | 'server'>('home');
  const [activeServerId, setActiveServerId] = useState('jp');
  const [activeChannelId, setActiveChannelId] = useState('a');
  const [activeTag, setActiveTag] = useState<string>('all');
  const [postTag, setPostTag] = useState<string>('');
  const [publicMessages, setPublicMessages] = useState<ChatMessage[]>([]);
  const [liveMessages, setLiveMessages] = useState<ChatMessage[]>([]);
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [myProofs, setMyProofs] = useState<ProofRecord[]>([]);
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [settings, setSettings] = useState<UserSettings>(() => readCachedSettings());

  const [relationships, setRelationships] = useState<RelationshipRecord[]>([]);
  const [dmThreads, setDmThreads] = useState<DmThread[]>([]);
  const [activeDmThreadId, setActiveDmThreadId] = useState<string | null>(null);
  const [dmMessages, setDmMessages] = useState<DmMessage[]>([]);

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
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [inspectedMember, setInspectedMember] = useState<MemberProfile | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [inspectBusy, setInspectBusy] = useState(false);

  const [mobilePanel, setMobilePanel] = useState<'chat' | 'servers' | 'proof'>('chat');
  const [installEvent, setInstallEvent] = useState<{ prompt: () => Promise<void> } | null>(null);

  // Sync accent theme to root element with zero flicker
  useEffect(() => {
    document.documentElement.dataset.accent = settings.accentTheme || 'mint';
    writeCachedSettings(settings);
  }, [settings]);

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

  // Auth + realtime Firestore subscriptions (user profile, settings, members, friends, DM threads, proofs)
  useEffect(() => {
    let unsubMe: (() => void) | null = null;
    let unsubSettings: (() => void) | null = null;
    let unsubMembers: (() => void) | null = null;
    let unsubProofs: (() => void) | null = null;
    let unsubRels: (() => void) | null = null;
    let unsubThreads: (() => void) | null = null;

    const cleanup = () => {
      unsubMe?.();
      unsubSettings?.();
      unsubMembers?.();
      unsubProofs?.();
      unsubRels?.();
      unsubThreads?.();
      unsubMe = null;
      unsubSettings = null;
      unsubMembers = null;
      unsubProofs = null;
      unsubRels = null;
      unsubThreads = null;
    };

    const unsubAuth = onAuthStateChanged(auth, async (currentUser) => {
      cleanup();
      setUser(currentUser);

      if (!currentUser) {
        setProfile(null);
        setLiveMessages([]);
        setMembers([]);
        setMyProofs([]);
        setRelationships([]);
        setDmThreads([]);
        setActiveDmThreadId(null);
        setDmMessages([]);
        return;
      }

      // Bootstrap unique @handle & default userSettings via Admin SDK
      try {
        const token = await currentUser.getIdToken();
        const res = await fetch('/api/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (data.profile) setProfile(data.profile as MemberProfile);
          if (data.settings) setSettings(data.settings as UserSettings);
        }
      } catch {
        // Fallback to snapshot listeners below
      }

      unsubMe = onSnapshot(
        doc(db, 'users', currentUser.uid),
        (snap) => {
          if (snap.exists()) setProfile(snap.data() as MemberProfile);
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${currentUser.uid}`)
      );

      unsubSettings = onSnapshot(
        doc(db, 'userSettings', currentUser.uid),
        (snap) => {
          if (snap.exists()) setSettings(snap.data() as UserSettings);
        },
        (err) => handleFirestoreError(err, OperationType.GET, `userSettings/${currentUser.uid}`)
      );

      unsubMembers = onSnapshot(
        query(collection(db, 'users'), limit(30)),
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

      unsubRels = onSnapshot(
        query(
          collection(db, 'relationships'),
          where('participants', 'array-contains', currentUser.uid)
        ),
        (snap) => {
          setRelationships(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RelationshipRecord, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'relationships')
      );

      unsubThreads = onSnapshot(
        query(
          collection(db, 'dmThreads'),
          where('participants', 'array-contains', currentUser.uid)
        ),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<DmThread, 'id'>) }))
            .sort((a, b) => Date.parse(b.lastMessageAt || '') - Date.parse(a.lastMessageAt || ''));
          setDmThreads(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'dmThreads')
      );
    });

    return () => {
      unsubAuth();
      cleanup();
    };
  }, []);

  // Server messages subscription (only when signed in)
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(
      query(collection(db, 'messages'), where('serverId', '==', activeServerId)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
          .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
        setLiveMessages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'messages')
    );
    return () => unsub();
  }, [user, activeServerId]);

  // Active DM thread messages subscription + mark read
  useEffect(() => {
    if (!user || !activeDmThreadId) {
      setDmMessages([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'dmThreads', activeDmThreadId, 'messages'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<DmMessage, 'id'>) }))
          .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
        setDmMessages(list);
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `dmThreads/${activeDmThreadId}/messages`)
    );

    const activeThread = dmThreads.find((t) => t.threadId === activeDmThreadId);
    if (activeThread?.unreadBy?.includes(user.uid)) {
      user
        .getIdToken()
        .then((token) =>
          fetch(`/api/dms/${encodeURIComponent(activeDmThreadId)}/read`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          })
        )
        .catch(() => {});
    }

    return () => unsub();
  }, [user, activeDmThreadId, dmThreads]);

  const memberMap = useMemo(() => {
    const map = new Map<string, MemberProfile>();
    for (const s of SAMPLE_MEMBERS) map.set(s.uid, s);
    for (const m of members) map.set(m.uid, m);
    if (profile) map.set(profile.uid, profile);
    return map;
  }, [members, profile]);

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

  const authFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      let current = auth.currentUser;
      if (!current) {
        current = await handleSignIn();
        if (!current) throw new Error('Sign in with Google to continue.');
      }
      const token = await current.getIdToken();
      const res = await fetch(url, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...(init.headers || {}),
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      return data;
    },
    [handleSignIn]
  );

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = composer.trim();
    if (!clean || !activeServer || !activeChannel) return;
    setSendError(null);
    setIsSending(true);
    try {
      await authFetch('/api/messages', {
        method: 'POST',
        body: JSON.stringify({
          serverId: activeServer.id,
          channelId: activeChannel.id,
          tag: postTag || (activeTag !== 'all' ? activeTag : ''),
          text: clean,
        }),
      });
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
      const data = await authFetch('/api/challenge', {
        method: 'POST',
        body: JSON.stringify({ serverId, mode }),
      });
      return data.challenge as ProofChallenge;
    },
    [authFetch]
  );

  const handleSubmitProof = async (payload: {
    serverId: string;
    nicheTag?: string;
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
    const data = await authFetch('/api/verify-proof', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (data.profile) setProfile(data.profile as MemberProfile);
    return {
      proof: data.proof as ProofRecord,
      profile: data.profile as MemberProfile,
      digitalSummary: data.digitalSummary || null,
    };
  };

  const handleSubmitAppeal = async (proofId: string, serverId: string, note: string) => {
    await authFetch('/api/appeals', {
      method: 'POST',
      body: JSON.stringify({ proofId, serverId, note }),
    });
  };

  const handleSaveProfile = async (patch: {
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
  }) => {
    const data = await authFetch('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (data.profile) setProfile(data.profile as MemberProfile);
  };

  const handleCyclePresence = async (next: PresenceStatus) => {
    if (!profile) return;
    try {
      const data = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ presence: next }),
      });
      if (data.profile) setProfile(data.profile as MemberProfile);
    } catch {
      // Ignore silent presence toggle failures
    }
  };

  const handleSaveSettings = async (patch: {
    dmPolicy: DmPolicy;
    accentTheme: AccentTheme;
    density: ChatDensity;
    backdropMotion: boolean;
  }) => {
    const data = await authFetch('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (data.settings) setSettings(data.settings as UserSettings);
  };

  const handleSendFriendRequestByHandle = async (handle: string) => {
    await authFetch('/api/friends/request', {
      method: 'POST',
      body: JSON.stringify({ handle }),
    });
  };

  const handleSendFriendRequestByUid = async (targetUid: string) => {
    setInspectBusy(true);
    setInspectError(null);
    try {
      await authFetch('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ targetUid }),
      });
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : 'Could not send request.');
    } finally {
      setInspectBusy(false);
    }
  };

  const handleRelationshipAction = async (
    pairId: string,
    targetUid: string,
    action: 'accept' | 'decline' | 'remove' | 'block' | 'unblock'
  ) => {
    setInspectBusy(true);
    setInspectError(null);
    try {
      await authFetch('/api/friends/respond', {
        method: 'POST',
        body: JSON.stringify({ pairId, targetUid, action }),
      });
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : 'Could not update relationship.');
    } finally {
      setInspectBusy(false);
    }
  };

  const handleStartDm = async (targetUid: string) => {
    setInspectBusy(true);
    setInspectError(null);
    try {
      const data = await authFetch('/api/dms/open', {
        method: 'POST',
        body: JSON.stringify({ targetUid }),
      });
      const thread = data.thread as DmThread;
      setViewMode('home');
      setActiveDmThreadId(thread.threadId);
      setInspectedMember(null);
      setMobilePanel('chat');
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : 'Could not open direct message.');
    } finally {
      setInspectBusy(false);
    }
  };

  const handleSendDmMessage = async (threadId: string, text: string) => {
    await authFetch(`/api/dms/${encodeURIComponent(threadId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
  };

  const handleDeleteDmMessage = async (threadId: string, messageId: string) => {
    await authFetch(
      `/api/dms/${encodeURIComponent(threadId)}/messages/${encodeURIComponent(messageId)}`,
      { method: 'DELETE' }
    );
  };

  const handleOpenSettings = async () => {
    if (!auth.currentUser) {
      const signed = await handleSignIn();
      if (!signed) return;
    }
    setShowSettingsModal(true);
  };

  const handleOpenServer = (serverId: string) => {
    const srv = servers.find((s) => s.id === serverId);
    setViewMode('server');
    setActiveServerId(serverId);
    const defaultBoard = srv?.channels[1]?.id || srv?.channels[0]?.id || 'lobby';
    setActiveChannelId(defaultBoard);
    setActiveTag('all');
    setPostTag('');
    setSendError(null);
    setMobilePanel('chat');
  };

  const inspectByAuthor = (authorId: string, authorName: string, authorAvatar?: string, authorTier?: TrustTier) => {
    const known = memberMap.get(authorId);
    if (known) {
      setInspectError(null);
      setInspectedMember(known);
      return;
    }
    const byName = Array.from(memberMap.values()).find(
      (m) => m.displayName.toLowerCase() === authorName.toLowerCase()
    );
    if (byName) {
      setInspectError(null);
      setInspectedMember(byName);
      return;
    }
    setInspectError(null);
    setInspectedMember({
      uid: authorId.startsWith('horsey-') ? `demo-${authorId}` : authorId,
      displayName: authorName,
      handle: authorName.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
      avatarMode: authorAvatar?.startsWith('http') ? 'google' : authorAvatar?.startsWith('sprite:') ? 'sprite' : 'emoji',
      avatarKey: authorAvatar?.startsWith('sprite:') ? authorAvatar.slice(7) : authorAvatar || '🐴',
      photoURL: authorAvatar?.startsWith('http') ? authorAvatar : '',
      trustTier: authorTier || 'lobby',
      streakDays: 0,
      streakPct: 0,
      joinedAt: '',
      updatedAt: '',
    });
  };

  const homeNotificationCount = useMemo(() => {
    if (!user) return 0;
    const unreadDms = dmThreads.filter((t) => t.unreadBy?.includes(user.uid)).length;
    const incomingReqs = relationships.filter(
      (r) => r.status === 'pending' && r.targetId === user.uid
    ).length;
    return unreadDms + incomingReqs;
  }, [user, dmThreads, relationships]);

  const blockedRelationships = useMemo(
    () => relationships.filter((r) => r.status === 'blocked' && r.blockedBy === user?.uid),
    [relationships, user?.uid]
  );

  const inspectedRelationship = useMemo(() => {
    if (!inspectedMember || !user) return null;
    return (
      relationships.find(
        (r) => r.participants.includes(user.uid) && r.participants.includes(inspectedMember.uid)
      ) || null
    );
  }, [inspectedMember, relationships, user]);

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

  const serverRoster: MemberProfile[] = members.length > 0 ? members.slice(0, 8) : SAMPLE_MEMBERS;

  return (
    <div className="relative min-h-screen pb-20 text-[var(--color-cream)] lg:pb-4">
      <MeadowAsciiBackdrop animated={settings.backdropMotion !== false} />

      {/* Top Glass Header */}
      <header className="relative z-20 mx-auto max-w-[1480px] px-3 pt-3 sm:px-5 sm:pt-4">
        <div className="horsey-glass flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <HorseyLogo
            active={viewMode === 'home'}
            onClick={() => {
              setViewMode('home');
              setMobilePanel('chat');
            }}
          />

          <div className="hidden max-w-sm flex-1 items-center gap-2 rounded-full border border-white/10 bg-black/25 px-3.5 py-1.5 md:flex">
            <Search className="h-3.5 w-3.5 text-[var(--color-sage-dim)]" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={
                viewMode === 'home'
                  ? 'Jump to a board or filter posts...'
                  : 'Filter posts, people, or #tags...'
              }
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

            {viewMode === 'server' && activeServer && (
              <span className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-[var(--color-sage-muted)] xl:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-verified)]" />
                {activeServer.memberCount} here
              </span>
            )}

            {user ? (
              <button
                type="button"
                onClick={() => setShowSettingsModal(true)}
                className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 transition hover:border-[var(--color-verified)]/45"
              >
                <MemberAvatar
                  avatarMode={profile?.avatarMode}
                  avatarKey={profile?.avatarKey}
                  photoURL={profile?.photoURL || user.photoURL || ''}
                  presence={profile?.presence || 'online'}
                  showPresence
                  size={22}
                  label={profile?.displayName || 'Account'}
                />
                <span className="max-w-[110px] truncate text-xs text-[var(--color-cream)]">
                  {profile?.displayName || user.displayName}
                </span>
                <Settings className="h-3.5 w-3.5 text-[var(--color-sage-muted)]" />
              </button>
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
        <div className="grid gap-3 lg:h-[calc(100vh-118px)] lg:grid-cols-[90px_252px_minmax(0,1fr)_292px]">
          {/* 1) Far-Left Rail — Discord-style Home Button + Divider + 5 Major Categories (8-bit Pixel Emojis) */}
          <aside
            aria-label="Home and major categories"
            className={`horsey-glass flex-col items-center gap-2 overflow-y-auto px-2 py-3 ${
              mobilePanel === 'servers' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {/* Private Home / DMs Button */}
            <button
              type="button"
              onClick={() => {
                setViewMode('home');
                setMobilePanel('chat');
              }}
              title="Home Dashboard & Direct Messages"
              className={`horsey-ease group relative flex w-full flex-col items-center gap-1 rounded-2xl border px-1.5 py-2 transition active:scale-[0.96] ${
                viewMode === 'home'
                  ? 'border-[var(--color-verified)]/55 bg-white/[0.1] shadow-[0_0_16px_rgba(106,217,197,0.18)]'
                  : 'border-transparent bg-transparent hover:border-white/10 hover:bg-white/[0.04]'
              }`}
            >
              {viewMode === 'home' && (
                <span
                  aria-hidden="true"
                  className="absolute top-3 -left-2 h-7 w-1 rounded-r-full bg-[var(--color-verified)]"
                />
              )}
              {homeNotificationCount > 0 && (
                <span className="absolute top-1.5 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--color-flagged)] px-1 font-pixel text-[9px] text-[#0F1513]">
                  {homeNotificationCount}
                </span>
              )}
              <AsciiEmojiSprite iconKey="horse" size={44} label="Home Dashboard" />
              <span
                className={`font-pixel text-[10px] ${
                  viewMode === 'home'
                    ? 'text-[var(--color-cream)]'
                    : 'text-[var(--color-sage-muted)] group-hover:text-[var(--color-cream)]'
                }`}
              >
                Home
              </span>
            </button>

            <div className="my-0.5 h-px w-10 bg-white/12" aria-hidden="true" />

            {servers.map((srv) => {
              const active = viewMode === 'server' && srv.id === activeServerId;
              const verifiedHere = Boolean(
                profile?.verifiedMajors &&
                  ['newcomer', 'verified', 'core'].includes(profile.verifiedMajors[srv.id])
              );
              return (
                <button
                  key={srv.id}
                  type="button"
                  onClick={() => handleOpenServer(srv.id)}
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
                    size={46}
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
              title="Preview custom 8-bit icon"
              aria-label="Preview custom 8-bit icon"
              className="mt-1 flex h-11 w-11 items-center justify-center rounded-2xl border border-dashed border-white/20 text-[var(--color-sage-muted)] transition hover:border-[var(--color-verified)]/60 hover:text-[var(--color-verified)]"
            >
              <Plus className="h-4 w-4" />
            </button>
          </aside>

          {viewMode === 'home' ? (
            <HomeWorkspace
              signedIn={Boolean(user)}
              currentUserId={user?.uid || null}
              profile={profile}
              servers={servers}
              members={members}
              sampleMembers={SAMPLE_MEMBERS}
              memberMap={memberMap}
              relationships={relationships}
              dmThreads={dmThreads}
              activeDmThreadId={activeDmThreadId}
              dmMessages={dmMessages}
              myProofs={myProofs}
              density={settings.density || 'cozy'}
              mobilePanel={mobilePanel}
              onSelectDmThread={setActiveDmThreadId}
              onStartDm={handleStartDm}
              onSendDmMessage={handleSendDmMessage}
              onDeleteDmMessage={handleDeleteDmMessage}
              onSendFriendRequestByHandle={handleSendFriendRequestByHandle}
              onSendFriendRequestByUid={handleSendFriendRequestByUid}
              onRelationshipAction={handleRelationshipAction}
              onOpenServer={handleOpenServer}
              onInspectMember={(m) => {
                setInspectError(null);
                setInspectedMember(m);
              }}
              onOpenSettings={handleOpenSettings}
              onCyclePresence={handleCyclePresence}
              onSignIn={() => void handleSignIn()}
            />
          ) : (
            <>
              {/* 2) Boards Column + Discord-style Bottom User Dock */}
              <aside
                aria-label="Boards"
                className={`horsey-glass flex-col justify-between overflow-hidden p-3.5 ${
                  mobilePanel === 'servers' ? 'flex' : 'hidden lg:flex'
                }`}
              >
                <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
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

                  <div className="horsey-inset mt-4 p-3 text-xs text-[var(--color-sage-muted)]">
                    <div className="flex items-center gap-1.5 font-medium text-[var(--color-cream)]">
                      <Shield className="h-3.5 w-3.5 text-[var(--color-verified)]" />
                      <span>Verify once per category</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed">
                      Pass one check in {activeServer?.name || 'this category'} and every board and sub-tag under it opens up.
                    </p>
                  </div>
                </div>

                <UserDock
                  profile={profile}
                  signedIn={Boolean(user)}
                  onOpenSettings={handleOpenSettings}
                  onCyclePresence={handleCyclePresence}
                  onSignIn={() => void handleSignIn()}
                />
              </aside>

              {/* 3) Center Board Stream + Sub-Niche Tag Filter */}
              <section
                aria-label="Board messages"
                className={`horsey-glass flex min-h-[58vh] flex-col overflow-hidden lg:min-h-0 ${
                  mobilePanel === 'chat' ? 'flex' : 'hidden lg:flex'
                }`}
              >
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
                <div
                  className={`flex-1 overflow-y-auto px-4 py-4 ${
                    settings.density === 'compact' ? 'space-y-1.5' : 'space-y-3.5'
                  }`}
                >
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
                      const knownAuthor = memberMap.get(msg.authorId);
                      return (
                        <article
                          key={msg.id}
                          className={`animate-msg-in flex items-start gap-3 rounded-2xl px-2 transition hover:bg-white/[0.03] ${
                            settings.density === 'compact' ? 'py-1' : 'py-1.5'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              inspectByAuthor(msg.authorId, msg.authorName, msg.authorAvatar, msg.authorTier)
                            }
                            className="mt-0.5 shrink-0"
                            title={`Inspect ${msg.authorName}'s Anti-LARP Meter`}
                          >
                            <MemberAvatar
                              avatarMode={knownAuthor?.avatarMode}
                              avatarKey={knownAuthor?.avatarKey}
                              photoURL={knownAuthor?.photoURL}
                              legacyAvatar={msg.authorAvatar}
                              size={settings.density === 'compact' ? 30 : 36}
                              label={msg.authorName}
                            />
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  inspectByAuthor(msg.authorId, msg.authorName, msg.authorAvatar, msg.authorTier)
                                }
                                className="text-[13px] font-semibold text-[var(--color-cream)] hover:underline"
                              >
                                {msg.authorName}
                              </button>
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
                  <form
                    onSubmit={handleSendMessage}
                    className="flex items-center gap-2 rounded-2xl border border-white/10 bg-black/30 px-3 py-2"
                  >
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

              {/* 4) Right Verification & Clickable Members Panel */}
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
                    One check unlocks every board in {activeServer?.name || 'this category'} and raises your Anti-LARP Meter.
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
                              #{p.nicheTag || p.serverId} · {p.confidence}%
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
                      click to inspect
                    </span>
                  </div>
                  <ul className="space-y-1.5">
                    {serverRoster.map((m) => {
                      const tier = (m.verifiedMajors && m.verifiedMajors[activeServerId]) || m.trustTier;
                      const badge = TIER_BADGE[tier] || TIER_BADGE.lobby;
                      const topEntry = Object.entries(m.nicheMeters || {}).sort(
                        (a, b) => b[1].score - a[1].score
                      )[0];
                      return (
                        <li key={m.uid}>
                          <button
                            type="button"
                            onClick={() => {
                              setInspectError(null);
                              setInspectedMember(m);
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-xl px-1.5 py-1.5 text-left transition hover:bg-white/[0.05]"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <MemberAvatar
                                avatarMode={m.avatarMode}
                                avatarKey={m.avatarKey}
                                photoURL={m.photoURL}
                                presence={m.presence || 'online'}
                                showPresence
                                size={28}
                                label={m.displayName}
                              />
                              <div className="min-w-0 leading-tight">
                                <div className="truncate text-xs text-[var(--color-cream)]">
                                  {m.displayName}
                                </div>
                                {topEntry && (
                                  <div className="truncate font-pixel text-[9px] text-[var(--color-sage-dim)]">
                                    #{topEntry[0]} {topEntry[1].score}%
                                  </div>
                                )}
                              </div>
                            </div>
                            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.className}`}>
                              {badge.label}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </aside>
            </>
          )}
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
              {
                id: 'servers',
                label: viewMode === 'home' ? 'DMs' : 'Boards',
                icon: viewMode === 'home' ? Home : Users,
              },
              {
                id: 'chat',
                label: viewMode === 'home' ? 'Home' : 'Chat',
                icon: MessageSquare,
              },
              {
                id: 'proof',
                label: viewMode === 'home' ? 'Profile' : 'Verify',
                icon: Shield,
              },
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

      {/* Member Profile & Anti-LARP Meter Popover Modal */}
      {inspectedMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${inspectedMember.displayName} profile`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectedMember(null);
          }}
        >
          <div className="animate-modal-in w-full max-w-sm">
            <MemberProfileCard
              member={inspectedMember}
              currentUserId={user?.uid || null}
              currentUserProfile={profile}
              servers={servers}
              relationship={inspectedRelationship}
              onStartDm={handleStartDm}
              onFriendRequest={handleSendFriendRequestByUid}
              onRelationshipAction={handleRelationshipAction}
              onOpenSettings={() => {
                setInspectedMember(null);
                void handleOpenSettings();
              }}
              onClose={() => setInspectedMember(null)}
              actionError={inspectError}
              busy={inspectBusy}
            />
          </div>
        </div>
      )}

      {showSettingsModal && profile && (
        <SettingsModal
          profile={profile}
          settings={settings}
          blockedRelationships={blockedRelationships}
          memberMap={memberMap}
          onSaveProfile={handleSaveProfile}
          onSaveSettings={handleSaveSettings}
          onUnblock={(pairId, uid) => handleRelationshipAction(pairId, uid, 'unblock')}
          onSignOut={signOutUser}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {showProofModal && activeServer && (
        <ProofModal
          server={activeServer}
          initialNiche={activeTag !== 'all' ? activeTag : channelTags[0] || ''}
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
