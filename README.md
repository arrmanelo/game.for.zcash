# Shielded Rock Paper Scissors

**Rock Paper Scissors you can't cheat at. Every move is locked on Zcash before anyone reveals.**

Zcash Build Weekend 2026 · Category V: Games & Entertainment · Zcash testnet

---

## The problem

In any online game with hidden moves, someone has to be trusted: the server, or whichever player moves second. The server can peek at both moves. A player can change their move after seeing the other one.

## How it works

1. **Seal.** You pick a move. Your browser computes `SHA-256("ZRPS1|game|player|move|salt")` with a random 128-bit salt. The move and the salt never leave your device.
2. **Lock on Zcash.** You pay 0.0001 TAZ to the game's shielded address. The memo carries the hash: `ZRPS1:<game>:<player>:<sha256>`. Once it's mined, nobody can change it: not you, not your rival, not the server.
3. **Reveal.** When both hashes are on-chain, each player reveals their move and salt. The server recomputes the hash and compares it with the one **read from the blockchain**, not with anything it stored.
4. **Try to cheat.** The "Try to cheat" button reveals a different move. It's rejected, and the attempt is recorded for everyone to see.
5. **Verify it yourself.** `/verify.html` recomputes every hash in your own browser from the on-chain commitments, without trusting the server's verdict.

## Why Zcash

- **The shielded memo is the sealed envelope.** The commitment is encrypted on-chain. Only the game wallet can read it, and it's timestamped by a block.
- **The server can't spend anything.** It holds only a **viewing key** (UFVK, view-only wallet). It can read incoming memos and nothing more.
- **Privacy for players.** Payments are shielded, so who played whom and for how much stays private.

## Security model

| Attack | What stops it |
|---|---|
| Player changes move after seeing the rival's | The hash is on-chain first, and the reveal must match it |
| Server peeks at moves | The server only ever sees hashes until the reveal |
| Server fakes a result | The public verifier recomputes everything in the browser |
| Someone opens the invite link and takes a seat | Each seat is bound to the first browser that claims it (random token in localStorage). A third visitor gets "both seats are taken" |
| Someone pays a memo for another player's seat | The server only accepts the commitment the seat holder requested |
| Commitment replayed in another game or seat | Game id and player number are inside the hash |

## Tested on Zcash testnet

Two full games played between two browsers, paid from Zingo PC on testnet:

| Game | Player 1 commit tx | Player 2 commit tx | Result |
|---|---|---|---|
| `3f90e7a0` | `8b132234d5d9ef9c0dc51bcda2ed52cdba489f87fd980de2a006bde448b31ba7` | `d8369973708688c782198432cefe37cbc3c8f8e04719e39076fd5e75b47d3d37` | Scissors beat Paper |
| `7e9a1554` | `b4c874a3c861bff466044535b2f440ca3273cf34b577e3d80f2ca76f173006c0` | `ad76deea99f7fc65b0dce69db0d2abc069e11c6ea47d14e6d46169c4094a5582` | Scissors beat Paper, 2 cheat attempts rejected |

Unit tests: `npm test` (6 passing: commitment, memo parsing, reveal check, winner, ZIP-321).

## Run it

Requirements: Node.js 20+, Docker, a Zcash testnet wallet to play with (we used [Zingo PC](https://github.com/zingolabs/zingo-pc)).

**1. Build zingolib-cli** (about 15 minutes; needs ~15 GB free disk space):

```bash
git clone https://github.com/zingolabs/zingolib.git   # we built commit 0fe604cc
cp docker/Dockerfile .
docker build -t zingolib-cli .
```

**2. Create the game's view-only wallet** from the viewing key of a testnet wallet you control. Set the birthday to a recent block height so the first sync takes about a minute:

```bash
mkdir wallet
docker run --rm -v "$PWD/wallet:/data" zingolib-cli --chain testnet --data-dir /data \
  --server https://testnet.zec.rocks:443 --viewkey <UFVK> --birthday <recent block height> --waitsync sync run
```

**3. Start the game:**

```bash
npm install
npm start          # http://localhost:3000
```

**4. Play:** press **PLAY** (you are orange), send the **invite link** to your rival (they join as blue), press **J / K / L** to pick, then **PAY IN ZINGO** opens the wallet with the payment filled in.

Settings (environment variables): `ZINGO_IMAGE`, `ZINGO_VOLUME` (wallet folder), `ZINGO_SERVER`, `COMMIT_AMOUNT`, `POLL_MS`, `PORT`.

## Code map

| File | What it does |
|---|---|
| `lib/commit.js` | Commit-reveal core: hash, memo format, verification, winner, ZIP-321 URI. Pure functions |
| `lib/chain.js` | Talks to the view-only game wallet through zingolib-cli: syncs and reads incoming memos |
| `server.js` | Games, seats, payment requests, reveal checks. Polls the chain every 20 s |
| `public/app.js` | Full-screen game UI. Computes the commitment in the browser |
| `public/verify.html` | Public verifier, recomputes everything client-side |

## Notes

- Games live in server memory: restarting the server clears them.
- The sync uses zingolib's direct connection to the indexer. Sending from the player's wallet goes over the Nym mixnet in Zingo PC.

## AI disclosure

Built with Claude Code. Game design, art direction, all testnet payments and play-testing were done by the author.
