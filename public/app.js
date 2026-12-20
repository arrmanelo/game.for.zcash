// Full-screen game UI. Game rules / chain logic live on the server (server.js, lib/).
const $ = s => document.querySelector(s);
const stage = $('#stage'), hud = $('#hud'), layer = $('#layer');
const H = { l: $('.hand.l'), r: $('.hand.r') };
const params = new URLSearchParams(location.search);
const gameId = params.get('g');
const me = params.get('p');
const MOVES = ['rock', 'paper', 'scissors'];
const NAME = { rock: 'Rock', paper: 'Paper', scissors: 'Scissors' };
const KEYS = { j: 'scissors', k: 'paper', l: 'rock' };
const ARM_Y = 53;      // % of screen height where the arms enter
const ARM_T = 11;     // arm thickness, in vh

async function api(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  return { status: r.status, data: await r.json() };
}

// Same formula as lib/commit.js, computed locally so move + salt never leave this device.
async function sha256hex(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const commitment = (g, p, move, salt) => sha256hex(['ZRPS1', g, p, move, salt].join('|'));
const randomSalt = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
const key = `zrps:${gameId}:${me}`;
const secret = () => JSON.parse(localStorage.getItem(key) || 'null');
const TOKEN = localStorage.getItem('zrps:token') || (() => {
  const t = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem('zrps:token', t); return t;
})();

// ---------- hands ----------
let META = {};
// Preload every hand so size and picture always change together (no stretched frame while an image loads).
const IMG = {};
const metaReady = fetch('/img/hands/meta.json').then(r => r.json()).then(m => {
  META = m;
  return Promise.all(Object.keys(m).map(n => new Promise(ok => {
    const i = new Image(); i.onload = i.onerror = ok; i.src = `/img/hands/${n}.png`; IMG[n] = i;
  })));
});

// side: 'l' (orange, player 1) | 'r' (blue, player 2); state: away | ready | shake | show
// Each player sees themself on the LEFT: for player 2 the room is mirrored (blue on the left).
const FLIP = me === '2';
if (FLIP) stage.classList.add('flip');
const colorOf = side => ((side === 'l') !== FLIP ? 'orange' : 'blue');
function setHand(side, move, state, { ghost = false, lost = false } = {}) {
  const color = colorOf(side), mirrored = (color === 'orange') !== (side === 'l');
  const el = H[side], name = `${color}_${move}${mirrored ? '_m' : ''}`, m = META[name];
  const src = `/img/hands/${name}.png`;
  if (!el.src.endsWith(src)) el.src = IMG[name]?.src || src; // already decoded, swaps in the same frame
  if (m) {
    const k = ARM_T / m.armT; // vh per source pixel
    el.style.height = `${m.h * k}vh`;
    el.style.top = `calc(${ARM_Y}vh - ${m.armY * k}vh)`;
  }
  el.className = `hand ${side} ${state}${ghost ? ' ghost' : ''}${lost ? ' lost' : ''}`;
}

function setHud(html) { if (hud.innerHTML !== html) hud.innerHTML = html; }
function setLayer(html) { if (layer.dataset.html !== html) { layer.dataset.html = html; layer.innerHTML = html; bind(); } }
function syncDot(g) {
  const err = g?.lastSyncError, at = g?.lastSync;
  return `<span class="dot ${err ? 'bad' : at ? 'ok' : ''}" title="${err ? 'Zcash sync error' : at ? 'Synced with Zcash testnet ' + new Date(at).toLocaleTimeString() : 'Connecting to Zcash testnet'}"></span>`;
}
function setWho(l, r) { $('.who.l').textContent = l; $('.who.r').textContent = r; }
function setTicks(l, r) { $('.tick.l').classList.toggle('on', !!l); $('.tick.r').classList.toggle('on', !!r); }
function setWinBg(side) { const c = side && colorOf(side); $('.bgwin.o').classList.toggle('on', c === 'orange'); $('.bgwin.b').classList.toggle('on', c === 'blue'); }
function setScores(l, r) { $('.score.l').textContent = l; $('.score.r').textContent = r; }
function picks(enabled, chosen) {
  stage.classList.toggle('picks-off', enabled === null);
  document.querySelectorAll('.pick').forEach(b => { b.disabled = !enabled; b.classList.toggle('chosen', b.dataset.m === chosen); });
}

// ---------- screens ----------
metaReady.then(() => {
  if (!gameId) lobby(); else enter();
});

function lobby() {
  setWho('Player', 'Rival'); setTicks(false, false); picks(null);
  api('/api/status').then(({ data }) => setHud(`${syncDot(data)}<span>SHIELDED ROCK PAPER SCISSORS</span><small>every move locked on Zcash</small>`)).catch(() => {});
  setHud(`${syncDot()}<span>SHIELDED ROCK PAPER SCISSORS</span><small>every move locked on Zcash</small>`);
  setLayer(`<div class="center" style="top:71%;padding:1.6vh 1.6vw"><button class="btn gold huge" id="new">PLAY ▶</button></div>`);
  // attract loop: shake, throw random hands, pick a winner
  const loop = () => {
    setWinBg(null); setTicks(false, false);
    setHand('l', 'rock', 'shake'); setHand('r', 'rock', 'shake');
    setTimeout(() => {
      const a = MOVES[Math.random() * 3 | 0], b = MOVES[Math.random() * 3 | 0];
      const w = winner(a, b);
      setHand('l', a, 'show', { lost: w === 'r' }); setHand('r', b, 'show', { lost: w === 'l' });
      setTicks(true, true); setWinBg(w);
    }, 1500);
  };
  loop(); setInterval(loop, 4200);
}

function winner(a, b) { if (a === b) return null; return { rock: 'scissors', paper: 'rock', scissors: 'paper' }[a] === b ? 'l' : 'r'; }

// Seats are bound to this browser's random token (kept in localStorage), so a copied link can't take your seat.
function seatTaken() {
  picks(null); setWho('', ''); setHud(`<span>GAME ${gameId}</span><small>both seats are taken</small>`);
  setHand('l', 'rock', 'ready', { ghost: true }); setHand('r', 'rock', 'ready', { ghost: true });
  setLayer(`<div class="center"><h2>Both seats are taken</h2><p>This game already has two players. You can still watch it on the public verifier.</p>
    <div class="row"><a class="btn" href="/verify.html?g=${gameId}" target="_blank">Watch on verifier ↗</a><a class="btn gold" href="/">Start your own game</a></div></div>`);
}

async function enter() {
  const { status, data } = await api(`/api/games/${gameId}/join`, { token: TOKEN });
  if (status === 409) return seatTaken();
  if (status !== 200) return game();            // "game not found" screen
  if (data.player !== me) return location.replace(`/?g=${gameId}&p=${data.player}`);
  game(); setInterval(game, 4000);
}
let busy = false;
async function game() {
  if (busy) return;
  const { status, data: g } = await api(`/api/games/${gameId}`);
  if (status !== 200) {
    picks(null); setHud(`<span>GAME NOT FOUND</span><small>the server restarted</small>`);
    setLayer(`<div class="center"><h2>This game is gone</h2><p>Games live in server memory.</p><div class="row"><a class="btn gold huge" href="/">NEW GAME</a></div></div>`);
    return;
  }
  const s = secret();
  const mySide = 'l', otherSide = 'r'; // you are always on the left
  const P = { l: g.players[me], r: g.players[me === '1' ? '2' : '1'] };
  const mine = P[mySide], other = P[otherSide];
  setWho('You', 'Rival');
  setTicks(P.l.committed, P.r.committed);
  const dot = syncDot(g);
  const invite = me === '1' && !g.players['2'].joined && !g.result ? inviteCard(g.id) : '';
  const corner = invite + `<div class="corner r"><a class="chip" href="/verify.html?g=${g.id}" target="_blank">Verifier ↗</a><span class="chip">game ${g.id}</span></div>`;

  // hands
  const wSide = g.result === me ? 'l' : g.result && g.result !== 'draw' ? 'r' : null;
  for (const side of ['l', 'r']) {
    const p = P[side];
    if (p.revealed) setHand(side, p.move, 'show', { lost: !!g.result && wSide && wSide !== side });
    else if (p.committed) setHand(side, 'rock', 'shake');
    else setHand(side, 'rock', 'ready', { ghost: true });
  }
  setWinBg(wSide);
  setScores(wSide === 'l' ? 1 : 0, wSide === 'r' ? 1 : 0);

  if (g.result) {
    picks(null);
    const outcome = g.result === 'draw' ? 'draw' : g.result === me ? 'win' : 'lose';
    setHud(`${dot}<span>${NAME[P.l.move]} vs ${NAME[P.r.move]}</span><small>both moves checked against Zcash</small>`);
    setLayer(`<div class="banner ${outcome === 'win' ? '' : outcome}">${{ win: 'YOU WIN!', lose: 'YOU LOSE', draw: 'DRAW!' }[outcome]}</div>
      <div class="center" style="top:71%;padding:1.4vh 1.4vw"><div class="row" style="margin:0"><a class="btn gold huge" href="/">PLAY AGAIN</a><a class="btn" href="/verify.html?g=${g.id}" target="_blank">Verify it yourself ↗</a></div></div>${corner}`);
  } else if (!s) {
    picks(true);
    setHud(`${dot}<span>PICK YOUR MOVE</span><small>click or press J · K · L — nobody sees it</small>`);
    setLayer(corner);
  } else if (!mine.committed) {
    picks(false, s.move);
    setHud(`${dot}<span>LOCK IT ON ZCASH</span><small>your move: ${NAME[s.move]} — hidden until reveal</small>`);
    setLayer(`<div class="center">
      <h2>Pay 0.0001 TAZ to lock your move</h2>
      <p>Scan, or paste the link into <b>Send</b> in Zingo PC. The memo is your sealed move.</p>
      <img class="qr" src="${s.qr}" alt="payment QR">
      <div class="row"><a class="btn go huge" href="${s.uri}">PAY IN ZINGO ▶</a></div><div class="row"><button class="btn" data-copy="${s.uri}">Copy payment link</button></div>
      <p style="margin:1.4vh 0 0"><span class="spin"></span>&nbsp; waiting for the blockchain (1–3 min)…</p>
    </div>${corner}`);
  } else if (!other.committed) {
    picks(false, s.move);
    setHud(`${dot}<span>LOCKED ON ZCASH ✓</span><small><span class="spin"></span> waiting for your rival to lock theirs</small>`);
    setLayer(corner);
  } else if (!mine.revealed) {
    picks(false, s.move);
    setHud(`${dot}<span>BOTH MOVES LOCKED</span><small>show your hand</small>`);
    setLayer(`<div class="center">
      <h2>Show your hand!</h2>
      <p>Your reveal is checked against the hash stored on Zcash.</p>
      <div class="row"><button class="btn go huge" id="reveal">REVEAL ${NAME[s.move].toUpperCase()}</button></div>
      <div class="row"><button class="btn danger" id="cheat">Try to cheat: show a different move</button></div>
      <div class="msg" id="msg"></div>
    </div>${corner}`);
  } else {
    picks(false, s.move);
    setHud(`${dot}<span>REVEALED</span><small><span class="spin"></span> waiting for your rival to show their hand</small>`);
    setLayer(corner);
  }
}

async function pickMove(move) {
  if (busy || !gameId || !me || secret()) return;
  busy = true;
  const salt = randomSalt();
  const commit = await commitment(gameId, me, move, salt);
  const { status, data } = await api(`/api/games/${gameId}/request`, { player: me, commit, token: TOKEN });
  if (status !== 200) { alert(data.error); busy = false; return; }
  localStorage.setItem(key, JSON.stringify({ move, salt, commit, uri: data.uri, qr: data.qr }));
  busy = false; game();
}

document.querySelectorAll('.pick').forEach(b => b.onclick = () => pickMove(b.dataset.m));
document.addEventListener('keydown', e => { const m = KEYS[e.key.toLowerCase()]; if (m && !document.querySelector('.pick:disabled')) pickMove(m); });

function bind() {
  document.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied ✓'; });
  const n = $('#new'); if (n) n.onclick = async () => { const { data } = await api('/api/games', { token: TOKEN }); location.href = `/?g=${data.id}&p=${data.player}`; };
  const reveal = move => async () => {
    busy = true;
    const { data } = await api(`/api/games/${gameId}/reveal`, { player: me, move, salt: secret().salt, token: TOKEN });
    if (data.ok) { busy = false; game(); return; }
    $('#msg').textContent = '✕ CAUGHT! ' + data.error;
    setTimeout(() => { busy = false; game(); }, 3500);
  };
  const r = $('#reveal'); if (r) r.onclick = reveal(secret().move);
  const c = $('#cheat'); if (c) c.onclick = reveal({ rock: 'paper', paper: 'scissors', scissors: 'rock' }[secret().move]);
}

// Only the creator sees this: the one link that seats the rival as blue.
function inviteCard(id) {
  const url = `${location.origin}/?g=${id}`;
  return `<div class="invite"><b>Invite your rival</b><small>They join as blue. One link, one seat.</small>
    <img src="/api/qr?u=${encodeURIComponent(url)}" alt="invite QR">
    <button class="btn" data-copy="${url}">Copy invite link</button></div>`;
}