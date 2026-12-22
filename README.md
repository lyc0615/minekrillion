# MineKrillion · Puffer Party

A Minecraft-themed **Krillion** multiplayer category game inspired by `krillion.io/party`, built as a pure static site so it hosts free on **GitHub Pages** with zero backend server required.

## Features
- **Puffer Party Multiplayer (2–16 players)**: Real online peer-to-peer rooms using 4-letter room codes or shareable `?room=CODE` invite links, plus instant same-origin tab sync for local testing.
- **Authentic Krillion Rules**: Shared hidden random fuse (`10–30s` with an `8s` floor by default), no repeated answers per question, rarity tiers (`Plankton`, `Too Clever`, `Schooler`, `Rare`, `Deep Cut`, `One in a Krillion`), extra-heart rarity meter (`2` starting hearts, up to `5`), live typing previews, and room chat.
- **40 Curated Minecraft Categories**: Covering mobs, blocks, biomes, structures, loot, enchantments, potions, redstone, crafting, copper variants, 1.21 Tricky Trials, and Pale Garden.
- **Smart Minecraft Bots**: Instant solo/fill play across `1v1`, `3s`, `4–6`, and `8–10` tables, plus local browser quick-play rating.
- **Bonus Daily Dive**: 7-prompt daily Minecraft seed with a 25-second shot clock, bedrock depth tracker, and shareable emoji recap card.
- **Krillion Pixel UI**: VT323 pixel typography, ocean monument reef canvas background, chromatic-aberration hero title, CRT scanlines, 9 pixel-art Minecraft buddies, and procedural 8-bit Web Audio SFX.

## Host on GitHub Pages in 60 Seconds
1. Push this repository to GitHub (branch `main`).
2. Open your repository **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **GitHub Actions**.
4. Wait ~45 seconds for the workflow to complete, then share the live URL with friends!

## Local Development
```bash
npm install
npm run validate   # verify trivia packs & matcher
npm run dev        # start Vite dev server on http://127.0.0.1:8080
npm run build      # build static bundle to ./dist
```

*Note: Fan-made game inspired by Krillion and Minecraft. Not affiliated with Mojang, Microsoft, or krillion.io.*
