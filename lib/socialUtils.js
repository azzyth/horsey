export const ALLOWED_AVATAR_PRESETS = [
  'horse',
  'otaku',
  'controller',
  'chip',
  'palette',
  'compass',
  'coffee',
];

export const ALLOWED_BANNER_HEXES = [
  '#6AD9C5',
  '#B8A8F8',
  '#F2A39A',
  '#EAB668',
  '#7CB4E8',
  '#8ED1B2',
];

export const ALLOWED_ACCENT_THEMES = ['mint', 'lavender', 'coral', 'cyan'];
export const ALLOWED_PRESENCES = ['online', 'idle', 'dnd', 'invisible'];
export const ALLOWED_DM_POLICIES = ['friends_or_verified', 'everyone', 'friends_only'];
export const ALLOWED_DENSITIES = ['cozy', 'compact'];

const VERIFIED_TIERS = new Set(['newcomer', 'verified', 'core']);

/**
 * Normalize a user @handle into lowercase [a-z0-9_], 3..24 chars.
 */
export function normalizeHandle(raw = '', fallbackSeed = 'rider') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_')
    .slice(0, 24);

  if (cleaned.length >= 3) return cleaned;
  const seed = String(fallbackSeed || 'rider')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 8);
  return `rider_${seed || '001'}`.slice(0, 24);
}

export function isValidHandleFormat(handle = '') {
  return typeof handle === 'string' && /^[a-z0-9_]{3,24}$/.test(handle);
}

/**
 * Deterministic relationship / DM thread ID for any two UIDs.
 */
export function makePairId(uidA = '', uidB = '') {
  const a = String(uidA).trim();
  const b = String(uidB).trim();
  if (!a || !b || a === b) return '';
  return a < b ? `${a}__${b}` : `${b}__${a}`;
}

/**
 * List Major Category IDs where both profiles hold a verified/newcomer/core tier.
 */
export function sharedVerifiedMajors(profileA, profileB) {
  const majorsA = profileA?.verifiedMajors && typeof profileA.verifiedMajors === 'object'
    ? profileA.verifiedMajors
    : {};
  const majorsB = profileB?.verifiedMajors && typeof profileB.verifiedMajors === 'object'
    ? profileB.verifiedMajors
    : {};
  const shared = [];
  for (const [majorId, tierA] of Object.entries(majorsA)) {
    if (VERIFIED_TIERS.has(tierA) && VERIFIED_TIERS.has(majorsB[majorId])) {
      shared.push(majorId);
    }
  }
  return shared;
}

/**
 * Authoritative DM gate checked server-side on thread open and every message send.
 */
export function canSendDm({
  senderProfile,
  recipientProfile,
  recipientPolicy = 'friends_or_verified',
  relationshipStatus = 'none',
}) {
  if (relationshipStatus === 'blocked') {
    return { ok: false, reason: 'Direct messages are blocked between these accounts.' };
  }
  if (relationshipStatus === 'accepted') {
    return { ok: true, reason: '' };
  }
  const policy = ALLOWED_DM_POLICIES.includes(recipientPolicy)
    ? recipientPolicy
    : 'friends_or_verified';

  if (policy === 'everyone') {
    return { ok: true, reason: '' };
  }
  if (policy === 'friends_only') {
    return { ok: false, reason: 'This member only accepts direct messages from friends.' };
  }

  const shared = sharedVerifiedMajors(senderProfile, recipientProfile);
  if (shared.length > 0) {
    return { ok: true, reason: '' };
  }
  return {
    ok: false,
    reason: 'Send a friend request or verify in a shared category to message this member.',
  };
}
