# Shielded Rock Paper Scissors

**Rock Paper Scissors you can't cheat at. Every move is locked on Zcash before anyone reveals.**

**Category:** V · Games & Entertainment · **Network:** Zcash testnet · Zcash Build Weekend 2026

---

## 1. Team

| Name | Role |
|---|---|
| TEAM_MEMBER_NAME | Solo builder: idea, game design and art direction, testnet wallets and payments, play-testing |

**AI disclosure.** Most of the code was written with Claude Code (Anthropic) under the author's direction. The hand and room artwork was generated with AI image tools from the author's prompts. The author chose the product, set up the testnet wallets, made every testnet payment and play-tested every flow.

**Built during the event.** Everything in this repository was built during Build Weekend (19–20 December 2026). Reused, not written by us: [zingolib](https://github.com/zingolabs/zingolib) (built unchanged into `zingolib-cli`), Express and qrcode from npm.

## 2. Project Description

In any online game with hidden moves, someone has to be trusted: the server, or whichever player moves second. The server can peek at both moves, and the second player can change theirs after seeing the first.

Shielded RPS removes that trust with commit-reveal on Zcash:

1. **Seal.** You pick a move. Your browser computes `SHA-256("ZRPS1|game|player|move|salt")` with a random 128-bit salt. The move and the salt never leave your device.
2. **Lock on Zcash.** You pay 0.0001 TAZ to the game's shielded address. The memo carries the hash: `ZRPS1:<game>:<player>:<sha256>`. Once it is mined, nobody can change it: not you, not your rival, not the server.
3. **Reveal.** When both hashes are on-chain, each player reveals their move and salt. The server recomputes the hash and compares it with the one **read from the blockchain**, not with anything it stored.
4. **Cheating is caught.** The "Try to cheat" button reveals a different move. It is rejected and the attempt is shown to everyone.
5. **Verify it yourself.** `/verify.html` recomputes every hash in your own browser from the on-chain commitments, without trusting the server's verdict.

The UI is a full-screen cartoon arena: you are always on the left, your rival on the right, moves are picked with J / K / L.

## 3. Zcash Integration

- **Shielded memo as a sealed envelope.** Each move's commitment travels in the encrypted memo of a shielded payment (ZIP-321 payment request, opened in Zingo PC with one click via the `zcash:` link). The block it lands in timestamps it.
- **View-only game wallet.** The server reads memos with **zingolib-cli** holding only a **unified full viewing key** (UFVK). It can see incoming payments and memos; it cannot spend anything.
- **What stays private, and who can see it:**

| Data | Who can see it |
|---|---|
| Your move and salt before the reveal | Only your browser |
| The commitment hash (memo) | The game wallet's viewing key holder (the server). It is encrypted on-chain |
| Who paid, the amounts, the players' addresses | Nobody publicly: payments are shielded |
| Moves after the reveal | Everyone (needed to verify the result) |

- **No gambling.** The 0.0001 TAZ payment only carries the commitment. Nobody wins money: it is testnet, and the stake is never paid out.

**Security model**

| Attack | What stops it |
|---|---|
| A player changes their move after seeing the rival's | The hash is on-chain first, and the reveal must match it |
| The server peeks at moves | The server only ever sees hashes until the reveal |
| The server fakes the result | The public verifier recomputes everything in the browser |
| A stranger opens the invite link and takes a seat | Each seat is bound to the first browser that claims it (a random token in localStorage); a third visitor gets "both seats are taken" |
| A stranger pays a memo for someone else's seat | The server only accepts the commitment that the seat holder's browser requested |
| A commitment is replayed in another game or seat | The game id and player number are inside the hash |

## 4. Installation

Requirements: Node.js 20+, Docker (~15 GB free disk to build), and a Zcash **testnet** wallet with some TAZ (we used [Zingo PC](https://github.com/zingolabs/zingo-pc); TAZ from the testnet faucet listed in the [Build Weekend toolkit](https://buildz.cash/#toolkit)).

**1. Build zingolib-cli** (about 15 minutes):

```bash
git clone https://github.com/zingolabs/zingolib.git   # we built commit 0fe604cc
docker build -t zingolib-cli -f docker/Dockerfile .
```

**2. Create the game's view-only wallet.** Export the UFVK of a testnet wallet you control (this wallet receives the moves). Use a recent block height as the birthday so the first sync takes about a minute:

```bash
mkdir wallet
docker run --rm -v "$PWD/wallet:/data" zingolib-cli --chain testnet --data-dir /data \
  --server https://testnet.zec.rocks:443 --viewkey <UFVK> --birthday <recent block height> --waitsync sync run
```

**3. Install the app:**

```bash
npm install
```

## 5. Running the Project

```bash
npm start          # http://localhost:3000
```

1. Press **PLAY**. You are orange.
2. Send the **invite link** (bottom-left card) to your rival. They open it in another browser and join as blue.
3. Each player presses **J / K / L** (scissors / paper / rock), then **PAY IN ZINGO** and confirms the payment in the wallet.
4. After 1–3 minutes both green ticks appear. Press **REVEAL** (or first try **Try to cheat**).
5. Open **Verifier** to recompute the result yourself.

Settings (environment variables): `ZINGO_IMAGE`, `ZINGO_VOLUME` (wallet folder), `ZINGO_SERVER`, `COMMIT_AMOUNT`, `POLL_MS`, `PORT`.

## 6. Testing

```bash
npm test           # 6 unit tests: commitment, memo parsing, reveal check, winner, ZIP-321 URI
```

**Played on Zcash testnet** between two browsers, paid from Zingo PC:

| Game | Player 1 commit tx | Player 2 commit tx | Result |
|---|---|---|---|
| `3f90e7a0` | `8b132234d5d9ef9c0dc51bcda2ed52cdba489f87fd980de2a006bde448b31ba7` | `d8369973708688c782198432cefe37cbc3c8f8e04719e39076fd5e75b47d3d37` | Scissors beat Paper |
| `7e9a1554` | `b4c874a3c861bff466044535b2f440ca3273cf34b577e3d80f2ca76f173006c0` | `ad76deea99f7fc65b0dce69db0d2abc069e11c6ea47d14e6d46169c4094a5582` | Scissors beat Paper, 2 cheat attempts rejected |

Seat protection was checked through the API: the creator gets seat 1, the first invitee seat 2, a third browser gets HTTP 409, and a foreign token asking to pay for seat 2 gets HTTP 403.

## 7. Project Limitations

- **Games live in server memory.** Restarting the server clears them. There is no database.
- **Local only.** It runs on the player's own machine; there is no public deployment.
- **The server is still a coordinator.** It cannot fake moves or results (the verifier checks them), but it could refuse to serve a game or delay a reveal.
- **A player can stall.** If a rival never reveals, there is no timeout or forfeit yet.
- **Commitments are visible to the game wallet.** Anyone holding its viewing key sees the hashes (not the moves) before the reveal.
- **Slow by design.** Each move waits for a block (1–3 minutes) and the chain is polled every 20 s.
- **Tested with one wallet.** Payments were made from Zingo PC; other ZIP-321 wallets should work but were not tested.

## Code map

| File | What it does |
|---|---|
| `lib/commit.js` | Commit-reveal core: hash, memo format, verification, winner, ZIP-321 URI. Pure functions |
| `lib/chain.js` | Talks to the view-only game wallet through zingolib-cli: syncs and reads incoming memos |
| `server.js` | Games, seats, payment requests, reveal checks. Polls the chain every 20 s |
| `public/app.js` | Full-screen game UI. Computes the commitment in the browser |
| `public/verify.html` | Public verifier; recomputes everything client-side |
| `docker/Dockerfile` | Builds `zingolib-cli` from the zingolib source |
