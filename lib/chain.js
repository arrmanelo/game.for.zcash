// Chain adapter: talks to the game's own Zcash testnet wallet (zingolib-cli in Docker).
// The game wallet only RECEIVES commit memos; it never needs players' keys.
// By default it is a view-only wallet (UFVK), so the server cannot spend anything.
import { execFile } from 'node:child_process';
import path from 'node:path';

const IMAGE = process.env.ZINGO_IMAGE || 'zingolib-cli';
// Host folder (or docker volume name) holding the game wallet.
const VOLUME = process.env.ZINGO_VOLUME || path.resolve('wallet');
const SERVER = process.env.ZINGO_SERVER || 'https://testnet.zec.rocks:443';

// online=true: connects to the indexer (sync). online=false: local wallet reads only.
export function zingo(args, { online = false, timeoutMs = 300000 } = {}) {
  const net = online ? ['--server', SERVER, '--waitsync'] : ['--offline'];
  const full = ['run', '--rm', '-v', `${VOLUME}:/data`, IMAGE,
    '--chain', 'testnet', '--data-dir', '/data', ...net, ...args];
  return new Promise((resolve, reject) => {
    execFile('docker', full, { timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) return reject(new Error(`zingo ${args.join(' ')} failed: ${stderr || err.message}`));
      resolve(stdout);
    });
  });
}

// The CLI prints status lines ("Launching save task...") around its JSON; cut the JSON out.
function extractJson(text, open, close) {
  const start = text.indexOf(open), end = text.lastIndexOf(close);
  if (start < 0 || end < start) throw new Error('no JSON in zingo output: ' + text.slice(0, 200));
  return JSON.parse(text.slice(start, end + 1));
}

// Sync the wallet with the chain, then return every received memo: [{ txid, memo, value, blockheight, status }]
export async function listIncomingMemos() {
  await zingo(['sync', 'run'], { online: true });
  const out = extractJson(await zingo(['messages']), '{', '}');
  const memos = [];
  for (const vt of out.value_transfers || []) {
    if (vt.kind !== 'received') continue;
    for (const memo of vt.memos || []) {
      memos.push({ txid: vt.txid, memo, value: vt.value, blockheight: vt.blockheight, status: vt.status });
    }
  }
  return memos;
}

export async function gameAddress() {
  const list = extractJson(await zingo(['addresses']), '[', ']');
  if (!list.length) throw new Error('game wallet has no addresses');
  return list[0].encoded_address;
}
