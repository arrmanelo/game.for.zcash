// Commit-reveal core. Pure functions, no I/O: easy to test and to explain.
import { createHash, randomBytes } from 'node:crypto';

export const MOVES = ['rock', 'paper', 'scissors'];
export const MEMO_PREFIX = 'ZRPS1';

export function newSalt() {
  return randomBytes(16).toString('hex');
}

// commitment = SHA-256("ZRPS1|gameId|player|move|salt")
// gameId and player are bound in, so a commitment can't be replayed in another game or by another player.
export function commitment(gameId, player, move, salt) {
  return createHash('sha256')
    .update([MEMO_PREFIX, gameId, player, move, salt].join('|'))
    .digest('hex');
}

// Memo written on-chain: "ZRPS1:<gameId>:<player>:<commitment>"
export function commitMemo(gameId, player, commit) {
  return `${MEMO_PREFIX}:${gameId}:${player}:${commit}`;
}

export function parseCommitMemo(memo) {
  const m = /^ZRPS1:([a-z0-9]+):([12]):([0-9a-f]{64})$/.exec((memo || '').trim());
  return m ? { gameId: m[1], player: m[2], commit: m[3] } : null;
}

export function verifyReveal(gameId, player, move, salt, onChainCommit) {
  if (!MOVES.includes(move)) return false;
  return commitment(gameId, player, move, salt) === onChainCommit;
}

// Returns '1', '2' or 'draw'
export function winner(m1, m2) {
  if (m1 === m2) return 'draw';
  const beats = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
  return beats[m1] === m2 ? '1' : '2';
}

// ZIP-321 payment request; memo is base64url without padding.
export function zip321(address, amountZec, memo) {
  const b64 = Buffer.from(memo, 'utf8').toString('base64url');
  return `zcash:${address}?amount=${amountZec}&memo=${b64}`;
}
