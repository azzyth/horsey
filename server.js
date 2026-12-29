import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { LEGACY_STARTER_IDS, STARTER_SERVERS, SEED_MESSAGES } from './lib/seedData.js';
import { resolveAsciiEmojiRecipe } from './lib/asciiEmoji.js';
import { computeNextStreak, evaluateProof, makeChallenge } from './lib/proofEngine.js';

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
  res.json({ ok: true, app: 'horsey', version: '0.32v', database: firebaseConfig.firestoreDatabaseId });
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

    res.json({ ok: true, version: '0.32v', servers, lobbyMessages });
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

    const userRef = db.collection('users').doc(decoded.uid);
    const userSnap = await userRef.get();
    const now = new Date().toISOString();
    let profile = userSnap.exists ? userSnap.data() : null;
    if (!profile) {
      profile = {
        uid: decoded.uid,
        displayName: (decoded.name || `rider-${decoded.uid.slice(0, 6)}`).slice(0, 64),
        photoURL: (decoded.picture || '').slice(0, 500),
        trustTier: 'lobby',
        verifiedMajors: {},
        streakDays: 0,
        streakPct: 0,
        joinedAt: now,
        updatedAt: now,
      };
      await userRef.set(profile);
    }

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

    const msgData = {
      serverId: server.id,
      channelId: channel.id,
      ...(safeTag ? { tag: safeTag } : {}),
      authorId: decoded.uid,
      authorName: profile.displayName,
      authorAvatar: profile.photoURL || '🐴',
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
    const { serverId = 'manga', mode = 'camera' } = req.body || {};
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
      serverId = 'manga',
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
    const userSnap = await userRef.get();
    const now = new Date().toISOString();
    const profile = userSnap.exists
      ? userSnap.data()
      : {
          uid: decoded.uid,
          displayName: (decoded.name || `rider-${decoded.uid.slice(0, 6)}`).slice(0, 64),
          photoURL: (decoded.picture || '').slice(0, 500),
          trustTier: 'lobby',
          streakDays: 0,
          streakPct: 0,
          joinedAt: now,
          updatedAt: now,
        };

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

    const proofRecord = {
      ownerId: decoded.uid,
      serverId: String(serverId),
      mode: ['camera', 'screenshot', 'digital_api', 'android_usage'].includes(effectiveMode)
        ? effectiveMode
        : 'screenshot',
      verdictTier: result.verdictTier,
      confidence: result.confidence,
      reasons: result.reasons.slice(0, 6),
      pHash: result.pHash,
      showcased: false,
      rawPurgeAt: result.rawPurgeAt,
      createdAt: now,
    };
    const proofRef = await db.collection('proofs').add(proofRecord);

    // Update user's tier/streak (positive-only unless explicitly flagged)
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

// Serve built Vite SPA
const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir));
app.get('/{*splat}', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
app.listen(port, host, () => {
  console.log(`Horsey 0.32v running at http://localhost:${port}`);
});
