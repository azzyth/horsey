import crypto from 'node:crypto';

export const TRUST_TIERS = ['lobby', 'newcomer', 'provisional', 'verified', 'core', 'flagged'];

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const BIO_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Create a single-use verification challenge (60s for live camera, 10m for bio-code edits).
 */
export function makeChallenge({ ownerId, serverId, mode = 'camera', nowMs = Date.now() }) {
  const safeMode = mode === 'digital_api' ? 'digital_api' : 'camera';
  const dirByte = crypto.randomBytes(1)[0];
  const direction = dirByte % 2 === 0 ? 'left' : 'right';
  const codeBytes = crypto.randomBytes(4);
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += BIO_ALPHABET[codeBytes[i] % BIO_ALPHABET.length];
  }
  const ttlMs = safeMode === 'digital_api' ? 10 * 60_000 : 60_000;
  return {
    ownerId: String(ownerId),
    serverId: String(serverId),
    mode: safeMode,
    direction,
    bioCode: `horsey-${suffix}`,
    used: false,
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + ttlMs).toISOString(),
  };
}

/**
 * Validate 1s live pan direction + optional phone gyroscope delta.
 * Gentle thresholds keep it fast and forgiving under dim webcams while blocking static photos.
 */
export function validateDirectionalPan({
  direction = 'left',
  panShiftX = 0,
  gyroDeltaGamma = 0,
  hasGyro = false,
  livenessDelta = 0,
}) {
  const shift = Number(panShiftX) || 0;
  const gyro = Math.abs(Number(gyroDeltaGamma) || 0);
  const delta = Math.max(0, Number(livenessDelta) || 0);
  const minShift = 0.015;
  const movedRightWay = direction === 'right' ? shift >= minShift : shift <= -minShift;

  if (!movedRightWay && delta < 0.035) {
    return {
      ok: false,
      reason: `Nudge the camera slightly ${direction} so it catches live movement and retry.`,
    };
  }
  // On phones reporting gyro events, require physical tilt so flat still screens can't pass.
  if (hasGyro && gyro < 2.0) {
    return {
      ok: false,
      reason: `Tilt your phone gently ${direction} during the 1-second check and retry.`,
    };
  }
  return { ok: true, reason: '' };
}

/**
 * Compute Hamming distance between two equal-length hex dHash strings.
 */
export function hammingHex(a = '', b = '') {
  if (!a || !b || a.length !== b.length) return 64;
  let dist = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    if (Number.isNaN(x)) return 64;
    dist += (x & 1) + ((x >> 1) & 1) + ((x >> 2) & 1) + ((x >> 3) & 1);
  }
  return dist;
}

/**
 * Compute a deterministic 64-bit difference hash (dHash) from an 8x9 (or larger square) luminance sample.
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
 * Analyze a client-sampled grayscale grid (e.g. 16x16) for glare, flatness, or moire-like striping.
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
  const variance = Math.sqrt(sq / n) / 128;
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

function purgeIso() {
  return new Date(Date.now() + 7 * 86400_000).toISOString();
}

/**
 * Calibrated lightweight meta-scorer for Horsey 0.20v proof verification.
 */
