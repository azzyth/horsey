import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { LEGACY_STARTER_IDS, STARTER_SERVERS, SEED_MESSAGES } from './lib/seedData.js';
import { resolveAsciiEmojiRecipe } from './lib/asciiEmoji.js';
import {
  computeNextNicheMeter,
  computeNextStreak,
  evaluateProof,
  makeChallenge,
} from './lib/proofEngine.js';
import {
  ALLOWED_ACCENT_THEMES,
  ALLOWED_AVATAR_PRESETS,
  ALLOWED_BANNER_HEXES,
  ALLOWED_DENSITIES,
  ALLOWED_DM_POLICIES,
  ALLOWED_PRESENCES,
  canSendDm,
  isValidHandleFormat,
  makePairId,
  normalizeHandle,
} from './lib/socialUtils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));

if (!getApps().length) {
  initializeApp({ projectId: firebaseConfig.projectId });
}

const adminAuth = getAuth();
const db = getFirestore(firebaseConfig.firestoreDatabaseId);

const app = express();
app.use(express.json({ limit: '1mb' }));

let seedDone = false;
async function ensureSeeded() {
  if (seedDone) return;
  const jpSnap = await db.collection('servers').doc('jp').get();
  if (!jpSnap.exists || jpSnap.data()?.shortName !== 'Otaku') {
    const batch = db.batch();
    for (const oldId of LEGACY_STARTER_IDS) {
      batch.delete(db.collection('servers').doc(oldId));
    }
    for (const s of STARTER_SERVERS) {
      batch.set(db.collection('servers').doc(s.id), {
        ...s,
        createdAt: new Date().toISOString(),
      });
    }
    if (!jpSnap.exists) {
      for (const m of SEED_MESSAGES) {
        batch.set(db.collection('messages').doc(m.id), m);
      }
    }
    await batch.commit();
  }
  seedDone = true;
}

async function requireAuth(req, res) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sign in with Google to continue.' });
    return null;
  }
  const token = header.slice(7).trim();
  try {
    return await adminAuth.verifyIdToken(token);
  } catch {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return null;
  }
}

function defaultSettings(uid, now) {
  return {
    uid,
    dmPolicy: 'friends_or_verified',
    accentTheme: 'mint',
    density: 'cozy',
    backdropMotion: true,
    updatedAt: now,
  };
}

async function reserveUniqueHandle(uid, rawSeed) {
  const base = normalizeHandle(rawSeed, uid.slice(0, 6));
  const candidates = [
    base,
    `${base.slice(0, 19)}_${uid.slice(0, 4).toLowerCase()}`,
    `rider_${uid.slice(0, 8).toLowerCase()}`,
  ];
  for (const candidate of candidates) {
    const ref = db.collection('handles').doc(candidate);
    const reserved = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists && snap.data()?.uid !== uid) return false;
      tx.set(ref, { uid, handle: candidate, updatedAt: new Date().toISOString() });
      return true;
    });
    if (reserved) return candidate;
  }
  const fallback = `rider_${uid.slice(0, 12).toLowerCase()}`;
  await db.collection('handles').doc(fallback).set({ uid, handle: fallback, updatedAt: new Date().toISOString() });
  return fallback;
}

async function ensureUserBootstrap(decoded) {
  const now = new Date().toISOString();
  const userRef = db.collection('users').doc(decoded.uid);
  const settingsRef = db.collection('userSettings').doc(decoded.uid);
  const [userSnap, settingsSnap] = await Promise.all([userRef.get(), settingsRef.get()]);

  let profile = userSnap.exists ? userSnap.data() : null;
  if (!profile) {
    const displayName = (decoded.name || `rider-${decoded.uid.slice(0, 6)}`).slice(0, 64);
    const handle = await reserveUniqueHandle(decoded.uid, displayName);
    const photoURL = (decoded.picture || '').slice(0, 500);
    profile = {
      uid: decoded.uid,
      displayName,
      handle,
      photoURL,
      bio: '',
      customStatus: '',
      presence: 'online',
      avatarMode: photoURL ? 'google' : 'sprite',
      avatarKey: 'horse',
      bannerHex: '#6AD9C5',
      showStreak: true,
      pinnedNiches: [],
      trustTier: 'lobby',
      verifiedMajors: {},
      nicheMeters: {},
      streakDays: 0,
      streakPct: 0,
      joinedAt: now,
      updatedAt: now,
    };
    await userRef.set(profile);
  } else {
    const patch = {};
    if (!profile.handle) {
      patch.handle = await reserveUniqueHandle(decoded.uid, profile.displayName || decoded.name || 'rider');
    }
    if (!profile.presence) patch.presence = 'online';
    if (!profile.avatarMode) patch.avatarMode = profile.photoURL ? 'google' : 'sprite';
    if (!profile.avatarKey) patch.avatarKey = 'horse';
    if (!profile.bannerHex) patch.bannerHex = '#6AD9C5';
    if (typeof profile.showStreak !== 'boolean') patch.showStreak = true;
    if (!Array.isArray(profile.pinnedNiches)) patch.pinnedNiches = [];
    if (!profile.nicheMeters || typeof profile.nicheMeters !== 'object') patch.nicheMeters = {};
    if (!profile.verifiedMajors || typeof profile.verifiedMajors !== 'object') patch.verifiedMajors = {};
    if (Object.keys(patch).length > 0) {
      patch.updatedAt = now;
      profile = { ...profile, ...patch };
      await userRef.set(profile, { merge: true });
    }
  }

  let settings = settingsSnap.exists ? settingsSnap.data() : null;
  if (!settings) {
    settings = defaultSettings(decoded.uid, now);
    await settingsRef.set(settings);
  }
  return { profile, settings };
}

