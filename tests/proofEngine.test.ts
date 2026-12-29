import { describe, expect, it } from 'vitest';
import {
  analyzeLuminanceGrid,
  computeNextStreak,
  computePerceptualHash,
  evaluateProof as rawEvaluateProof,
  hammingHex,
  makeChallenge,
  validateDirectionalPan,
} from '../lib/proofEngine.js';
import { resolveAsciiEmojiRecipe } from '../lib/asciiEmoji.js';

const evaluateProof = rawEvaluateProof as unknown as (args: Record<string, unknown>) => {
  verdictTier: string;
  confidence: number;
  reasons: string[];
  pHash: string;
  isDuplicate: boolean;
  rawPurgeAt: string;
};

function texturedGrid(seed = 10, size = 16): number[] {
  const out: number[] = [];
  for (let i = 0; i < size * size; i += 1) {
    out.push(Math.round(90 + 55 * Math.sin(i * 0.21 + seed) + 25 * Math.cos(i * 0.09)));
  }
  return out;
}

describe('proofEngine 0.20v', () => {
  it('computes identical dHash and flags duplicate uploads', () => {
    const grid = texturedGrid(3);
    const hash = computePerceptualHash({ luminanceGrid: grid });
    expect(hash).toHaveLength(16);
    expect(hammingHex(hash, hash)).toBe(0);

    const res = evaluateProof({
      mode: 'camera',
      byteSize: 150_000,
      luminanceGrid: grid,
      existingHashes: [hash],
    });
    expect(res.verdictTier).toBe('flagged');
    expect(res.isDuplicate).toBe(true);
  });

  it('welcomes day-1 newcomers separately from flagged spoofs', () => {
    const res = evaluateProof({
      mode: 'camera',
      byteSize: 220_000,
      luminanceGrid: texturedGrid(7),
      livenessDelta: 0.08,
      challengeDirection: 'right',
      panShiftX: 0.05,
      isNewcomerProfile: true,
      currentStreakDays: 0,
    });
    expect(res.verdictTier).toBe('newcomer');
    expect(res.confidence).toBeGreaterThanOrEqual(70);
  });

  it('caps gallery uploads and screenshots strictly at provisional', () => {
    const gallery = evaluateProof({
      mode: 'camera',
      isGalleryUpload: true,
      byteSize: 195_000,
      luminanceGrid: texturedGrid(12),
    });
    expect(gallery.verdictTier).toBe('provisional');
    expect(gallery.reasons[0].toLowerCase()).toContain('gallery');

    const shot = evaluateProof({
      mode: 'screenshot',
      byteSize: 95_000,
      luminanceGrid: texturedGrid(14),
    });
    expect(shot.verdictTier).toBe('provisional');
  });

  it('creates single-use challenges with bioCode and direction', () => {
    const cam = makeChallenge({ ownerId: 'u1', serverId: 'manga', mode: 'camera', nowMs: 1000 });
    expect(['left', 'right']).toContain(cam.direction);
    expect(cam.bioCode).toMatch(/^horsey-[A-Z0-9]{4}$/);
    expect(cam.used).toBe(false);
    expect(Date.parse(cam.expiresAt) - 1000).toBe(60_000);

    const api = makeChallenge({ ownerId: 'u1', serverId: 'ai-ml', mode: 'digital_api', nowMs: 1000 });
    expect(Date.parse(api.expiresAt) - 1000).toBe(10 * 60_000);
  });

  it('validates directional pan and blocks static phone gyro spoofs', () => {
    expect(validateDirectionalPan({ direction: 'left', panShiftX: -0.04, hasGyro: false }).ok).toBe(true);
    expect(validateDirectionalPan({ direction: 'right', panShiftX: -0.05, livenessDelta: 0.01 }).ok).toBe(false);
    expect(
      validateDirectionalPan({ direction: 'right', panShiftX: 0.06, hasGyro: true, gyroDeltaGamma: 0.2 }).ok
    ).toBe(false);
    expect(
      validateDirectionalPan({ direction: 'right', panShiftX: 0.06, hasGyro: true, gyroDeltaGamma: 7.5 }).ok
    ).toBe(true);
  });

  it('requires bio-code match for full verified digital handles', () => {
    const missing = evaluateProof({
      mode: 'digital_api',
      bioCodeMatched: false,
      digitalTelemetry: { verifiedHandle: true, activeDays: 20, totalCount: 50, accountAgeDays: 200 },
    });
    expect(missing.verdictTier).toBe('provisional');
    expect(missing.reasons[0].toLowerCase()).toContain('bio');

    const matched = evaluateProof({
      mode: 'digital_api',
      bioCodeMatched: true,
      digitalTelemetry: { verifiedHandle: true, activeDays: 20, totalCount: 50, accountAgeDays: 200 },
    });
    expect(matched.verdictTier).toBe('verified');
  });

  it('flags severe glare frames with plain-language advice', () => {
    const glareGrid = Array.from({ length: 256 }, (_, i) => (i % 2 === 0 ? 252 : 120));
    expect(analyzeLuminanceGrid(glareGrid).glareRatio).toBeGreaterThan(0.32);

    const res = evaluateProof({
      mode: 'camera',
      byteSize: 180_000,
      luminanceGrid: glareGrid,
    });
    expect(res.verdictTier).toBe('flagged');
    expect(res.reasons[0].toLowerCase()).toContain('glare');
  });

  it('keeps streaks positive-only (flagged never resets prior days)', () => {
    expect(computeNextStreak({ currentDays: 5, verdictTier: 'flagged' }).streakDays).toBe(5);
    expect(computeNextStreak({ currentDays: 0, verdictTier: 'verified' }).streakDays).toBe(1);
  });
});

