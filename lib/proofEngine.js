import crypto from 'node:crypto';

export const TRUST_TIERS = ['lobby', 'newcomer', 'provisional', 'verified', 'core', 'flagged'];

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * Compute Hamming distance between two equal-length hex dHash strings.
 */
export function hammingHex(a = '', b = '') {
  if (!a || !b || a.length !== b.length) return 64;
  let dist = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    if (Number.isNaN(x)) return 64;
    dist += ((x & 1) + ((x >> 1) & 1) + ((x >> 2) & 1) + ((x >> 3) & 1));
  }
  return dist;
}

/**
 * Compute a deterministic 64-bit difference hash (dHash) from an 8x9 (or larger square) luminance sample.
 * Falls back to a SHA-256 prefix if no sample grid is supplied.
 */
export function computePerceptualHash({ luminanceGrid, rawBytesHex = '' }) {
  if (Array.isArray(luminanceGrid) && luminanceGrid.length >= 81) {
    const bits = [];
    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        const left = Number(luminanceGrid[y * 9 + x]) || 0;
        const right = Number(luminanceGrid[y * 9 + x + 1]) || 0;
        bits.push(left >= right ? 1 : 0);
      }
    }
    let hex = '';
    for (let i = 0; i < 64; i += 4) {
      hex += ((bits[i] << 3) | (bits[i + 1] << 2) | (bits[i + 2] << 1) | bits[i + 3]).toString(16);
    }
    return hex;
  }
  return crypto.createHash('sha256').update(String(rawBytesHex)).digest('hex').slice(0, 16);
}

/**
 * Analyze a client-sampled grayscale grid (e.g. 16x16 or 32x32) for glare, flatness, or moire-like striping.
 * Returns normalized integrity features in [0, 1].
 */
export function analyzeLuminanceGrid(grid = []) {
  if (!Array.isArray(grid) || grid.length < 64) {
    return { valid: false, glareRatio: 0, darkRatio: 0, variance: 0, highFreqRatio: 0 };
  }
  const n = grid.length;
  let sum = 0;
  let glareCount = 0;
  let darkCount = 0;

  for (let i = 0; i < n; i += 1) {
    const v = Math.max(0, Math.min(255, Number(grid[i]) || 0));
    sum += v;
    if (v >= 246) glareCount += 1;
    if (v <= 12) darkCount += 1;
  }
  const mean = sum / n;
  let sq = 0;
  let sharpFlips = 0;
  const side = Math.max(8, Math.floor(Math.sqrt(n)));

  for (let i = 0; i < n; i += 1) {
    const v = Math.max(0, Math.min(255, Number(grid[i]) || 0));
    sq += (v - mean) ** 2;
    const x = i % side;
    if (x > 0 && x < side - 1) {
      const prev = Number(grid[i - 1]) || 0;
      const next = Number(grid[i + 1]) || 0;
      const d1 = v - prev;
      const d2 = next - v;
      if (Math.abs(d1) > 28 && Math.abs(d2) > 28 && d1 * d2 < 0) {
        sharpFlips += 1;
      }
    }
  }
  const variance = Math.sqrt(sq / n) / 128; // normalized ~0..1
  return {
    valid: true,
    glareRatio: glareCount / n,
    darkRatio: darkCount / n,
    variance: Math.min(1, variance),
    highFreqRatio: Math.min(1, sharpFlips / Math.max(1, n * 0.35)),
  };
}

function sigmoid(z) {
  return 1 / (1 + Math.exp(-z));
}

/**
 * Calibrated lightweight meta-scorer for Horsey proof verification.
 * Separates genuine day-1 Newcomers from Flagged spoof/duplicate/glare signals.
 * Never outputs raw technical jargon to end users.
 */