async function fetchPublicDigitalTelemetry(provider, handle, expectedBioCode = '') {
  const safeHandle = String(handle || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,39}$/.test(safeHandle)) {
    throw new Error('Enter a valid public username (letters, numbers, -, _).');
  }
  const needle = String(expectedBioCode || '').trim().toLowerCase();

  if (provider === 'github') {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(`https://api.github.com/users/${encodeURIComponent(safeHandle)}`, {
        headers: { 'User-Agent': 'horsey-app/0.31', Accept: 'application/vnd.github+json' },
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`GitHub user "${safeHandle}" was not found.`);
      const data = await res.json();
      const createdTs = Date.parse(data.created_at || '');
      const accountAgeDays = Number.isFinite(createdTs)
        ? Math.max(0, Math.floor((Date.now() - createdTs) / 86400_000))
        : 0;
      const publicRepos = Number(data.public_repos) || 0;
      const bio = String(data.bio || '').toLowerCase();
      return {
        verifiedHandle: true,
        bioCodeMatched: Boolean(needle && bio.includes(needle)),
        provider: 'github',
        handle: data.login || safeHandle,
        totalCount: publicRepos,
        accountAgeDays,
        activeDays: Math.min(30, Math.max(1, publicRepos * 2)),
        summary: `@${data.login || safeHandle} · ${publicRepos} public repos · ${accountAgeDays}d old`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  if (provider === 'anilist') {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const query = `query($name:String){User(name:$name){name about createdAt statistics{manga{chaptersRead count}anime{episodesWatched count}}}}`;
      const res = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query, variables: { name: safeHandle } }),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`AniList user "${safeHandle}" was not found.`);
      const json = await res.json();
      const user = json?.data?.User;
      if (!user) throw new Error(`AniList user "${safeHandle}" was not found.`);
      const chapters = Number(user.statistics?.manga?.chaptersRead) || 0;
      const episodes = Number(user.statistics?.anime?.episodesWatched) || 0;
      const createdAtSec = Number(user.createdAt) || 0;
      const accountAgeDays = createdAtSec
        ? Math.max(0, Math.floor((Date.now() - createdAtSec * 1000) / 86400_000))
        : 0;
      const about = String(user.about || '').toLowerCase();
      return {
        verifiedHandle: true,
        bioCodeMatched: Boolean(needle && about.includes(needle)),
        provider: 'anilist',
        handle: user.name || safeHandle,
        totalCount: chapters + episodes,
        accountAgeDays,
        activeDays: Math.min(30, Math.max(1, Math.floor((chapters + episodes) / 10))),
        summary: `@${user.name || safeHandle} · ${chapters} manga chapters · ${episodes} episodes`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Currently supported connectors: AniList and GitHub.');
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'horsey', version: '0.40v', database: firebaseConfig.firestoreDatabaseId });
});

app.get('/api/bootstrap', async (_req, res) => {
  try {
    await ensureSeeded();
    const validIds = new Set(STARTER_SERVERS.map((s) => s.id));
    const [serversSnap, messagesSnap] = await Promise.all([
      db.collection('servers').get(),
      db.collection('messages').orderBy('createdAt', 'desc').limit(80).get(),
    ]);
    const servers = serversSnap.docs.map((d) => d.data()).filter((s) => validIds.has(s.id));
    const order = new Map(STARTER_SERVERS.map((s, i) => [s.id, i]));
    servers.sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));

    const lobbyMessages = messagesSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((m) => validIds.has(m.serverId))
      .sort((a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || ''));

    res.json({ ok: true, version: '0.40v', servers, lobbyMessages });
  } catch (err) {
    console.error('bootstrap failed:', err);
    res.status(500).json({ error: 'Could not load boards right now.' });
  }
});

// Zero-cost preview endpoint for v2 custom niche -> ASCII-art emoji sprite generation
app.post('/api/ascii-icon', (req, res) => {
  const { name = '', emoji = '', density = 'fine' } = req.body || {};
  const recipe = resolveAsciiEmojiRecipe({ name, emoji, density });
  res.json({ ok: true, recipe });
});

// Server-stamped message posting so users can never spoof Verified/Core badges
app.post('/api/messages', async (req, res) => {
  const decoded = await requireAuth(req, res);
  if (!decoded) return;

  try {
    await ensureSeeded();
    const { serverId = 'interests', channelId = 'lobby', tag = '', text = '' } = req.body || {};
    const cleanText = String(text).trim();
    if (!cleanText || cleanText.length > 1000) {
      res.status(400).json({ error: 'Write between 1 and 1000 characters.' });
      return;
    }

    const serverDoc = await db.collection('servers').doc(String(serverId)).get();
    if (!serverDoc.exists) {
      res.status(404).json({ error: 'Board category not found.' });
      return;
    }
    const server = serverDoc.data();
    const channel = (server.channels || []).find((c) => c.id === channelId);
    if (!channel) {
      res.status(404).json({ error: 'Board not found.' });
      return;
    }

    const now = new Date().toISOString();
    const { profile } = await ensureUserBootstrap(decoded);

    const majorTier = (profile.verifiedMajors && profile.verifiedMajors[server.id]) || 'lobby';
    const allowedVerified = new Set(['newcomer', 'verified', 'core']);
    if (channel.verifiedOnly && !allowedVerified.has(majorTier)) {
      res.status(403).json({
        error: `Verify once in ${server.name} to post in ${channel.code || channel.name} and every board under it.`,
      });
      return;
    }

    const cleanTag = String(tag || '')
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '')
      .slice(0, 24);
    const allowedTags = Array.isArray(channel.tags) ? channel.tags : [];
    const safeTag = cleanTag && (allowedTags.length === 0 || allowedTags.includes(cleanTag)) ? cleanTag : '';

    const avatarValue =
      profile.avatarMode === 'google' && profile.photoURL
        ? profile.photoURL
        : profile.avatarMode === 'emoji' && profile.avatarKey
          ? profile.avatarKey
          : `sprite:${profile.avatarKey || 'horse'}`;

    const msgData = {
      serverId: server.id,
      channelId: channel.id,
      ...(safeTag ? { tag: safeTag } : {}),
      authorId: decoded.uid,
      authorName: profile.displayName,
      authorAvatar: avatarValue,
      authorTier: majorTier,
      isVerifiedChannel: Boolean(channel.verifiedOnly),
      text: cleanText,
      createdAt: now,
    };

    const ref = await db.collection('messages').add(msgData);
    res.status(201).json({ ok: true, id: ref.id, message: { id: ref.id, ...msgData } });
  } catch (err) {
    console.error('post message failed:', err);
    res.status(500).json({ error: 'Could not post right now.' });
  }
});

