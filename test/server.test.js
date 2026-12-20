// End-to-end tests of the game server with a fake chain (no wallet, no network).
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createApp } from '../server.js';
import { commitment, commitMemo, newSalt } from '../lib/commit.js';

const ADDR = 'utest1fakegameaddress';
const tok = () => randomBytes(16).toString('hex');

// Fake chain: tests push memos as if they had been mined.
function setup() {
  const mined = [];
  const chain = { listIncomingMemos: async () => mined, gameAddress: async () => ADDR };
  const { app, syncChain } = createApp({ chain, address: ADDR });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const mine = (gameId, player, commit, txid = randomBytes(32).toString('hex')) => mined.push({ txid, memo: commitMemo(gameId, player, commit) });
  return { call, mine, syncChain, close: () => server.close() };
}

// Creates a game with both seats taken and both moves locked on-chain.
async function lockedGame(t, m1 = 'scissors', m2 = 'paper') {
  const env = setup(); t.after(env.close);
  const A = tok(), B = tok();
  const { body: { id } } = await env.call('POST', '/api/games', { token: A });
  await env.call('POST', `/api/games/${id}/join`, { token: B });
  const p = { '1': { token: A, move: m1, salt: newSalt() }, '2': { token: B, move: m2, salt: newSalt() } };
  for (const n of ['1', '2']) {
    const c = commitment(id, n, p[n].move, p[n].salt);
    assert.equal((await env.call('POST', `/api/games/${id}/request`, { player: n, commit: c, token: p[n].token })).status, 200);
    env.mine(id, n, c);
  }
  await env.syncChain();
  return { ...env, id, p };
}

test('creator gets seat 1, invitee seat 2, a third browser is refused', async (t) => {
  const { call, close } = setup(); t.after(close);
  const A = tok(), B = tok(), C = tok();
  const { body: g } = await call('POST', '/api/games', { token: A });
  assert.equal(g.player, '1');
  assert.equal((await call('POST', `/api/games/${g.id}/join`, { token: B })).body.player, '2');
  assert.equal((await call('POST', `/api/games/${g.id}/join`, { token: B })).body.player, '2', 'rejoin keeps the same seat');
  assert.equal((await call('POST', `/api/games/${g.id}/join`, { token: A })).body.player, '1');
  assert.equal((await call('POST', `/api/games/${g.id}/join`, { token: C })).status, 409);
});

test('nobody can request a payment for someone else\'s seat', async (t) => {
  const { call, close } = setup(); t.after(close);
  const A = tok(), B = tok(), C = tok();
  const { body: { id } } = await call('POST', '/api/games', { token: A });
  await call('POST', `/api/games/${id}/join`, { token: B });
  const c = commitment(id, '2', 'rock', newSalt());
  assert.equal((await call('POST', `/api/games/${id}/request`, { player: '2', commit: c, token: C })).status, 403);
  assert.equal((await call('POST', `/api/games/${id}/request`, { player: '2', commit: c, token: A })).status, 403);
  assert.equal((await call('POST', `/api/games/${id}/request`, { player: '2', commit: c, token: B })).status, 200);
});

test('payment request is a ZIP-321 URI carrying the commitment memo', async (t) => {
  const { call, close } = setup(); t.after(close);
  const A = tok();
  const { body: { id } } = await call('POST', '/api/games', { token: A });
  const c = commitment(id, '1', 'paper', newSalt());
  const { body } = await call('POST', `/api/games/${id}/request`, { player: '1', commit: c, token: A });
  assert.equal(body.memo, `ZRPS1:${id}:1:${c}`);
  assert.ok(body.uri.startsWith(`zcash:${ADDR}?amount=0.0001&memo=`));
  assert.equal(Buffer.from(body.uri.split('memo=')[1], 'base64url').toString(), body.memo);
});

test('a memo paid by a stranger for a seat is ignored by the chain sync', async (t) => {
  const { call, mine, syncChain, close } = setup(); t.after(close);
  const A = tok();
  const { body: { id } } = await call('POST', '/api/games', { token: A });
  const mine1 = commitment(id, '1', 'rock', newSalt());
  await call('POST', `/api/games/${id}/request`, { player: '1', commit: mine1, token: A });
  mine(id, '1', commitment(id, '1', 'paper', newSalt())); // attacker's memo
  await syncChain();
  assert.equal((await call('GET', `/api/games/${id}`)).body.players['1'].committed, false);
  mine(id, '1', mine1, 'aa'.repeat(32)); // the seat holder's own payment
  await syncChain();
  const s = (await call('GET', `/api/games/${id}`)).body.players['1'];
  assert.equal(s.committed, true);
  assert.equal(s.commitTxid, 'aa'.repeat(32));
});

test('nobody can reveal before both moves are on-chain', async (t) => {
  const { call, mine, syncChain, close } = setup(); t.after(close);
  const A = tok(), salt = newSalt();
  const { body: { id } } = await call('POST', '/api/games', { token: A });
  const c = commitment(id, '1', 'rock', salt);
  await call('POST', `/api/games/${id}/request`, { player: '1', commit: c, token: A });
  mine(id, '1', c); await syncChain();
  assert.equal((await call('POST', `/api/games/${id}/reveal`, { player: '1', move: 'rock', salt, token: A })).status, 409);
});

test('a move locked on-chain cannot be replaced', async (t) => {
  const { call, id, p } = await lockedGame(t);
  const other = commitment(id, '1', 'rock', newSalt());
  assert.equal((await call('POST', `/api/games/${id}/request`, { player: '1', commit: other, token: p['1'].token })).status, 409);
});

test('changing the move at reveal is rejected and recorded as cheating', async (t) => {
  const { call, id, p } = await lockedGame(t, 'scissors', 'paper');
  const r = await call('POST', `/api/games/${id}/reveal`, { player: '1', move: 'rock', salt: p['1'].salt, token: p['1'].token });
  assert.equal(r.status, 422);
  const g = (await call('GET', `/api/games/${id}`)).body;
  assert.equal(g.players['1'].revealed, false);
  assert.equal(g.players['1'].cheatAttempts.length, 1);
  assert.equal(g.players['1'].cheatAttempts[0].move, 'rock');
});

test('a wrong salt is rejected too', async (t) => {
  const { call, id, p } = await lockedGame(t);
  const r = await call('POST', `/api/games/${id}/reveal`, { player: '1', move: p['1'].move, salt: newSalt(), token: p['1'].token });
  assert.equal(r.status, 422);
});

test('nobody can reveal for the rival', async (t) => {
  const { call, id, p } = await lockedGame(t);
  const r = await call('POST', `/api/games/${id}/reveal`, { player: '2', move: p['2'].move, salt: p['2'].salt, token: p['1'].token });
  assert.equal(r.status, 403);
});

test('honest reveals decide the winner and are published for the verifier', async (t) => {
  const { call, id, p } = await lockedGame(t, 'scissors', 'paper');
  for (const n of ['1', '2']) assert.equal((await call('POST', `/api/games/${id}/reveal`, { player: n, move: p[n].move, salt: p[n].salt, token: p[n].token })).status, 200);
  const g = (await call('GET', `/api/games/${id}`)).body;
  assert.equal(g.result, '1');
  const rv = (await call('GET', `/api/games/${id}/reveals`)).body;
  for (const n of ['1', '2']) assert.equal(commitment(id, n, rv[n].move, rv[n].salt), g.players[n].commit);
  assert.equal((await call('POST', `/api/games/${id}/reveal`, { player: '1', move: p['1'].move, salt: p['1'].salt, token: p['1'].token })).status, 409, 'no second reveal');
});