export function evaluateProof({
  mode = 'camera',
  mimeType = 'image/jpeg',
  byteSize = 0,
  luminanceGrid = [],
  dHash = '',
  existingHashes = [],
  livenessDelta = 0,
  challengeDirection = '',
  panShiftX = 0,
  gyroDeltaGamma = 0,
  hasGyro = false,
  bioCodeMatched = true,
  isGalleryUpload = false,
  digitalTelemetry = null,
  isNewcomerProfile = false,
  currentStreakDays = 0,
}) {
  const safeMode = isGalleryUpload
    ? 'screenshot'
    : ['camera', 'screenshot', 'digital_api', 'android_usage'].includes(mode)
      ? mode
      : 'camera';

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

    const logit =
      -0.8 +
      (verifiedHandle ? 1.8 : 0) +
      Math.min(1.4, activeDays / 10) +
      Math.min(0.9, totalCount / 25) +
      Math.min(0.6, accountAgeDays / 90);
    const confidence = Math.round(sigmoid(logit) * 100);

    if (safeMode === 'digital_api' && verifiedHandle && !bioCodeMatched) {
      return {
        verdictTier: 'provisional',
        confidence: Math.min(60, confidence),
        reasons: ['Handle found, but we did not see the short horsey code in your bio yet. Paste it in, tap Verify, then delete it right after.'],
        pHash: resolvedHash,
        isDuplicate: false,
        rawPurgeAt: purgeIso(),
      };
    }

    if (!verifiedHandle && activeDays === 0) {
      return {
        verdictTier: 'provisional',
        confidence: Math.min(58, confidence),
        reasons: ['Could not confirm activity history yet — link a public handle with your bio code or try the 1-second live camera check.'],
        pHash: resolvedHash,
        isDuplicate: false,
        rawPurgeAt: purgeIso(),
      };
    }

    if (accountAgeDays < 14 && activeDays < 3 && totalCount < 5) {
      return {
        verdictTier: 'newcomer',
        confidence: Math.max(62, confidence),
        reasons: ['Ownership confirmed and early in the journey — welcomed as a Newcomer.'],
        pHash: resolvedHash,
        isDuplicate: false,
        rawPurgeAt: purgeIso(),
      };
    }

    return {
      verdictTier: currentStreakDays >= 14 && confidence >= 85 ? 'core' : 'verified',
      confidence,
      reasons: [
        safeMode === 'android_usage'
          ? 'Allowlisted app usage looks steady over multiple days.'
          : 'Bio code matched and account history shows organic activity over time.',
      ],
      pHash: resolvedHash,
      isDuplicate: false,
      rawPurgeAt: purgeIso(),
    };
  }

  // Image paths: live camera & gallery/screenshot
  const mimeOk = ALLOWED_IMAGE_MIMES.has(mimeType);
  const sizeOk = byteSize >= 8_000 && byteSize <= 8_000_000;
  const img = analyzeLuminanceGrid(luminanceGrid);

  if (isDuplicate) {
    return {
      verdictTier: 'flagged',
      confidence: 18,
      reasons: ['This capture closely matches an earlier upload — try a fresh live check or appeal if it is yours.'],
      pHash: resolvedHash,
      isDuplicate: true,
      rawPurgeAt: purgeIso(),
    };
  }

  if (!mimeOk || !sizeOk) {
    return {
      verdictTier: 'flagged',
      confidence: 24,
      reasons: ['Image format or file size looks unusual — use the live camera check or upload a standard JPEG/PNG.'],
      pHash: resolvedHash,
      isDuplicate: false,
      rawPurgeAt: purgeIso(),
    };
  }

  const hasScreenGlare = img.valid && (img.glareRatio > 0.32 || img.highFreqRatio > 0.58);
  const tooDark = img.valid && img.darkRatio > 0.72;
  const tooFlat = img.valid && img.variance < 0.08;

  if (tooDark) {
    return {
      verdictTier: 'flagged',
      confidence: 35,
      reasons: ['Frame is very dark — step into softer light and retry.'],
      pHash: resolvedHash,
      isDuplicate: false,
      rawPurgeAt: purgeIso(),
    };
  }

  if (tooFlat) {
    return {
      verdictTier: 'flagged',
      confidence: 30,
      reasons: ['Frame looks mostly blank or covered — show your item clearly and retry.'],
      pHash: resolvedHash,
      isDuplicate: false,
      rawPurgeAt: purgeIso(),
    };
  }

  if (hasScreenGlare && safeMode === 'camera') {
    return {
      verdictTier: 'flagged',
      confidence: 41,
      reasons: ['Screen glare or repeating monitor texture spotted — tilt slightly away from bright glass and retry.'],
      pHash: resolvedHash,
      isDuplicate: false,
      rawPurgeAt: purgeIso(),
    };
  }

  // Gallery uploads & selective screenshots ALWAYS cap at Provisional
  if (safeMode === 'screenshot') {
    const score = Math.round(sigmoid(0.4 + (img.valid ? img.variance : 0.4)) * 100);
    return {
      verdictTier: 'provisional',
      confidence: Math.min(72, score),
      reasons: [
        isGalleryUpload
          ? 'Gallery photo accepted as Provisional — use the 1-second live camera nudge or a bio-verified account for full Verified.'
          : 'Selective screenshot checked and accepted as Provisional — link a bio-verified account or try the live camera check for full Verified.',
      ],
      pHash: resolvedHash,
      isDuplicate: false,
      rawPurgeAt: purgeIso(),
    };
  }

  // Live Camera path: verify directional pan (+ optional gyro sync)
  if (challengeDirection) {
    const panCheck = validateDirectionalPan({
      direction: challengeDirection,
      panShiftX,
      gyroDeltaGamma,
      hasGyro,
      livenessDelta,
    });
    if (!panCheck.ok) {
      return {
        verdictTier: 'flagged',
        confidence: 38,
        reasons: [panCheck.reason],
        pHash: resolvedHash,
        isDuplicate: false,
        rawPurgeAt: purgeIso(),
      };
    }
  }

  const gyroBonus = hasGyro && Math.abs(Number(gyroDeltaGamma) || 0) >= 2 ? 0.5 : 0;
  const motionBonus = Math.min(1.1, Math.max(0, Number(livenessDelta) || 0) * 6);
  const logit = 0.75 + (img.valid ? img.variance * 0.9 : 0.35) + motionBonus + gyroBonus;
  const confidence = Math.round(sigmoid(logit) * 100);

  if (isNewcomerProfile && currentStreakDays < 2) {
    return {
      verdictTier: 'newcomer',
      confidence: Math.max(70, confidence),
      reasons: ['Live 1-second nudge confirmed — welcomed as a Day-1 Newcomer while your streak builds.'],
      pHash: resolvedHash,
      isDuplicate: false,
      rawPurgeAt: purgeIso(),
    };
  }

  const nextTier = currentStreakDays >= 13 && confidence >= 82 ? 'core' : 'verified';
  return {
    verdictTier: nextTier,
    confidence,
    reasons: [
      hasGyro && Math.abs(Number(gyroDeltaGamma) || 0) >= 2
        ? 'Live nudge and phone motion matched cleanly.'
        : 'Live directional nudge passed lighting and uniqueness checks.',
      'No raw video is stored; proof metadata auto-purges in 7 days.',
    ],
    pHash: resolvedHash,
    isDuplicate: false,
    rawPurgeAt: purgeIso(),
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

export function nicheMeterLevel(score = 0) {
  const n = Math.max(0, Math.min(100, Number(score) || 0));
  if (n >= 90) return 'core';
  if (n >= 70) return 'high';
  if (n >= 40) return 'mid';
  return 'low';
}

/**
 * Server-computed per-niche Anti-LARP Meter (0-100, higher = more verified; no decay in 0.40v).
 * - Gallery / provisional caps at 25 (Low).
 * - First real live camera or bio-code API check jumps to ~50 (Mid).
 * - Repeat distinct-day checks climb +14/day up to 88 (High).
 * - Combining physical (camera) + digital proof unlocks +12 hybrid bonus up to 100 (Core).
 */
export function computeNextNicheMeter({
  prev = null,
  mode = 'camera',
  verdictTier = 'lobby',
  nowIso = new Date().toISOString(),
}) {
  if (verdictTier === 'flagged' || verdictTier === 'lobby') {
    return prev || null;
  }

  const prevScore = Math.max(0, Math.min(100, Number(prev?.score) || 0));
  const prevChecks = Math.max(0, Number(prev?.checks) || 0);
  const prevPhysical = Boolean(prev?.physical);
  const prevDigital = Boolean(prev?.digital);
  const today = String(nowIso || new Date().toISOString()).slice(0, 10);

  if (verdictTier === 'provisional') {
    const score = Math.max(prevScore, 25);
    return {
      score,
      level: nicheMeterLevel(score),
      checks: Math.max(1, prevChecks),
      physical: prevPhysical,
      digital: prevDigital,
      lastDate: prev?.lastDate || today,
    };
  }

  const physical = prevPhysical || mode === 'camera';
  const digital = prevDigital || mode === 'digital_api' || mode === 'android_usage';
  const isNewDay = !prev?.lastDate || prev.lastDate !== today;
  const checks = Math.max(1, prevChecks + (isNewDay ? 1 : 0));

  const base = verdictTier === 'newcomer' ? 46 : 52;
  const repeatBonus = Math.max(0, checks - 1) * 14;
  const singleModalityScore = Math.min(88, base + repeatBonus);
  const hybridBonus = physical && digital ? 12 : 0;
  const score = Math.min(100, Math.max(prevScore, singleModalityScore + hybridBonus));

  return {
    score,
    level: nicheMeterLevel(score),
    checks,
    physical,
    digital,
    lastDate: today,
  };
}