// Issue single-use 60s camera / 10m digital bio-code challenge (max 5 per 10 min per user)
app.post('/api/challenge', async (req, res) => {
  const decoded = await requireAuth(req, res);
  if (!decoded) return;

  try {
    await ensureSeeded();
    const { serverId = 'interests', mode = 'camera' } = req.body || {};
    const serverSnap = await db.collection('servers').doc(String(serverId)).get();
    if (!serverSnap.exists) {
      res.status(404).json({ error: 'Community not found.' });
      return;
    }

    const windowStart = Date.now() - 10 * 60_000;
    const recentSnap = await db
      .collection('challenges')
      .where('ownerId', '==', decoded.uid)
      .select('createdAt')
      .get();
    const recentCount = recentSnap.docs.filter((d) => {
      const ts = Date.parse(d.data()?.createdAt || '');
      return Number.isFinite(ts) && ts >= windowStart;
    }).length;
    if (recentCount >= 5) {
      res.status(429).json({ error: 'Too many check-in attempts — wait a couple minutes and retry.' });
      return;
    }

    const challenge = makeChallenge({
      ownerId: decoded.uid,
      serverId: String(serverId),
      mode: mode === 'digital_api' ? 'digital_api' : 'camera',
    });
    const ref = await db.collection('challenges').add(challenge);
    res.status(201).json({
      ok: true,
      challenge: {
        id: ref.id,
        mode: challenge.mode,
        direction: challenge.direction,
        bioCode: challenge.bioCode,
        expiresAt: challenge.expiresAt,
      },
    });
  } catch (err) {
    console.error('challenge create failed:', err);
    res.status(500).json({ error: 'Could not prepare a live check right now.' });
  }
});