describe('asciiEmoji resolver', () => {
  it('matches coffee niches to coffee sprite recipe', () => {
    const r = resolveAsciiEmojiRecipe({ name: 'Espresso Brewing' });
    expect(r.emoji).toBe('☕');
    expect(r.iconKey).toBe('coffee');
    expect(r.method).toBe('keyword_registry_match');
  });

  it('supports creator emoji override and chunky density', () => {
    const r = resolveAsciiEmojiRecipe({ name: 'Skate Club', emoji: '🛹', density: 'chunky' });
    expect(r.emoji).toBe('🛹');
    expect(r.gridSize).toBe(14);
    expect(r.method).toBe('creator_emoji_override');
  });
});

describe('0.40v Anti-LARP niche meter & social rules', () => {
  it('progresses niche meter from gallery low -> live mid -> repeat high -> hybrid core', async () => {
    const mod = await import('../lib/proofEngine.js');
    const computeNextNicheMeter = mod.computeNextNicheMeter as unknown as (args: {
      prev?: unknown;
      mode?: string;
      verdictTier?: string;
      nowIso?: string;
    }) => { score: number; level: string; checks: number; physical: boolean; digital: boolean; lastDate: string } | null;

    const provisional = computeNextNicheMeter({
      prev: null,
      mode: 'screenshot',
      verdictTier: 'provisional',
      nowIso: '2026-12-20T10:00:00.000Z',
    });
    expect(provisional?.score).toBe(25);
    expect(provisional?.level).toBe('low');

    const day1 = computeNextNicheMeter({
      prev: provisional,
      mode: 'camera',
      verdictTier: 'verified',
      nowIso: '2026-12-21T10:00:00.000Z',
    });
    expect(day1?.score).toBeGreaterThanOrEqual(50);
    expect(day1?.level).toBe('mid');

    const day2 = computeNextNicheMeter({
      prev: day1,
      mode: 'camera',
      verdictTier: 'verified',
      nowIso: '2026-12-22T10:00:00.000Z',
    });
    const day3 = computeNextNicheMeter({
      prev: day2,
      mode: 'camera',
      verdictTier: 'verified',
      nowIso: '2026-12-23T10:00:00.000Z',
    });
    expect(day3?.score).toBeGreaterThanOrEqual(70);
    expect(day3?.level).toBe('high');

    const hybridCore = computeNextNicheMeter({
      prev: day3,
      mode: 'digital_api',
      verdictTier: 'verified',
      nowIso: '2026-12-24T10:00:00.000Z',
    });
    expect(hybridCore?.score).toBeGreaterThanOrEqual(90);
    expect(hybridCore?.level).toBe('core');

    // Flagged checks never increase or wipe an earned meter
    const afterFlag = computeNextNicheMeter({
      prev: hybridCore,
      mode: 'camera',
      verdictTier: 'flagged',
      nowIso: '2026-12-25T10:00:00.000Z',
    });
    expect(afterFlag?.score).toBe(hybridCore?.score);
  });

  it('normalizes handles, builds deterministic pair IDs, and enforces DM privacy policies', async () => {
    const { normalizeHandle, makePairId, canSendDm } = await import('../lib/socialUtils.js');

    expect(normalizeHandle('@Azzy_Dev!!', 'abc123')).toBe('azzy_dev');
    expect(normalizeHandle('x', '99ff')).toBe('rider_99ff');
    expect(makePairId('u_b', 'u_a')).toBe('u_a__u_b');
    expect(makePairId('u_a', 'u_a')).toBe('');

    const verifiedSender = { verifiedMajors: { interests: 'verified' } };
    const verifiedPeer = { verifiedMajors: { interests: 'core' } };
    const unverifiedSender = { verifiedMajors: {} };

    expect(
      canSendDm({
        senderProfile: unverifiedSender,
        recipientProfile: verifiedPeer,
        recipientPolicy: 'friends_or_verified',
        relationshipStatus: 'none',
      }).ok
    ).toBe(false);

    expect(
      canSendDm({
        senderProfile: verifiedSender,
        recipientProfile: verifiedPeer,
        recipientPolicy: 'friends_or_verified',
        relationshipStatus: 'none',
      }).ok
    ).toBe(true);

    expect(
      canSendDm({
        senderProfile: verifiedSender,
        recipientProfile: verifiedPeer,
        recipientPolicy: 'friends_only',
        relationshipStatus: 'none',
      }).ok
    ).toBe(false);

    expect(
      canSendDm({
        senderProfile: verifiedSender,
        recipientProfile: verifiedPeer,
        recipientPolicy: 'everyone',
        relationshipStatus: 'blocked',
      }).ok
    ).toBe(false);
  });
});

