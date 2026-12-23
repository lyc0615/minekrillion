# SciKrillion · Puffer Party

A General Science (up to **Pearson Edexcel IAL Unit 1**) **Krillion** multiplayer category game inspired by `krillion.io/party`, built as a pure static site so it hosts free on **GitHub Pages** with zero backend server required.

## Features
- **Puffer Party Multiplayer (2–16 players)**: Real online peer-to-peer rooms using 4-letter room codes or shareable `?room=CODE` invite links, plus instant same-origin tab sync for local testing.
- **Custom Puffer & Authentic Krillion Rules**: Features a custom framed puffer centerpiece with escalating spikes, live explosion fuse timer (`TIMER: ON` by default, or classic hidden mode), customizable `MIN FUSE`, `MAX FUSE`, `TURN TIME`, and `PTS / EXTRA ♥` room rules, no repeated answers per question, rarity tiers (`Plankton`, `Too Clever`, `Schooler`, `Rare`, `Deep Cut`, `One in a Krillion`), non-advancing `"Not in list"` rejections, and non-auto-entered `DID YOU MEAN:` Tab/click typo hints.
- **60 Curated Science & IAL Unit 1 Categories**: Covering Physics Unit 1 (mechanics, SUVAT, materials, fluids/viscosity, waves, electricity), Chemistry Unit 1 (atomic structure, bonding, alkanes/alkenes, stoichiometry, energetics), Biology Unit 1 (biological molecules, membranes, circulatory system, DNA/genetics, enzymes, plants), Earth & Space, Lab & Scientists, and Science Challenges.
- **Smart Science Bots**: Instant solo/fill play across `1v1`, `3s`, `4–6`, and `8–10` tables, plus local browser quick-play rating.
- **Bonus Daily Dive**: 7-prompt daily science seed with a 25-second shot clock, per-answer result reveal cards, expandable tier-grouped Dive Log, ocean depth zone tracker, and shareable emoji recap card.
- **Krillion Pixel UI**: Self-hosted VT323 pixel typography, abyssal underwater research lab canvas background, chromatic-aberration hero title, CRT scanlines, 9 pixel-art science buddies, and procedural 8-bit Web Audio SFX.

## Host on GitHub Pages in 60 Seconds
1. Push this repository to GitHub (branch `main`).
2. Open your repository **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **GitHub Actions**.
4. Wait ~45 seconds for the workflow to complete, then share the live URL with friends!

## Local Development
```bash
npm install
npm run validate   # verify trivia packs & science matcher
npm run dev        # start Vite dev server on http://127.0.0.1:8080
npm run build      # build static bundle to ./dist
```

*Note: Fan-made educational trivia game inspired by Krillion. Not affiliated with Pearson or krillion.io.*