// Anti-LARP proof verification (private vault; never stores raw image bytes publicly)
app.post('/api/verify-proof', async (req, res) => {
  const decoded = await requireAuth(req, res);
  if (!decoded) return;

  try {
    await ensureSeeded();
    const {
      serverId = 'interests',
      nicheTag = '',
      mode = 'camera',
      challengeId = '',
      isGalleryUpload = false,
      mimeType = 'image/jpeg',
      byteSize = 0,
      luminanceGrid = [],
      livenessDelta = 0,
      panShiftX = 0,
      gyroDeltaGamma = 0,
      hasGyro = false,
      provider = '',
      handle = '',
      isNewcomerSelfReport = false,
      usageStats = null,
    } = req.body || {};

    const forcedGallery = Boolean(isGalleryUpload) || mode === 'screenshot';
    const effectiveMode = forcedGallery ? 'screenshot' : mode;

    const serverSnap = await db.collection('servers').doc(String(serverId)).get();
    if (!serverSnap.exists) {
      res.status(404).json({ error: 'Community not found.' });
      return;
    }
    const serverData = serverSnap.data();

    // Resolve optional niche tag against this category's verified board tags
    const categoryTags = [];
    for (const ch of serverData.channels || []) {
      if (ch.verifiedOnly && Array.isArray(ch.tags)) {
        for (const t of ch.tags) {
          if (!categoryTags.includes(t)) categoryTags.push(t);
        }
      }
    }
    const cleanNiche = String(nicheTag || '')
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '')
      .slice(0, 24);
    const resolvedNiche =
      cleanNiche && categoryTags.includes(cleanNiche)
        ? cleanNiche
        : categoryTags[0] || String(serverId);

    // Consume single-use camera nonce atomically; digital_api burns once bio code matches
    let activeChallenge = null;
    if (effectiveMode === 'camera') {
      if (!challengeId) {
        res.status(400).json({ error: 'Start a fresh 1-second live camera check to verify.' });
        return;
      }
      const chRef = db.collection('challenges').doc(String(challengeId));
      const txResult = await db.runTransaction(async (tx) => {
        const snap = await tx.get(chRef);
        if (!snap.exists) return { error: 'Live check not found — start a fresh one.' };
        const ch = snap.data();
        if (ch.ownerId !== decoded.uid || ch.serverId !== String(serverId) || ch.mode !== 'camera') {
          return { error: 'Live check does not match this account.' };
        }
        if (ch.used) return { error: 'This live check was already used — tap Open Camera again.' };
        if (Date.parse(ch.expiresAt || '') < Date.now()) {
          tx.update(chRef, { used: true });
          return { error: 'Live check expired after 60s — tap Open Camera for a fresh arrow.' };
        }
        tx.update(chRef, { used: true });
        return { challenge: ch };
      });
      if (txResult.error) {
        res.status(400).json({ error: txResult.error });
        return;
      }
      activeChallenge = txResult.challenge;
    } else if (effectiveMode === 'digital_api') {
      if (!challengeId) {
        res.status(400).json({ error: 'Request a fresh bio code first.' });
        return;
      }
      const chSnap = await db.collection('challenges').doc(String(challengeId)).get();
      if (!chSnap.exists) {
        res.status(400).json({ error: 'Bio code not found — reopen Digital tab.' });
        return;
      }
      const ch = chSnap.data();
      if (
        ch.ownerId !== decoded.uid ||
        ch.serverId !== String(serverId) ||
        ch.mode !== 'digital_api' ||
        ch.used ||
        Date.parse(ch.expiresAt || '') < Date.now()
      ) {
        res.status(400).json({ error: 'Bio code expired or invalid for this community — reopen Digital tab for a fresh one.' });
        return;
      }
      activeChallenge = ch;
    }

    const userRef = db.collection('users').doc(decoded.uid);
    const now = new Date().toISOString();
    const { profile } = await ensureUserBootstrap(decoded);

    // Fetch recent perceptual hashes for duplicate checking (private server-side only)
    const recentProofsSnap = await db
      .collection('proofs')
      .orderBy('createdAt', 'desc')
      .limit(80)
      .get();
    const existingHashes = recentProofsSnap.docs
      .map((d) => d.data()?.pHash)
      .filter((h) => typeof h === 'string' && h.length === 16);

    let digitalTelemetry = null;
    if (effectiveMode === 'digital_api') {
      try {
        digitalTelemetry = await fetchPublicDigitalTelemetry(provider, handle, activeChallenge.bioCode);
        if (digitalTelemetry.bioCodeMatched) {
          const chRef = db.collection('challenges').doc(String(challengeId));
          const burned = await db.runTransaction(async (tx) => {
            const fresh = await tx.get(chRef);
            if (!fresh.exists || fresh.data()?.used) return false;
            tx.update(chRef, { used: true });
            return true;
          });
          if (!burned) {
            res.status(400).json({ error: 'Bio code was already used — reopen Digital tab for a fresh one.' });
            return;
          }
        }
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Could not verify handle.' });
        return;
      }
    } else if (effectiveMode === 'android_usage' && usageStats && typeof usageStats === 'object') {
      digitalTelemetry = {
        verifiedHandle: Number(usageStats.allowlistedMinutes) >= 15,
        bioCodeMatched: true,
        activeDays: Math.min(30, Number(usageStats.activeDays) || 0),
        totalCount: Math.min(200, Math.floor((Number(usageStats.allowlistedMinutes) || 0) / 10)),
        accountAgeDays: Math.min(365, Number(usageStats.activeDays) || 0),
      };
    }

    const result = evaluateProof({
      mode: effectiveMode,
      isGalleryUpload: forcedGallery,
      mimeType,
      byteSize: Number(byteSize) || 0,
      luminanceGrid: Array.isArray(luminanceGrid) ? luminanceGrid.slice(0, 1024) : [],
      livenessDelta: Number(livenessDelta) || 0,
      challengeDirection: effectiveMode === 'camera' ? activeChallenge?.direction || '' : '',
      panShiftX: Number(panShiftX) || 0,
      gyroDeltaGamma: Number(gyroDeltaGamma) || 0,
      hasGyro: Boolean(hasGyro),
      bioCodeMatched: effectiveMode === 'digital_api' ? Boolean(digitalTelemetry?.bioCodeMatched) : true,
      existingHashes,
      digitalTelemetry,
      isNewcomerProfile: Boolean(isNewcomerSelfReport) && (profile.streakDays || 0) < 2,
      currentStreakDays: Number(profile.streakDays) || 0,
    });

    const safeProofMode = ['camera', 'screenshot', 'digital_api', 'android_usage'].includes(effectiveMode)
      ? effectiveMode
      : 'screenshot';

    const proofRecord = {
      ownerId: decoded.uid,
      serverId: String(serverId),
      nicheTag: resolvedNiche,
      mode: safeProofMode,
      verdictTier: result.verdictTier,
      confidence: result.confidence,
      reasons: result.reasons.slice(0, 6),
      pHash: result.pHash,
      showcased: false,
      rawPurgeAt: result.rawPurgeAt,
      createdAt: now,
    };
    const proofRef = await db.collection('proofs').add(proofRecord);

    // Update user's tier, streak, and per-niche Anti-LARP Meter (server-only)
    const { streakDays, streakPct } = computeNextStreak({
      currentDays: Number(profile.streakDays) || 0,
      lastProofIso: profile.lastProofAt || null,
      verdictTier: result.verdictTier,
    });

    const rank = { lobby: 0, flagged: 0, provisional: 1, newcomer: 2, verified: 3, core: 4 };
    const prevMajors =
      profile.verifiedMajors && typeof profile.verifiedMajors === 'object'
        ? { ...profile.verifiedMajors }
        : {};
    const currentMajorTier = prevMajors[String(serverId)] || 'lobby';
    const nextMajorTier =
      result.verdictTier === 'flagged'
        ? currentMajorTier === 'verified' || currentMajorTier === 'core'
          ? currentMajorTier
          : 'flagged'
        : (rank[result.verdictTier] ?? 0) >= (rank[currentMajorTier] ?? 0)
          ? result.verdictTier
          : currentMajorTier;
    prevMajors[String(serverId)] = nextMajorTier;

    const prevMeters =
      profile.nicheMeters && typeof profile.nicheMeters === 'object'
        ? { ...profile.nicheMeters }
        : {};
    const nextMeter = computeNextNicheMeter({
      prev: prevMeters[resolvedNiche] || null,
      mode: safeProofMode,
      verdictTier: result.verdictTier,
      nowIso: now,
    });
    if (nextMeter) {
      prevMeters[resolvedNiche] = nextMeter;
    }

    let bestTier = nextMajorTier;
    for (const tierVal of Object.values(prevMajors)) {
      if ((rank[tierVal] ?? 0) > (rank[bestTier] ?? 0)) {
        bestTier = tierVal;
      }
    }

    const updatedProfile = {
      ...profile,
      trustTier: bestTier,
      verifiedMajors: prevMajors,
      nicheMeters: prevMeters,
      streakDays,
      streakPct,
      lastProofAt: result.verdictTier === 'flagged' ? profile.lastProofAt || null : now,
      updatedAt: now,
    };
    await userRef.set(updatedProfile);

    res.status(201).json({
      ok: true,
      proof: { id: proofRef.id, ...proofRecord },
      profile: updatedProfile,
      digitalSummary: digitalTelemetry?.summary || null,
    });
  } catch (err) {
    console.error('verify-proof failed:', err);
    res.status(500).json({ error: 'Verification check could not finish right now.' });
  }
});

