export type TrustTier =
  | 'lobby'
  | 'newcomer'
  | 'provisional'
  | 'verified'
  | 'core'
  | 'flagged';

export type PresenceStatus = 'online' | 'idle' | 'dnd' | 'invisible';
export type AccentTheme = 'mint' | 'lavender' | 'coral' | 'cyan';
export type ChatDensity = 'cozy' | 'compact';
export type DmPolicy = 'friends_or_verified' | 'everyone' | 'friends_only';
export type AvatarMode = 'sprite' | 'emoji' | 'google';
export type MeterLevel = 'low' | 'mid' | 'high' | 'core';

export interface NicheMeter {
  score: number;
  level: MeterLevel;
  checks: number;
  physical: boolean;
  digital: boolean;
  lastDate: string;
}

export interface ServerChannel {
  id: string;
  code: string;
  name: string;
  topic: string;
  verifiedOnly: boolean;
  tags?: string[];
}

export interface CommunityServer {
  id: string;
  name: string;
  shortName: string;
  code: string;
  template: 'hybrid' | 'activity' | 'gear';
  emoji: string;
  iconKey: string;
  accentHex: string;
  description: string;
  memberCount: number;
  isStarter: boolean;
  channels: ServerChannel[];
}

export interface MemberProfile {
  uid: string;
  displayName: string;
  handle?: string;
  photoURL?: string;
  bio?: string;
  customStatus?: string;
  presence?: PresenceStatus;
  avatarMode?: AvatarMode;
  avatarKey?: string;
  bannerHex?: string;
  showStreak?: boolean;
  pinnedNiches?: string[];
  trustTier: TrustTier;
  verifiedMajors?: Record<string, TrustTier>;
  nicheMeters?: Record<string, NicheMeter>;
  streakDays: number;
  streakPct: number;
  lastProofAt?: string | null;
  joinedAt: string;
  updatedAt: string;
}

export interface UserSettings {
  uid: string;
  dmPolicy: DmPolicy;
  accentTheme: AccentTheme;
  density: ChatDensity;
  backdropMotion: boolean;
  updatedAt: string;
}

export interface RelationshipRecord {
  id: string;
  pairId: string;
  participants: string[];
  requesterId: string;
  targetId: string;
  status: 'pending' | 'accepted' | 'blocked';
  blockedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DmThread {
  id: string;
  threadId: string;
  participants: string[];
  lastMessageText: string;
  lastMessageAt: string;
  lastSenderId: string;
  unreadBy: string[];
  createdAt: string;
  updatedAt: string;
}

export interface DmMessage {
  id: string;
  threadId: string;
  senderId: string;
  text: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  serverId: string;
  channelId: string;
  tag?: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  authorTier: TrustTier;
  isVerifiedChannel: boolean;
  text: string;
  createdAt: string;
}

export interface ProofRecord {
  id: string;
  ownerId: string;
  serverId: string;
  nicheTag?: string;
  mode: 'camera' | 'screenshot' | 'digital_api' | 'android_usage';
  verdictTier: TrustTier;
  confidence: number;
  reasons: string[];
  pHash: string;
  showcased: boolean;
  rawPurgeAt: string;
  createdAt: string;
}

export interface AppealRecord {
  id: string;
  ownerId: string;
  proofId: string;
  serverId: string;
  note: string;
  status: 'open' | 'resolved';
  createdAt: string;
}

export interface AsciiEmojiRecipe {
  name: string;
  emoji: string;
  iconKey: string;
  accentHex: string;
  density: 'fine' | 'chunky';
  gridSize: number;
  matchedScore: number;
  method: string;
}

export interface ProofChallenge {
  id: string;
  mode: 'camera' | 'digital_api';
  direction: 'left' | 'right';
  bioCode: string;
  expiresAt: string;
}
