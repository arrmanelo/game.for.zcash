import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commitment, commitMemo, parseCommitMemo, verifyReveal, winner, zip321 } from '../lib/commit.js';

test('honest reveal verifies', () => {
  const c = commitment('g1', '1', 'rock', 'aa');
  assert.ok(verifyReveal('g1', '1', 'rock', 'aa', c));
});

test('changed move is caught', () => {
  const c = commitment('g1', '1', 'rock', 'aa');
  assert.equal(verifyReveal('g1', '1', 'paper', 'aa', c), false);
});

test('commitment cannot be reused by other player or game', () => {
  const c = commitment('g1', '1', 'rock', 'aa');
  assert.equal(verifyReveal('g1', '2', 'rock', 'aa', c), false);
  assert.equal(verifyReveal('g2', '1', 'rock', 'aa', c), false);
});

test('memo roundtrip', () => {
  const c = commitment('g1', '2', 'paper', 'bb');
  assert.deepEqual(parseCommitMemo(commitMemo('g1', '2', c)), { gameId: 'g1', player: '2', commit: c });
  assert.equal(parseCommitMemo('garbage'), null);
});

test('winner rules', () => {
  assert.equal(winner('rock', 'scissors'), '1');
  assert.equal(winner('rock', 'paper'), '2');
  assert.equal(winner('paper', 'paper'), 'draw');
});

test('zip321 memo is base64url', () => {
  const u = zip321('utest1x', '0.0001', 'hi?');
  assert.equal(u, 'zcash:utest1x?amount=0.0001&memo=aGk_');
});