// 1-tap human appeal route
app.post('/api/appeals', async (req, res) => {
  const decoded = await requireAuth(req, res);
  if (!decoded) return;

  try {
    const { proofId = '', serverId = 'interests', note = '' } = req.body || {};
    const cleanNote = String(note).trim().slice(0, 600);
    if (!proofId || !cleanNote) {
      res.status(400).json({ error: 'Write a short note explaining what happened.' });
      return;
    }
    const proofSnap = await db.collection('proofs').doc(String(proofId)).get();
    if (
      !proofSnap.exists ||
      proofSnap.data()?.ownerId !== decoded.uid ||
      proofSnap.data()?.serverId !== String(serverId)
    ) {
      res.status(403).json({ error: 'That check-in was not found on your account for this category.' });
      return;
    }
    const appeal = {
      ownerId: decoded.uid,
      proofId: String(proofId),
      serverId: String(serverId),
      note: cleanNote,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    const ref = await db.collection('appeals').add(appeal);
    res.status(201).json({ ok: true, id: ref.id, appeal: { id: ref.id, ...appeal } });
  } catch (err) {
    console.error('appeal failed:', err);
    res.status(500).json({ error: 'Could not send your appeal right now.' });
  }
});

// Bootstrap or fetch current user's profile (@handle reserved) & private settings
app.get('/api/me', async (req, res) => {
  const decoded = await requireAuth(req, res);
  if (!decoded) return;
  try {
    const { profile, settings } = await ensureUserBootstrap(decoded);
    res.json({ ok: true, profile, settings });
  } catch (err) {
    console.error('me bootstrap failed:', err);
    res.status(500).json({ error: 'Could not load your account right now.' });
  }
});

// Update user profile customization (with atomic unique @handle swap)
app.patch('/api/profile', async (req, res) => {
  const decoded = await requireAuth(req, res);
  if (!decoded) return;
  try {
    const { profile } = await ensureUserBootstrap(decoded);
    const body = req.body || {};
    const now = new Date().toISOString();

    const nextDisplayName =
      typeof body.displayName === 'string'
        ? body.displayName.trim().slice(0, 64)
        : profile.displayName;
    if (!nextDisplayName) {
      res.status(400).json({ error: 'Display name cannot be empty.' });
      return;
    }

    let nextHandle = profile.handle;
    if (typeof body.handle === 'string') {
      const candidate = body.handle.trim().replace(/^@+/, '').toLowerCase();
      if (!isValidHandleFormat(candidate)) {
        res.status(400).json({ error: 'Handle must be 3-24 characters using lowercase letters, numbers, or _.' });
        return;
      }
      if (candidate !== profile.handle) {
        const oldRef = profile.handle ? db.collection('handles').doc(profile.handle) : null;
        const newRef = db.collection('handles').doc(candidate);
        const swapped = await db.runTransaction(async (tx) => {
          const newSnap = await tx.get(newRef);
          if (newSnap.exists && newSnap.data()?.uid !== decoded.uid) return false;
          tx.set(newRef, { uid: decoded.uid, handle: candidate, updatedAt: now });
          if (oldRef) {
            const oldSnap = await tx.get(oldRef);
            if (oldSnap.exists && oldSnap.data()?.uid === decoded.uid) {
              tx.delete(oldRef);
            }
          }
          return true;
        });
        if (!swapped) {
          res.status(409).json({ error: `@${candidate} is already taken. Try another handle.` });
          return;
        }
        nextHandle = candidate;
      }
    }

    const nextBio = typeof body.bio === 'string' ? body.bio.trim().slice(0, 180) : profile.bio || '';
    const nextStatus =
      typeof body.customStatus === 'string'
        ? body.customStatus.trim().slice(0, 80)
        : profile.customStatus || '';
    const nextPresence = ALLOWED_PRESENCES.includes(body.presence)
      ? body.presence
      : profile.presence || 'online';
    const nextAvatarMode = ['sprite', 'emoji', 'google'].includes(body.avatarMode)
      ? body.avatarMode
      : profile.avatarMode || 'sprite';

    let nextAvatarKey = profile.avatarKey || 'horse';
    if (nextAvatarMode === 'sprite') {
      nextAvatarKey = ALLOWED_AVATAR_PRESETS.includes(body.avatarKey) ? body.avatarKey : 'horse';
    } else if (nextAvatarMode === 'emoji') {
      const rawEmoji = typeof body.avatarKey === 'string' ? body.avatarKey.trim().slice(0, 8) : '';
      nextAvatarKey = rawEmoji || '🐴';
    } else {
      nextAvatarKey = 'horse';
    }

    const nextBanner = ALLOWED_BANNER_HEXES.includes(body.bannerHex)
      ? body.bannerHex
      : profile.bannerHex || '#6AD9C5';
    const nextShowStreak =
      typeof body.showStreak === 'boolean' ? body.showStreak : profile.showStreak !== false;

    let nextPinned = Array.isArray(profile.pinnedNiches) ? profile.pinnedNiches : [];
    if (Array.isArray(body.pinnedNiches)) {
      const seen = new Set();
      nextPinned = [];
      for (const raw of body.pinnedNiches) {
        const clean = String(raw || '')
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, '')
          .slice(0, 24);
        if (clean && !seen.has(clean)) {
          seen.add(clean);
          nextPinned.push(clean);
          if (nextPinned.length >= 3) break;
        }
      }
    }

    const updatedProfile = {
      ...profile,
      displayName: nextDisplayName,
      handle: nextHandle,
      bio: nextBio,
      customStatus: nextStatus,
      presence: nextPresence,
      avatarMode: nextAvatarMode,
      avatarKey: nextAvatarKey,
      bannerHex: nextBanner,
      showStreak: nextShowStreak,
      pinnedNiches: nextPinned,
      updatedAt: now,
    };
    await db.collection('users').doc(decoded.uid).set(updatedProfile);
    res.json({ ok: true, profile: updatedProfile });
  } catch (err) {
    console.error('profile update failed:', err);
    res.status(500).json({ error: 'Could not save profile right now.' });
  }
});

