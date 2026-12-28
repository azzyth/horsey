import { describe, expect, it } from 'vitest';
import {
  analyzeLuminanceGrid,
  computeNextStreak,
  computePerceptualHash as rawHash,
  evaluateProof as rawEvaluateProof,
  hammingHex,
} from '../lib/proofEngine.js';
import { resolveAsciiEmojiRecipe } from '../lib/asciiEmoji.js';

const computePerceptualHash = rawHash as unknown as (args: Record<string, unknown>) => string;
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

describe('proofEngine', () => {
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
    const grid = texturedGrid(7);
    const res = evaluateProof({
      mode: 'camera',
      byteSize: 220_000,
      luminanceGrid: grid,
      livenessDelta: 0.08,
      isNewcomerProfile: true,
      currentStreakDays: 0,
    });
    expect(res.verdictTier).toBe('newcomer');
    expect(res.confidence).toBeGreaterThanOrEqual(68);
  });

  it('caps selective screenshots cleanly at provisional', () => {
    const res = evaluateProof({
      mode: 'screenshot',
      byteSize: 95_000,
      luminanceGrid: texturedGrid(12),
    });
    expect(res.verdictTier).toBe('provisional');
  });

  it('flags severe glare frames with plain-language advice', () => {
    const glareGrid = Array.from({ length: 256 }, (_, i) => (i % 2 === 0 ? 252 : 120));
    const stats = analyzeLuminanceGrid(glareGrid);
    expect(stats.glareRatio).toBeGreaterThan(0.32);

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
