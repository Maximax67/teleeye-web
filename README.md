# TeleEye web

A team client for Telegram **bots**: read the chats your bots can see, follow forum topics and reply
threads, and answer from a phone or a desktop. It is a static single-page app (Vite, React, TypeScript,
Tailwind) that talks only to the TeleEye API.

## Before you deploy

This frontend needs the matching API changes: `teleeye-api-v2.patch`, then `teleeye-api-folders.patch`.
Follow `API_CHANGES.md`, which the patches add to the API repository. In short, in this order:

1. Back up the database, then run `alembic upgrade head` in the API project **before** the new API code
   starts.
2. Push this code to the web repository's `main` branch, then build and deploy the API image. Its
   Dockerfile clones that branch, runs `pnpm install --frozen-lockfile && pnpm build` and serves `out/`.
3. Once: run `python -m scripts.backfill_orphan_messages --dry-run`, then without `--dry-run`, to bring back
   the messages that are in the database but were never shown.

## Develop

Requires Node 22+ and pnpm (`corepack enable`).

```bash
pnpm install
pnpm dev            # http://localhost:5173, proxies /api to http://127.0.0.1:8000
```

For a local backend with seeded demo chats and a fake Telegram, run `python -m dev.run --reset` in the API
repository (users `admin`, `alice`, `bob`; password `Dev-pass-123`).

## Check

```bash
pnpm type-check
pnpm lint
pnpm test
pnpm format:check
pnpm build
```

## Configuration

`VITE_API_URL` (or `NEXT_PUBLIC_API_URL`) sets the default API address baked into the build; it is `/api`
when unset. A different address can also be entered on the sign-in screen.

## Using it

- **Connect a bot:** Settings → Bots → paste the token from @BotFather, then open **Message delivery** and
  turn it on. Without it, no new messages arrive.
- **Groups:** turn the bot's privacy mode off (`/setprivacy` in @BotFather) and re-add it to the group,
  otherwise it only receives commands, replies to it and mentions.
- **Teammates:** Settings → Bots → **Team access** shares a bot's chats with another account.
- **Pin, archive, mark as read:** right-click a chat (long-press on a phone).
- **Folders:** pick **Add to folder…** in the same menu, or go to Settings → Folders. Up to 20 folders of 200
  chats each. Pins, the archive and folders belong to your account and follow you to other devices.
- **Safe mode:** Settings → **Safe mode** removes the message box on this device, so nothing is sent by
  accident. A shield in the chat header shows that it is on.

## Limits that come from the Telegram Bot API

- A bot only sees what Telegram sends it. There is no history from before it joined.
- Telegram does not tell bots when a message is deleted.
- Reactions are not shown: Telegram sends them only to admin bots that ask for them, and TeleEye
  does not collect them yet.
- Files over 20 MB cannot be downloaded through a bot.
- Custom emoji and animated stickers show as a plain emoji or a still picture.

## Code

`docs/ARCHITECTURE.md` describes the structure and behaviour, `docs/API_CONTRACT.md` the API it relies on.
Bot API types are generated from `scripts/data/botapi-spec.json` (`pnpm gen:botapi`).