// Update private user settings (DM privacy + Appearance synced across PC & Android)
app.patch('/api/settings', async (req, res) => {
  const decoded = await requireAuth(req, res);
  if (!decoded) return;
  try {
    const { settings } = await ensureUserBootstrap(decoded);
    const body = req.body || {};
    const now = new Date().toISOString();
    const updated = {
      uid: decoded.uid,
      dmPolicy: ALLOWED_DM_POLICIES.includes(body.dmPolicy) ? body.dmPolicy : settings.dmPolicy,
      accentTheme: ALLOWED_ACCENT_THEMES.includes(body.accentTheme)
        ? body.accentTheme
        : settings.accentTheme,
      density: ALLOWED_DENSITIES.includes(body.density) ? body.density : settings.density,
      backdropMotion:
        typeof body.backdropMotion === 'boolean' ? body.backdropMotion : settings.backdropMotion,
      updatedAt: now,
    };
    await db.collection('userSettings').doc(decoded.uid).set(updated);
    res.json({ ok: true, settings: updated });
  } catch (err) {
    console.error('settings update failed:', err);
    res.status(500).json({ error: 'Could not save settings right now.' });
  }
});

// Send friend request by @handle or targetUid
app.post('/api/friends/request', async (req, res) => {
  const decoded = await requireAuth(req, res);
  if (!decoded) return;
  try {
    await ensureUserBootstrap(decoded);
    const { handle = '', targetUid: rawTargetUid = '' } = req.body || {};
    let targetUid = String(rawTargetUid || '').trim();

    if (!targetUid && handle) {
      const cleanHandle = String(handle).trim().replace(/^@+/, '').toLowerCase();
      if (!isValidHandleFormat(cleanHandle)) {
        res.status(400).json({ error: 'Enter a valid @handle (3-24 letters, numbers, or _).' });
        return;
      }
      const handleSnap = await db.collection('handles').doc(cleanHandle).get();
      if (!handleSnap.exists) {
        res.status(404).json({ error: `No account found with @${cleanHandle}.` });
        return;
      }
      targetUid = handleSnap.data()?.uid || '';
    }

    if (!targetUid) {
      res.status(400).json({ error: 'Enter a @handle or pick a member to add.' });
      return;
    }
    if (targetUid === decoded.uid) {
      res.status(400).json({ error: 'You cannot add yourself as a friend.' });
      return;
    }

    const targetSnap = await db.collection('users').doc(targetUid).get();
    if (!targetSnap.exists) {
      res.status(404).json({ error: 'That member was not found.' });
      return;
    }

    const pairId = makePairId(decoded.uid, targetUid);
    const relRef = db.collection('relationships').doc(pairId);
    const now = new Date().toISOString();

    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(relRef);
      if (snap.exists) {
        const existing = snap.data();
        if (existing.status === 'blocked') {
          return { error: 'Cannot send a friend request to this account.', code: 403 };
        }
        if (existing.status === 'accepted') {
          return { error: 'You are already friends.', code: 409 };
        }
        if (existing.status === 'pending') {
          if (existing.requesterId === decoded.uid) {
            return { error: 'Friend request is already pending.', code: 409 };
          }
          // Reverse request already existed -> auto-accept
          const accepted = { ...existing, status: 'accepted', updatedAt: now };
          tx.set(relRef, accepted);
          return { relationship: accepted };
        }
      }
      const created = {
        pairId,
        participants: [decoded.uid, targetUid].sort(),
        requesterId: decoded.uid,
        targetId: targetUid,
        status: 'pending',
        blockedBy: '',
        createdAt: now,
        updatedAt: now,
      };
      tx.set(relRef, created);
      return { relationship: created };
    });

    if (result.error) {
      res.status(result.code || 400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, relationship: { id: pairId, ...result.relationship } });
  } catch (err) {
    console.error('friend request failed:', err);
    res.status(500).json({ error: 'Could not send friend request right now.' });
  }
});

