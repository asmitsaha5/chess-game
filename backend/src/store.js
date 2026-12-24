const crypto = require('node:crypto');
const { getFirestore } = require('firebase-admin/firestore');

let firestoreDb = null;

function getFirestoreDb() {
  if (!firestoreDb) {
    firestoreDb = getFirestore();
  }
  return firestoreDb;
}

async function initStore() {
  getFirestoreDb();
  console.log('Using Cloud Firestore for persistence.');
}

async function checkHealth() {
  const db = getFirestoreDb();
  await db.collection('_health').doc('ping').get();
  return { driver: 'firestore', status: 'connected' };
}

function calculateOutcome(playerColor, result) {
  if (!playerColor || !['w', 'b'].includes(playerColor)) return null;
  if (result === '1/2-1/2') return 'draw';
  if ((playerColor === 'w' && result === '1-0') || (playerColor === 'b' && result === '0-1')) {
    return 'win';
  }
  return 'loss';
}

async function saveGameRecord(payload, user) {
  const { whitePlayer, blackPlayer, playerColor, mode, difficulty, result, pgn, finalFen } = payload;
  const gameId = crypto.randomUUID();
  const userId = user ? user.uid : null;
  const outcome = calculateOutcome(playerColor, result);
  const now = new Date().toISOString();
  const db = getFirestoreDb();
  const batch = db.batch();

  const gameDoc = {
    id: gameId,
    userId,
    whitePlayer: whitePlayer.trim(),
    blackPlayer: blackPlayer.trim(),
    playerColor: playerColor || null,
    mode,
    difficulty: mode === 'ai' ? difficulty : null,
    result,
    outcome,
    pgn,
    finalFen,
    createdAt: now,
  };
  batch.set(db.collection('games').doc(gameId), gameDoc);

  if (userId) {
    const userRef = db.collection('users').doc(userId);
    const userDoc = await userRef.get();
    const currentStats = userDoc.exists
      ? userDoc.data()
      : { gamesPlayed: 0, wins: 0, losses: 0, draws: 0 };

    batch.set(
      userRef,
      {
        id: userId,
        email: user.email || null,
        displayName: user.name || user.displayName || whitePlayer || 'Player',
        photoUrl: user.picture || user.photoURL || null,
        gamesPlayed: (currentStats.gamesPlayed || 0) + 1,
        wins: (currentStats.wins || 0) + (outcome === 'win' ? 1 : 0),
        losses: (currentStats.losses || 0) + (outcome === 'loss' ? 1 : 0),
        draws: (currentStats.draws || 0) + (outcome === 'draw' ? 1 : 0),
        updatedAt: now,
      },
      { merge: true }
    );
  }

  await batch.commit();
  return gameDoc;
}

async function getRecentGames(limit = 10) {
  const snapshot = await getFirestoreDb()
    .collection('games')
    .orderBy('createdAt', 'desc')
    .limit(limit)
    .get();
  return snapshot.docs.map((doc) => doc.data());
}

async function getUserGames(userId, limit = 20) {
  const snapshot = await getFirestoreDb()
    .collection('games')
    .where('userId', '==', userId)
    .limit(limit)
    .get();
  const list = snapshot.docs.map((doc) => doc.data());
  return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

async function getUserStats(userId) {
  const doc = await getFirestoreDb().collection('users').doc(userId).get();
  if (!doc.exists) {
    return { gamesPlayed: 0, wins: 0, losses: 0, draws: 0, winRate: 0 };
  }
  const data = doc.data();
  const total = data.gamesPlayed || 0;
  const wins = data.wins || 0;
  return {
    ...data,
    winRate: total > 0 ? Math.round((wins / total) * 100) : 0,
  };
}

async function getGameById(gameId) {
  const doc = await getFirestoreDb().collection('games').doc(gameId).get();
  return doc.exists ? doc.data() : null;
}

module.exports = {
  initStore,
  checkHealth,
  saveGameRecord,
  getRecentGames,
  getUserGames,
  getUserStats,
  getGameById,
};