export function evaluateProof({
  mode = 'camera',
  mimeType = 'image/jpeg',
  byteSize = 0,
  luminanceGrid = [],
  dHash = '',
  existingHashes = [],
  livenessDelta = 0,
  digitalTelemetry = null,
  isNewcomerProfile = false,
  currentStreakDays = 0,
}) {
  const reasons = [];
  const safeMode = ['camera', 'screenshot', 'digital_api', 'android_usage'].includes(mode)
    ? mode
    : 'camera';

  // Check duplicate perceptual hashes across prior proofs
  const resolvedHash = dHash || computePerceptualHash({ luminanceGrid });
  let minHamming = 64;
  if (resolvedHash && Array.isArray(existingHashes)) {
    for (const h of existingHashes) {
      const d = hammingHex(resolvedHash, h);
      if (d < minHamming) minHamming = d;
    }
  }
  const isDuplicate = minHamming <= 4 && resolvedHash.length === 16;

  // Digital API / Scoped Android Usage path
  if (safeMode === 'digital_api' || safeMode === 'android_usage') {
    const activeDays = Math.max(0, Number(digitalTelemetry?.activeDays) || 0);
    const totalCount = Math.max(0, Number(digitalTelemetry?.totalCount) || 0);
    const verifiedHandle = Boolean(digitalTelemetry?.verifiedHandle);
    const accountAgeDays = Math.max(0, Number(digitalTelemetry?.accountAgeDays) || 0);

    // Calibrated logit score
    const logit =
      -0.8 +
      (verifiedHandle ? 1.8 : 0) +
      Math.min(1.4, activeDays / 10) +
      Math.min(0.9, totalCount / 25) +
      Math.min(0.6, accountAgeDays / 90);
    const confidence = Math.round(sigmoid(logit) * 100);

    if (!verifiedHandle && activeDays === 0) {
      return {
        verdictTier: 'provisional',
        confidence: Math.min(58, confidence),
        reasons: ['Could not confirm activity history yet — try linking a public handle or snapping a live check-in.'],
        pHash: resolvedHash,
        isDuplicate: false,
        rawPurgeAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
      };
    }

    if (accountAgeDays < 14 && activeDays < 3 && totalCount < 5) {
      reasons.push('Looks genuine and early in the journey — welcomed as a Newcomer.');
      return {
        verdictTier: 'newcomer',
        confidence: Math.max(62, confidence),
        reasons,
        pHash: resolvedHash,
        isDuplicate: false,
        rawPurgeAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
      };
    }

    reasons.push(
      safeMode === 'android_usage'
        ? 'Allowlisted app usage looks steady over multiple days.'
        : 'Linked account history shows organic activity over time.'
    );
    const nextTier = currentStreakDays >= 14 && confidence >= 85 ? 'core' : 'verified';
    return {
      verdictTier: nextTier,
      confidence,
      reasons,
      pHash: resolvedHash,
      isDuplicate: false,
      rawPurgeAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
    };
  }

  // Image paths: camera & selective screenshot
  const mimeOk = ALLOWED_IMAGE_MIMES.has(mimeType);
  const sizeOk = byteSize >= 8_000 && byteSize <= 8_000_000;
  const img = analyzeLuminanceGrid(luminanceGrid);

  if (isDuplicate) {
    return {
      verdictTier: 'flagged',
      confidence: 18,
      reasons: ['This capture closely matches an earlier upload — try taking a fresh live angle or appeal if it is yours.'],
      pHash: resolvedHash,
      isDuplicate: true,
      rawPurgeAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
    };
  }

  if (!mimeOk || !sizeOk) {
    return {
      verdictTier: 'flagged',
      confidence: 24,
      reasons: ['Image format or file size looks unusual — try snapping directly with the camera or uploading a standard JPEG/PNG.'],
      pHash: resolvedHash,
      isDuplicate: false,
      rawPurgeAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
    };
  }

  // Glare / flat / screen-of-screen check
  const hasScreenGlare = img.valid && (img.glareRatio > 0.32 || img.highFreqRatio > 0.58);
  const tooDark = img.valid && img.darkRatio > 0.72;
  const tooFlat = img.valid && img.variance < 0.08;

  if (tooDark) {
    return {
      verdictTier: 'flagged',
      confidence: 35,
      reasons: ['Frame is very dark — step into softer light and re-capture in one tap.'],
      pHash: resolvedHash,
      isDuplicate: false,
      rawPurgeAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
    };
  }

  if (tooFlat) {
    return {
      verdictTier: 'flagged',
      confidence: 30,
      reasons: ['Frame looks mostly blank or heavily covered — show your item or space clearly and retry.'],
      pHash: resolvedHash,
      isDuplicate: false,
      rawPurgeAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
    };
  }

  if (hasScreenGlare && safeMode === 'camera') {
    return {
      verdictTier: 'flagged',
      confidence: 41,
      reasons: ['Screen glare or repeating monitor texture spotted — tilt slightly away from bright glass and retry.'],
      pHash: resolvedHash,
      isDuplicate: false,
      rawPurgeAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
    };
  }

  // Selective screenshots cap cleanly at Provisional (per design rule)
  if (safeMode === 'screenshot') {
    const score = Math.round(sigmoid(0.4 + (img.valid ? img.variance : 0.4)) * 100);
    return {
      verdictTier: 'provisional',
      confidence: Math.min(72, score),
      reasons: ['Selective screenshot checked and accepted as Provisional — link an account or snap a live check-in for full Verified.'],
      pHash: resolvedHash,
      isDuplicate: false,
      rawPurgeAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
    };
  }

  // Live Camera path
  const motionBonus = Math.min(1.1, Math.max(0, Number(livenessDelta) || 0) * 6);
  const logit = 0.75 + (img.valid ? img.variance * 0.9 : 0.35) + motionBonus;
  const confidence = Math.round(sigmoid(logit) * 100);

  if (isNewcomerProfile && currentStreakDays < 2) {
    return {
      verdictTier: 'newcomer',
      confidence: Math.max(68, confidence),
      reasons: ['Fresh live capture looks real — welcomed as a Day-1 Newcomer while your streak builds.'],
      pHash: resolvedHash,
      isDuplicate: false,
      rawPurgeAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
    };
  }

  const nextTier = currentStreakDays >= 13 && confidence >= 82 ? 'core' : 'verified';
  return {
    verdictTier: nextTier,
    confidence,
    reasons: [
      livenessDelta >= 0.04
        ? 'Natural lighting and live camera movement confirmed.'
        : 'Capture passed lighting, uniqueness, and freshness checks.',
      'Raw frame is kept private and scheduled to auto-purge in 7 days.',
    ],
    pHash: resolvedHash,
    isDuplicate: false,
    rawPurgeAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
  };
}

/**
 * Positive-only streak progression: quiet days never punish; valid check-ins grow smoothly.
 */
export function computeNextStreak({ currentDays = 0, lastProofIso = null, verdictTier = 'lobby' }) {
  if (verdictTier === 'flagged' || verdictTier === 'lobby') {
    return {
      streakDays: Math.max(0, currentDays),
      streakPct: Math.min(100, Math.round((Math.max(0, currentDays) / 14) * 100)),
    };
  }
  const now = Date.now();
  const lastTs = lastProofIso ? Date.parse(lastProofIso) : 0;
  const hoursSince = lastTs ? (now - lastTs) / 3600_000 : 999;

  const nextDays = hoursSince >= 16 ? Math.max(1, currentDays + 1) : Math.max(1, currentDays);
  const nextPct = Math.min(100, Math.round((nextDays / 14) * 100));
  return { streakDays: nextDays, streakPct: nextPct };
}