// Accept, decline/cancel, remove friend, block, or unblock
app.post('/api/friends/respond', async (req, res) => {
  const decoded = await requireAuth(req, res);
  if (!decoded) return;
  try {
    const { pairId: rawPairId = '', targetUid = '', action = '' } = req.body || {};
    const validActions = new Set(['accept', 'decline', 'remove', 'block', 'unblock']);
    if (!validActions.has(action)) {
      res.status(400).json({ error: 'Unknown relationship action.' });
      return;
    }

    const pairId =
      String(rawPairId || '').trim() ||
      (targetUid ? makePairId(decoded.uid, String(targetUid).trim()) : '');
    if (!pairId) {
      res.status(400).json({ error: 'Missing target user.' });
      return;
    }

    const relRef = db.collection('relationships').doc(pairId);
    const now = new Date().toISOString();

    const outcome = await db.runTransaction(async (tx) => {
      const snap = await tx.get(relRef);

      if (action === 'block') {
        const otherUid = String(targetUid || '').trim() ||
          (snap.exists ? (snap.data()?.participants || []).find((u) => u !== decoded.uid) : '');
        if (!otherUid || otherUid === decoded.uid) {
          return { error: 'Missing user to block.', code: 400 };
        }
        const blocked = {
          pairId,
          participants: [decoded.uid, otherUid].sort(),
          requesterId: snap.exists ? snap.data()?.requesterId || decoded.uid : decoded.uid,
          targetId: snap.exists ? snap.data()?.targetId || otherUid : otherUid,
          status: 'blocked',
          blockedBy: decoded.uid,
          createdAt: snap.exists ? snap.data()?.createdAt || now : now,
          updatedAt: now,
        };
        tx.set(relRef, blocked);
        return { relationship: blocked };
      }

      if (!snap.exists) {
        return { error: 'Relationship not found.', code: 404 };
      }
      const rel = snap.data();
      if (!Array.isArray(rel.participants) || !rel.participants.includes(decoded.uid)) {
        return { error: 'Not authorized for this relationship.', code: 403 };
      }

      if (action === 'accept') {
        if (rel.status !== 'pending' || rel.targetId !== decoded.uid) {
          return { error: 'Only the recipient can accept a pending request.', code: 403 };
        }
        const accepted = { ...rel, status: 'accepted', updatedAt: now };
        tx.set(relRef, accepted);
        return { relationship: accepted };
      }

      if (action === 'decline') {
        if (rel.status !== 'pending') {
          return { error: 'No pending request to decline.', code: 400 };
        }
        tx.delete(relRef);
        return { removed: true };
      }

      if (action === 'remove') {
        if (rel.status !== 'accepted') {
          return { error: 'You are not currently friends.', code: 400 };
        }
        tx.delete(relRef);
        return { removed: true };
      }

      if (action === 'unblock') {
        if (rel.status !== 'blocked' || rel.blockedBy !== decoded.uid) {
          return { error: 'Only the account that blocked can unblock.', code: 403 };
        }
        tx.delete(relRef);
        return { removed: true };
      }

      return { error: 'Invalid action.', code: 400 };
    });

    if (outcome.error) {
      res.status(outcome.code || 400).json({ error: outcome.error });
      return;
    }
    res.json({ ok: true, ...outcome });
  } catch (err) {
    console.error('friend respond failed:', err);
    res.status(500).json({ error: 'Could not update relationship right now.' });
  }
});

// Open (or resume) a 1-on-1 private DM thread after checking block & recipient DM policy
app.post('/api/dms/open', async (req, res) => {
  const decoded = await requireAuth(req, res);
  if (!decoded) return;
  try {
    const { profile: senderProfile } = await ensureUserBootstrap(decoded);
    const targetUid = String(req.body?.targetUid || '').trim();
    if (!targetUid || targetUid === decoded.uid) {
      res.status(400).json({ error: 'Pick another member to start a direct message.' });
      return;
    }

    const pairId = makePairId(decoded.uid, targetUid);
    const [targetSnap, targetSettingsSnap, relSnap, threadSnap] = await Promise.all([
      db.collection('users').doc(targetUid).get(),
      db.collection('userSettings').doc(targetUid).get(),
      db.collection('relationships').doc(pairId).get(),
      db.collection('dmThreads').doc(pairId).get(),
    ]);

    if (!targetSnap.exists) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }

    const relStatus = relSnap.exists ? relSnap.data()?.status || 'none' : 'none';
    const recipientPolicy = targetSettingsSnap.exists
      ? targetSettingsSnap.data()?.dmPolicy || 'friends_or_verified'
      : 'friends_or_verified';

    const gate = canSendDm({
      senderProfile,
      recipientProfile: targetSnap.data(),
      recipientPolicy,
      relationshipStatus: relStatus,
    });
    if (!gate.ok) {
      res.status(403).json({ error: gate.reason });
      return;
    }

    if (threadSnap.exists) {
      res.json({ ok: true, thread: { id: threadSnap.id, ...threadSnap.data() } });
      return;
    }

    const now = new Date().toISOString();
    const thread = {
      threadId: pairId,
      participants: [decoded.uid, targetUid].sort(),
      lastMessageText: '',
      lastMessageAt: now,
      lastSenderId: '',
      unreadBy: [],
      createdAt: now,
      updatedAt: now,
    };
    await db.collection('dmThreads').doc(pairId).set(thread);
    res.status(201).json({ ok: true, thread: { id: pairId, ...thread } });
  } catch (err) {
    console.error('dm open failed:', err);
    res.status(500).json({ error: 'Could not open direct message right now.' });
  }
});

