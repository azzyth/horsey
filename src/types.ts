export type TrustTier =
  | 'lobby'
  | 'newcomer'
  | 'provisional'
  | 'verified'
  | 'core'
  | 'flagged';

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
  photoURL?: string;
  trustTier: TrustTier;
  verifiedMajors?: Record<string, TrustTier>;
  streakDays: number;
  streakPct: number;
  lastProofAt?: string | null;
  joinedAt: string;
  updatedAt: string;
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
