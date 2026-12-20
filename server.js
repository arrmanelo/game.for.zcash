import express from 'express';
import QRCode from 'qrcode';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { commitMemo, parseCommitMemo, verifyReveal, winner, zip321, MOVES } from './lib/commit.js';
import * as zingo from './lib/chain.js';

const PORT = process.env.PORT || 3000;
const COMMIT_AMOUNT = process.env.COMMIT_AMOUNT || '0.0001';
const POLL_MS = Number(process.env.POLL_MS || 20000);
const EXPLORER = 'https://testnet.zcashexplorer.app/transactions/';

// token: random secret of the browser holding this seat. pending: the commitment that browser asked to pay for.
const emptyPlayer = () => ({ token: null, pending: null, commit: null, commitTxid: null, move: null, revealed: false, cheatAttempts: [] });
const validToken = t => typeof t === 'string' && /^[0-9a-f]{32,64}$/.test(t);
const owns = (s, token) => validToken(token) && s.token === token;

// chain is injectable so tests can feed memos without a real wallet.
export function createApp({ chain = zingo, address = process.env.GAME_ADDRESS || null } = {}) {
const app = express();
app.use(express.json());
app.use(express.static('public'));

const games = new Map(); // id -> { id, created, players: { '1': {...}, '2': {...} } }
let GAME_ADDRESS = address;
let lastSync = null, lastSyncError = null;

function publicGame(g) {
  const out = { id: g.id, players: {}, result: null, address: GAME_ADDRESS, lastSync, lastSyncError };
  for (const p of ['1', '2']) {
    const s = g.players[p];
    out.players[p] = {
      joined: !!s.token,
      committed: !!s.commit,
      commit: s.commit,
      commitTxid: s.commitTxid,
      explorer: s.commitTxid ? EXPLORER + s.commitTxid : null,
      revealed: s.revealed,
      move: s.revealed ? s.move : null,
      cheatAttempts: s.cheatAttempts,
    };
  }
  const [a, b] = [g.players['1'], g.players['2']];
  if (a.revealed && b.revealed) out.result = winner(a.move, b.move);
  return out;
}

// The creator takes seat 1 (orange). Seat 2 goes to whoever opens the creator's invite link first.
app.post('/api/games', (req, res) => {
  const { token } = req.body || {};
  if (!validToken(token)) return res.status(400).json({ error: 'bad token' });
  const id = randomBytes(4).toString('hex');
  const g = { id, created: Date.now(), players: { '1': emptyPlayer(), '2': emptyPlayer() } };
  g.players['1'].token = token;
  games.set(id, g);
  res.json({ id, player: '1' });
});

// Returns this browser's seat, claiming seat 2 if it is still free.
app.post('/api/games/:id/join', (req, res) => {
  const g = games.get(req.params.id);
  const { token } = req.body || {};
  if (!g) return res.status(404).json({ error: 'game not found' });
  if (!validToken(token)) return res.status(400).json({ error: 'bad token' });
  for (const p of ['1', '2']) if (owns(g.players[p], token)) return res.json({ player: p });
  if (!g.players['2'].token) { g.players['2'].token = token; return res.json({ player: '2' }); }
  res.status(409).json({ error: 'both seats are taken' });
});

app.get('/api/games/:id', (req, res) => {
  const g = games.get(req.params.id);
  if (!g) return res.status(404).json({ error: 'game not found' });
  res.json(publicGame(g));
});

// The browser computes the commitment itself (move + salt never leave the player's device).
// The server only builds the ZIP-321 payment request that writes it on-chain.
app.post('/api/games/:id/request', async (req, res) => {
  const g = games.get(req.params.id);
  const { player, commit, token } = req.body || {};
  if (!g) return res.status(404).json({ error: 'game not found' });
  if (!['1', '2'].includes(player) || !/^[0-9a-f]{64}$/.test(commit || '')) return res.status(400).json({ error: 'bad input' });
  if (!owns(g.players[player], token)) return res.status(403).json({ error: 'this seat belongs to another browser' });
  if (g.players[player].commit) return res.status(409).json({ error: 'move already locked on-chain' });
  if (!GAME_ADDRESS) return res.status(503).json({ error: 'game wallet not ready' });
  g.players[player].pending = commit;
  const memo = commitMemo(g.id, player, commit);
  const uri = zip321(GAME_ADDRESS, COMMIT_AMOUNT, memo);
  res.json({ uri, memo, qr: await QRCode.toDataURL(uri, { margin: 1, width: 320 }) });
});

// Reveal is checked against the commitment READ FROM THE CHAIN, not against anything the server stored.
app.post('/api/games/:id/reveal', (req, res) => {
  const g = games.get(req.params.id);
  const { player, move, salt, token } = req.body || {};
  if (!g) return res.status(404).json({ error: 'game not found' });
  const s = g.players[player];
  if (!s) return res.status(400).json({ error: 'bad player' });
  if (!owns(s, token)) return res.status(403).json({ error: 'this seat belongs to another browser' });
  if (!g.players['1'].commit || !g.players['2'].commit)
    return res.status(409).json({ error: 'both commitments must be on-chain before anyone reveals' });
  if (s.revealed) return res.status(409).json({ error: 'already revealed' });
  if (!MOVES.includes(move) || typeof salt !== 'string') return res.status(400).json({ error: 'bad move' });
  if (!verifyReveal(g.id, player, move, salt, s.commit)) {
    s.cheatAttempts.push({ move, at: Date.now() });
    return res.status(422).json({ ok: false, error: 'Reveal does not match the on-chain commitment. Cheating attempt recorded.' });
  }
  s.move = move; s.salt = salt; s.revealed = true;
  res.json({ ok: true, game: publicGame(g) });
});

// Revealed (move, salt) pairs, so anyone can recompute the hashes themselves (see public/verify.html).
app.get('/api/games/:id/reveals', (req, res) => {
  const g = games.get(req.params.id);
  if (!g) return res.status(404).json({ error: 'game not found' });
  const out = {};
  for (const p of ['1', '2']) if (g.players[p].revealed) out[p] = { move: g.players[p].move, salt: g.players[p].salt };
  res.json(out);
});

// Poll the game wallet for commit memos and attach them to games.
async function syncChain() {
  try {
    const memos = await chain.listIncomingMemos();
    for (const { txid, memo } of memos) {
      const c = parseCommitMemo(memo);
      if (!c) continue;
      const g = games.get(c.gameId);
      if (!g) continue;
      const s = g.players[c.player];
      // Only the seat holder's own commitment counts: a stranger paying a memo for this seat is ignored.
      if (!s.commit && c.commit === s.pending) { s.commit = c.commit; s.commitTxid = txid; }
    }
    lastSync = Date.now(); lastSyncError = null;
  } catch (e) {
    lastSyncError = e.message;
  }
}

// QR image of an invite link (only links back to this app).
app.get('/api/qr', async (req, res) => {
  const u = String(req.query.u || '');
  if (u.length > 200 || !/^https?:\/\/[^/]+\/\?g=[0-9a-f]+$/.test(u)) return res.status(400).end();
  res.type('png').send(await QRCode.toBuffer(u, { margin: 1, width: 240 }));
});

app.get('/api/status', (req, res) => res.json({ address: GAME_ADDRESS, lastSync, lastSyncError }));

async function loadAddress() {
  if (!GAME_ADDRESS) {
    try { GAME_ADDRESS = await chain.gameAddress(); } catch (e) { console.error('game address:', e.message); }
  }
  return GAME_ADDRESS;
}

return { app, syncChain, loadAddress };
}

// Start the server only when run directly (not when imported by tests).
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { app, syncChain, loadAddress } = createApp();
  app.listen(PORT, async () => {
    console.log(`http://localhost:${PORT}`);
    console.log('game address:', await loadAddress());
    const loop = async () => { await syncChain(); setTimeout(loop, POLL_MS); };
    loop();
  });
}