// Send a 1-on-1 private DM message
app.post('/api/dms/:threadId/messages', async (req, res) => {
  const decoded = await requireAuth(req, res);
  if (!decoded) return;
  try {
    const threadId = String(req.params.threadId || '').trim();
    const cleanText = String(req.body?.text || '').trim();
    if (!cleanText || cleanText.length > 1000) {
      res.status(400).json({ error: 'Write between 1 and 1000 characters.' });
      return;
    }

    const threadRef = db.collection('dmThreads').doc(threadId);
    const threadSnap = await threadRef.get();
    if (!threadSnap.exists) {
      res.status(404).json({ error: 'Direct message thread not found.' });
      return;
    }
    const thread = threadSnap.data();
    if (!Array.isArray(thread.participants) || !thread.participants.includes(decoded.uid)) {
      res.status(403).json({ error: 'Not a participant in this conversation.' });
      return;
    }

    const otherUid = thread.participants.find((u) => u !== decoded.uid);
    if (!otherUid) {
      res.status(400).json({ error: 'Invalid conversation.' });
      return;
    }

    const { profile: senderProfile } = await ensureUserBootstrap(decoded);
    const [otherSnap, otherSettingsSnap, relSnap] = await Promise.all([
      db.collection('users').doc(otherUid).get(),
      db.collection('userSettings').doc(otherUid).get(),
      db.collection('relationships').doc(threadId).get(),
    ]);

    const gate = canSendDm({
      senderProfile,
      recipientProfile: otherSnap.exists ? otherSnap.data() : {},
      recipientPolicy: otherSettingsSnap.exists
        ? otherSettingsSnap.data()?.dmPolicy || 'friends_or_verified'
        : 'friends_or_verified',
      relationshipStatus: relSnap.exists ? relSnap.data()?.status || 'none' : 'none',
    });
    if (!gate.ok) {
      res.status(403).json({ error: gate.reason });
      return;
    }

    const now = new Date().toISOString();
    const msgData = {
      threadId,
      senderId: decoded.uid,
      text: cleanText,
      createdAt: now,
    };
    const msgRef = await threadRef.collection('messages').add(msgData);
    await threadRef.update({
      lastMessageText: cleanText.slice(0, 120),
      lastMessageAt: now,
      lastSenderId: decoded.uid,
      unreadBy: [otherUid],
      updatedAt: now,
    });
    res.status(201).json({ ok: true, message: { id: msgRef.id, ...msgData } });
  } catch (err) {
    console.error('dm send failed:', err);
    res.status(500).json({ error: 'Could not send message right now.' });
  }
});

// Mark DM thread read for current user
app.post('/api/dms/:threadId/read', async (req, res) => {
  const decoded = await requireAuth(req, res);
  if (!decoded) return;
  try {
    const threadId = String(req.params.threadId || '').trim();
    const threadRef = db.collection('dmThreads').doc(threadId);
    const snap = await threadRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const thread = snap.data();
    if (!Array.isArray(thread.participants) || !thread.participants.includes(decoded.uid)) {
      res.status(403).json({ error: 'Not authorized.' });
      return;
    }
    const nextUnread = (Array.isArray(thread.unreadBy) ? thread.unreadBy : []).filter(
      (u) => u !== decoded.uid
    );
    await threadRef.update({ unreadBy: nextUnread });
    res.json({ ok: true });
  } catch (err) {
    console.error('dm read failed:', err);
    res.status(500).json({ error: 'Could not mark read.' });
  }
});

// Delete own message inside a DM thread
app.delete('/api/dms/:threadId/messages/:messageId', async (req, res) => {
  const decoded = await requireAuth(req, res);
  if (!decoded) return;
  try {
    const threadId = String(req.params.threadId || '').trim();
    const messageId = String(req.params.messageId || '').trim();
    const threadRef = db.collection('dmThreads').doc(threadId);
    const threadSnap = await threadRef.get();
    if (!threadSnap.exists) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const thread = threadSnap.data();
    if (!Array.isArray(thread.participants) || !thread.participants.includes(decoded.uid)) {
      res.status(403).json({ error: 'Not authorized.' });
      return;
    }

    const msgRef = threadRef.collection('messages').doc(messageId);
    const msgSnap = await msgRef.get();
    if (!msgSnap.exists) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    if (msgSnap.data()?.senderId !== decoded.uid) {
      res.status(403).json({ error: 'You can only delete your own messages.' });
      return;
    }

    await msgRef.delete();

    // Refresh thread preview from latest remaining message
    const latestSnap = await threadRef
      .collection('messages')
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get();
    const now = new Date().toISOString();
    if (latestSnap.empty) {
      await threadRef.update({
        lastMessageText: '',
        lastSenderId: '',
        updatedAt: now,
      });
    } else {
      const latest = latestSnap.docs[0].data();
      await threadRef.update({
        lastMessageText: String(latest.text || '').slice(0, 120),
        lastMessageAt: latest.createdAt || now,
        lastSenderId: latest.senderId || '',
        updatedAt: now,
      });
    }
    res.json({ ok: true, deletedId: messageId });
  } catch (err) {
    console.error('dm delete failed:', err);
    res.status(500).json({ error: 'Could not delete message right now.' });
  }
});

// Serve built Vite SPA
const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir));
app.get('/{*splat}', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
app.listen(port, host, () => {
  console.log(`Horsey 0.40v running at http://localhost:${port}`);
});
