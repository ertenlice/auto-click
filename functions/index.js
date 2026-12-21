const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getDatabase, ServerValue } = require("firebase-admin/database");
const { logger } = require("firebase-functions");

initializeApp();
const db = getDatabase();
const REGION = "europe-west1";
const BOOST_COST = 150;
const BOOST_DURATION_MS = 10 * 60 * 1000;
const BOOST_CPS = 10;
const MAX_CLICKS_PER_REQUEST = 20;
const MAX_CLICKS_PER_SECOND = 20;

function requireUser(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Connecte-toi pour jouer.");
  return request.auth.uid;
}

async function recordSecurityEvent(uid, type, details = {}) {
  const event = {
    type,
    details,
    at: ServerValue.TIMESTAMP
  };
  await db.ref(`securityEvents/${uid}`).push(event);
  await db.ref(`securityFlags/${uid}`).transaction(current => ({
    suspiciousCount: (Number(current && current.suspiciousCount) || 0) + 1,
    lastReason: type,
    lastAt: Date.now()
  }));
}

async function applyPendingBoost(uid, player) {
  const expiresAt = Number(player.boostExpiresAt) || 0;
  const lastAt = Number(player.boostLastProcessedAt) || 0;
  if (!expiresAt || !lastAt) return player;
  const now = Date.now();
  const end = Math.min(now, expiresAt);
  const elapsed = Math.max(0, end - lastAt);
  const earned = Math.floor(elapsed * BOOST_CPS / 1000);
  if (earned <= 0) return player;
  return {
    ...player,
    score: (Number(player.score) || 0) + earned,
    boostLastProcessedAt: lastAt + Math.floor(earned * 1000 / BOOST_CPS)
  };
}

exports.registerClicks = onCall({ region: REGION, enforceAppCheck: false }, async request => {
  const uid = requireUser(request);
  const count = Number(request.data && request.data.count);
  if (!Number.isInteger(count) || count < 1 || count > MAX_CLICKS_PER_REQUEST) {
    await recordSecurityEvent(uid, "invalid_click_batch", { received: count });
    throw new HttpsError("invalid-argument", `Un lot doit contenir entre 1 et ${MAX_CLICKS_PER_REQUEST} clics.`);
  }

  const now = Date.now();
  const limitRef = db.ref(`securityRateLimits/${uid}`);
  const limitResult = await limitRef.transaction(current => {
    const start = Number(current && current.windowStart) || now;
    const used = now - start >= 1000 ? 0 : Number(current && current.count) || 0;
    if (used + count > MAX_CLICKS_PER_SECOND) return;
    return { windowStart: now - (now - start >= 1000 ? 0 : now - start), count: used + count };
  });

  if (!limitResult.committed) {
    await recordSecurityEvent(uid, "click_rate_exceeded", { requested: count });
    throw new HttpsError("resource-exhausted", "Rythme de clics supérieur à la limite autorisée. Réessaie dans un instant.");
  }

  const playerRef = db.ref(`players/${uid}`);
  const result = await playerRef.transaction(current => {
    if (!current) return;
    const player = applyPendingBoost(uid, current);
    return {
      ...player,
      score: (Number(player.score) || 0) + count,
      name: String(player.name || request.auth.token.name || "Joueur").slice(0, 18),
      online: true,
      lastSeen: now
    };
  });

  if (!result.committed) {
    throw new HttpsError("failed-precondition", "Profil joueur introuvable. Reconnecte-toi.");
  }
  return { score: Number(result.snapshot.val().score) || 0 };
});

exports.buyBoost = onCall({ region: REGION, enforceAppCheck: false }, async request => {
  const uid = requireUser(request);
  const playerRef = db.ref(`players/${uid}`);
  const now = Date.now();
  const result = await playerRef.transaction(current => {
    if (!current || (Number(current.score) || 0) < BOOST_COST) return;
    if (Number(current.boostExpiresAt) > now) return;
    return {
      ...current,
      score: (Number(current.score) || 0) - BOOST_COST,
      boostExpiresAt: now + BOOST_DURATION_MS,
      boostLastProcessedAt: now
    };
  });
  if (!result.committed) {
    throw new HttpsError("failed-precondition", "Il te faut 150 points disponibles et aucun boost déjà actif.");
  }
  return {
    score: Number(result.snapshot.val().score) || 0,
    boostExpiresAt: Number(result.snapshot.val().boostExpiresAt) || 0
  };
});

exports.processBoost = onCall({ region: REGION, enforceAppCheck: false }, async request => {
  const uid = requireUser(request);
  const playerRef = db.ref(`players/${uid}`);
  const now = Date.now();
  const result = await playerRef.transaction(current => {
    if (!current) return;
    const player = applyPendingBoost(uid, current);
    if (Number(player.boostExpiresAt) && now >= Number(player.boostExpiresAt)) {
      player.boostExpiresAt = 0;
      player.boostLastProcessedAt = 0;
    }
    return player;
  });
  if (!result.committed) throw new HttpsError("failed-precondition", "Profil joueur introuvable.");
  const player = result.snapshot.val();
  return {
    score: Number(player.score) || 0,
    boostExpiresAt: Number(player.boostExpiresAt) || 0
  };
});

exports.getMySecurityStatus = onCall({ region: REGION }, async request => {
  const uid = requireUser(request);
  const [flag, events] = await Promise.all([
    db.ref(`securityFlags/${uid}`).get(),
    db.ref(`securityEvents/${uid}`).limitToLast(20).get()
  ]);
  return { flag: flag.val() || { suspiciousCount: 0 }, events: events.val() || {} };
});

exports.getAntiCheatDashboard = onCall({ region: REGION }, async request => {
  requireUser(request);
  if (request.auth.token.admin !== true) {
    throw new HttpsError("permission-denied", "Accès réservé à l'administration.");
  }
  const [flags, players] = await Promise.all([
    db.ref("securityFlags").get(),
    db.ref("players").get()
  ]);
  const flagData = flags.val() || {};
  const playerData = players.val() || {};
  return Object.entries(flagData).map(([uid, flag]) => ({
    uid,
    pseudo: playerData[uid] && playerData[uid].name || "Joueur",
    score: Number(playerData[uid] && playerData[uid].score) || 0,
    suspiciousCount: Number(flag.suspiciousCount) || 0,
    lastReason: flag.lastReason || "",
    lastAt: Number(flag.lastAt) || 0
  })).sort((a, b) => b.suspiciousCount - a.suspiciousCount);
});
