<div align="center">

# ✂️ 📄 🪨 Shielded Rock Paper Scissors

### Rock Paper Scissors you can't cheat at.
**Every move is sealed in your browser and locked on Zcash before anyone reveals.**

![Category](https://img.shields.io/badge/Category-V%20·%20Games%20%26%20Entertainment-f4b223)
![Network](https://img.shields.io/badge/Network-Zcash%20testnet-ff7a1a)
![Tests](https://img.shields.io/badge/tests-16%20passing-2ea44f)
![Event](https://img.shields.io/badge/Zcash%20Build%20Weekend-2026-3aa6e8)

![Game screen: orange wins with scissors against paper](docs/win.jpg)

[Team](#1-team) ·
[Description](#2-project-description) ·
[Zcash Integration](#3-zcash-integration) ·
[Installation](#4-installation) ·
[Running](#5-running-the-project) ·
[Testing](#6-testing) ·
[Limitations](#7-project-limitations) ·
[Code map](#code-map)

</div>

---

## ⚡ In 30 seconds

| | |
|---|---|
| **Problem** | In an online game with hidden moves someone must be trusted: the server can peek, the second player can change their move. |
| **Solution** | Commit-reveal on Zcash. Your move's hash rides in the **encrypted memo** of a shielded payment. Once mined, nobody can change it. |
| **Proof** | 2 full games played on testnet, txids [below](#6-testing). Cheating attempts are rejected and shown to both players. |
| **Try** | `npm install && npm start` → <http://localhost:3000> (needs the [setup](#4-installation)) |

---

## 1. Team

| Name | Role |
|---|---|
| **Arman** | Solo builder: idea, game design and art direction, testnet wallets and payments, play-testing |

> **🤖 AI disclosure.** Most of the code was written with Claude Code (Anthropic) under the author's direction. The hand and room artwork was generated with Google Gemini from the author's prompts. The author chose the product, set up the testnet wallets, made every testnet payment and play-tested every flow.

> **🛠 Built during the event.** Everything in this repository was built during Build Weekend (19–20 December 2026). Reused, not written by us: [zingolib](https://github.com/zingolabs/zingolib) (built unchanged into `zingolib-cli`), Express and qrcode from npm.

## 2. Project Description

In any online game with hidden moves, someone has to be trusted: the server, or whichever player moves second. The server can peek at both moves, and the second player can change theirs after seeing the first.

**Shielded RPS removes that trust:**

| Step | What happens |
|---|---|
| 🔒 **1. Seal** | You pick a move. Your browser computes `SHA-256("ZRPS1\|game\|player\|move\|salt")` with a random 128-bit salt. The move and salt never leave your device. |
| ⛓ **2. Lock on Zcash** | You pay 0.0001 TAZ to the game's shielded address. The memo carries the hash: `ZRPS1:<game>:<player>:<sha256>`. Once mined, nobody can change it. |
| 👐 **3. Reveal** | When both hashes are on-chain, each player reveals move + salt. The server compares them with the hash **read from the blockchain**, not with anything it stored. |
| 🚨 **4. Cheating is caught** | **Try to cheat** reveals a different move. It is rejected and shown to everyone. |
| 🔍 **5. Verify yourself** | `/verify.html` recomputes every hash in your own browser from the on-chain commitments. |

```mermaid
sequenceDiagram
    participant A as 🟠 Player 1 (browser)
    participant Z as Zcash testnet
    participant S as Game server (view key only)
    participant B as 🔵 Player 2 (browser)
    A->>A: hash(move + salt)
    B->>B: hash(move + salt)
    A->>Z: shielded payment, memo = hash
    B->>Z: shielded payment, memo = hash
    S->>Z: read memos with the viewing key
    A->>S: reveal move + salt
    B->>S: reveal move + salt
    S->>S: recompute hashes = on-chain hashes? → winner
```

The UI is a full-screen cartoon arena: **you are always on the left**, your rival on the right, moves are picked with **J / K / L**.

![Picking a move, with the invite card for the rival](docs/pick.jpg)

## 3. Zcash Integration

- **Shielded memo as a sealed envelope.** Each commitment travels in the encrypted memo of a shielded payment: a ZIP-321 payment request, opened in Zingo PC with one click through the `zcash:` link. The block it lands in timestamps it.
- **View-only game wallet.** The server reads memos with **zingolib-cli** holding only a **unified full viewing key** (UFVK). It sees incoming payments and memos, **it cannot spend anything**.
- **No gambling.** The 0.0001 TAZ payment only carries the commitment. It is testnet and nothing is paid out to the winner.

### 🕶 What stays private, and who can see it

| Data | Who can see it |
|---|---|
| Your move and salt before the reveal | Only your browser |
| The commitment hash (memo) | Only the game wallet's viewing key holder (the server). Encrypted on-chain |
| Who paid, the amounts, the players' addresses | Nobody publicly: payments are shielded |
| Moves after the reveal | Everyone (needed to verify the result) |

### 🛡 Security model

| Attack | What stops it |
|---|---|
| A player changes their move after seeing the rival's | The hash is on-chain first, and the reveal must match it |
| The server peeks at moves | The server only sees hashes until the reveal |
| The server fakes the result | The public verifier recomputes everything in the browser |
| A stranger opens the invite link and takes a seat | Each seat is bound to the first browser that claims it; a third visitor gets "both seats are taken" |
| A stranger pays a memo for someone else's seat | The server only accepts the commitment the seat holder's browser requested |
| A commitment is replayed in another game or seat | The game id and player number are inside the hash |

## 4. Installation

**Requirements:** Node.js 20+, Docker (~15 GB free disk for the build), a Zcash **testnet** wallet with some TAZ. We used [Zingo PC](https://github.com/zingolabs/zingo-pc); TAZ comes from the faucet in the [Build Weekend toolkit](https://buildz.cash/#toolkit).

**Step 1. Build zingolib-cli** (about 15 minutes)

```bash
git clone https://github.com/zingolabs/zingolib.git   # we built commit 0fe604cc
docker build -t zingolib-cli -f docker/Dockerfile .
```

**Step 2. Create the game's view-only wallet.** Export the UFVK of a testnet wallet you control (it receives the moves). A recent block height as birthday makes the first sync take about a minute.

```bash
mkdir wallet
docker run --rm -v "$PWD/wallet:/data" zingolib-cli --chain testnet --data-dir /data \
  --server https://testnet.zec.rocks:443 --viewkey <UFVK> --birthday <recent block height> --waitsync sync run
```

**Step 3. Install the app**

```bash
npm install
```

## 5. Running the Project

```bash
npm start          # http://localhost:3000
```

| # | Do this |
|---|---|
| 1 | Press **PLAY**. You are 🟠 orange. |
| 2 | Send the **invite link** or QR (bottom-left card) to your rival. They open it in another browser and join as 🔵 blue. |
| 3 | Each player presses **J / K / L** (scissors / paper / rock), then **PAY IN ZINGO** and confirms in the wallet. |
| 4 | After 1–3 minutes both ✅ ticks appear. Press **REVEAL** (or first try **Try to cheat**). |
| 5 | Open **Verifier** to recompute the result yourself. |

<details>
<summary><b>⚙️ Settings (environment variables)</b></summary>

| Variable | Meaning | Default |
|---|---|---|
| `PORT` | Web server port | `3000` |
| `ZINGO_IMAGE` | Docker image with zingolib-cli | `zingolib-cli` |
| `ZINGO_VOLUME` | Folder with the view-only wallet | `./wallet` |
| `ZINGO_SERVER` | Lightwalletd server | `https://testnet.zec.rocks:443` |
| `COMMIT_AMOUNT` | Payment per move, TAZ | `0.0001` |
| `POLL_MS` | How often the chain is checked | `20000` |

</details>

## 6. Testing

```bash
npm test           # 16 tests, no wallet or network needed
```

**✅ Played on Zcash testnet** between two browsers, paid from Zingo PC:

| Game | Player 1 commit tx | Player 2 commit tx | Result |
|---|---|---|---|
| `3f90e7a0` | `8b132234d5d9ef9c0dc51bcda2ed52cdba489f87fd980de2a006bde448b31ba7` | `d8369973708688c782198432cefe37cbc3c8f8e04719e39076fd5e75b47d3d37` | Scissors beat Paper |
| `7e9a1554` | `b4c874a3c861bff466044535b2f440ca3273cf34b577e3d80f2ca76f173006c0` | `ad76deea99f7fc65b0dce69db0d2abc069e11c6ea47d14e6d46169c4094a5582` | Scissors beat Paper, **2 cheat attempts rejected** |

| Suite | What it proves |
|---|---|
| `test/commit.test.js` (6) | Commitment, memo format, reveal check, winner rules, ZIP-321 URI |
| `test/server.test.js` (10) | The whole game over HTTP against a fake chain: a third browser can't take a seat (409); nobody can pay for or reveal someone else's seat (403); a stranger's memo for a seat is ignored; a locked move can't be replaced; nobody reveals before both moves are on-chain; a changed move or wrong salt is rejected and recorded as cheating; honest reveals decide the winner and the published reveals recompute to the on-chain hashes |

## 7. Project Limitations

| Limitation | Details |
|---|---|
| 💾 Games live in server memory | Restarting the server clears them. No database |
| 💻 Local only | Runs on the player's own machine; no public deployment |
| 🧭 The server is still a coordinator | It cannot fake moves or results (the verifier checks), but it could refuse to serve a game or delay a reveal |
| ⏳ A player can stall | If a rival never reveals, there is no timeout or forfeit yet |
| 👁 Commitments are visible to the game wallet | The viewing key holder sees hashes (not moves) before the reveal |
| 🐢 Slow by design | Each move waits for a block (1–3 min); the chain is polled every 20 s |
| 👛 Tested with one wallet | Payments were made from Zingo PC; other ZIP-321 wallets should work but were not tested |

## Code map

| File | What it does |
|---|---|
| [`lib/commit.js`](lib/commit.js) | Commit-reveal core: hash, memo format, verification, winner, ZIP-321 URI. Pure functions |
| [`lib/chain.js`](lib/chain.js) | Talks to the view-only game wallet through zingolib-cli: syncs and reads incoming memos |
| [`server.js`](server.js) | Games, seats, payment requests, reveal checks. Polls the chain every 20 s |
| [`public/app.js`](public/app.js) | Full-screen game UI. Computes the commitment in the browser |
| [`public/verify.html`](public/verify.html) | Public verifier; recomputes everything client-side |
| [`docker/Dockerfile`](docker/Dockerfile) | Builds `zingolib-cli` from the zingolib source |
| [`test/`](test/) | Unit tests and server tests with a fake chain |
