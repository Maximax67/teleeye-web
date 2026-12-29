# TeleEye web — architecture & UX spec

A team client for Telegram **bots**: the API proxies bots, logs every update to a database, and admins
read (and, if allowed, reply to) any chat the connected bots can see. This frontend is a **static SPA**
(Vite + React 19 + TypeScript strict + Tailwind 4 + Zustand) that talks only to the TeleEye API
(`docs/API_CONTRACT.md`). Bot API object shapes come from <https://core.telegram.org/bots/api>
(current: **Bot API 10.5**; machine-readable copy in `scripts/data/botapi-spec.json`).

Goals, in order: **never lose or hide a message** · feels instant · comfortable on a phone _and_ a desktop ·
renders every Bot API object gracefully (unknown ⇒ fallback, never a crash).

---

## 1. Deployment constraints (do not break)

- The API's Dockerfile does: `git clone` this repo → `NODE_ENV=production pnpm install --frozen-lockfile && pnpm build`
  → copies **`out/`** into FastAPI's `StaticFiles(directory=…, html=True)` mounted at `/` (no SPA fallback).
  Therefore: `build.outDir = 'out'`, `base: './'`, **hash routing**, and **everything needed by `pnpm build` must be
  in `dependencies`** (pnpm skips devDependencies when `NODE_ENV=production`). `package.json` keeps scripts
  `build`, `type-check` (`tsc --noEmit`), `lint`, `format`, `format:check`, plus `dev`, `test`.
- Keep `packageManager` and the `pnpm-workspace.yaml` format of the old repo (add `esbuild: true` to `allowBuilds`).
- Default API URL: `import.meta.env.VITE_API_URL || process.env.NEXT_PUBLIC_API_URL || '/api'` (vite `define`);
  users may override it at runtime on the sign-in screen, persisted in localStorage (Settings → About shows it).
- Legacy: old links `/?chatId=123` → on boot redirect to `#/c/123`. Old `/login`, `/signup`, `/reset-password`
  paths get tiny redirect stubs emitted into `out/` by `scripts/post-build.mjs`.
- No inline scripts (strict CSP): theme bootstrap lives in `public/theme-init.js`. Production `index.html`
  carries a CSP `<meta>` (`default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src *;
style-src 'self' 'unsafe-inline'`). No service worker for now. PWA manifest + icons are static files in `public/`.
- Viewport: `width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content`.
  **Never** `user-scalable=no`.

## 2. Repository layout

```
index.html  vite.config.ts  tsconfig.json  eslint.config.mjs  .prettierrc.js  package.json
public/            favicon.svg, icons, manifest.webmanifest, theme-init.js
scripts/           gen-botapi-types.mjs, data/botapi-spec.json, post-build.mjs
src/
  main.tsx  App.tsx                       providers, route table, global banners
  styles/index.css                        Tailwind + design tokens (CSS variables)
  api/        http.ts errors.ts types.ts endpoints/{auth,users,bots,chats,files}.ts index.ts
  botapi/     types.generated.ts index.ts (Message = API shape, helpers) kinds.ts service.ts preview.ts
  lib/        router.ts storage.ts idb.ts format.ts url.ts text.ts hooks/*
  ui/         primitives (Button, IconButton, Avatar, Dialog, Sheet, Menu, Toast, Spinner, Skeleton, Switch,
              Segmented, TextField, Badge, Tooltip, EmptyState, Banner, …)
  stores/     auth.ts settings.ts bots.ts chats.ts threads.ts messages.ts (+ sync/poll helpers)
  features/
    auth/  shell/  chats/  topics/  conversation/  messages/  settings/
  test/       setup.ts, fixtures/, fakeApi.ts
docs/         ARCHITECTURE.md API_CONTRACT.md
```

Path alias `@/` → `src/`. One component per file, named exports, no default exports except lazy routes.
Strict TS (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` **off**), no `any` (use `unknown`).

## 3. Routing (hash, custom `useSyncExternalStore` router in `lib/router.ts`)

```
#/                                   home (desktop: chat list + empty state; mobile: chat list)
#/c/:chatId                          chat. forum chat → topic list; other chats → conversation
#/c/:chatId/t/:topicId               forum topic (General = 1)     ·  /t/all = whole-chat timeline (P2)
#/c/:chatId/r/:rootId                reply thread of a non-forum chat (panel ≥1100px, full screen below)
…?m=<messageId>                      focus (jump to + highlight) a message inside the current scope
#/archive                            archived chats (in the chat list column)
#/settings[/bots|folders|profile|sessions|appearance|about]
#/login  #/signup  #/reset-password?email=…
```

`navigate(to, {replace?})`, `useRoute()` (parsed), `buildHref()`. Every navigation pushes a history entry so the
browser/Android back button walks chats → topics → conversation. A header "back" arrow uses `history.back()`
when the previous entry is inside the app, otherwise navigates to the parent route with `replace`.
Unauthenticated users only reach `#/login|signup|reset-password`; after login return to the wanted route.

## 4. Data model & stores (Zustand; every store is plain TS, testable without React)

Everything talks to an injectable `Api` (`api/index.ts`), so tests use `test/fakeApi.ts`.

| Store                  | Holds                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------ |
| `auth`                 | `user`, `status: 'booting'                                                                                   | 'anon' | 'authed'`, `login/register/logout/logoutAll`, token refresh. **Log out only when refresh itself fails (401/403) — never on network errors or 5xx.** |
| `settings` (persisted) | theme `light                                                                                                 | dark   | system`, text size, wallpaper, `enterToSend`, sidebar width, API URL                                                                                |
| `bots`                 | the user's bots (`/telegram/bots`), `myBotIds`, selected **bot filter** (`botIds[]`, empty = all, persisted) |
| `chats`                | normalized `byId`, ordered `ids`, paging, filters (`search`, `chatTypes`, bots), sync state (§5)             |
| `threads`              | per-chat `ThreadDto[]` (topic list / reply roots) with client-side name derivation (§6)                      |
| `organizer`            | pins, archive, folders and unread badges (§11)                                                               |
| `messages`             | normalized `cache['{chatId}:{id}']`, per-scope **windows**, optimistic sends (§5)                            |

A **scope** = one message list: `{ chatId, thread: {kind:'topic', id} | {kind:'reply', id} | {kind:'all'} }`
→ key `c{chatId}`, `c{chatId}:t{id}`, `c{chatId}:r{id}`. A **window** = `{ ids: number[] (sorted asc, contiguous in the
server's ordering), hasOlder, hasNewer }` where both flags come from the server verbatim.
Rules that fix the old "missing messages" class of bugs:

1. A window is _contiguous by construction_: pages are merged only when they overlap/adjoin the window (by the
   ids actually returned); a jump (`around_id`, "go to latest") **replaces** the window. No gap banners, no
   id arithmetic, no "N messages missing" — ids are not contiguous.
2. Key everything by `(chatId, messageId)`.
3. Never cache a failure as data (a 429/5xx/network error is _not_ "no avatar", "no file" or "no messages").
4. Changing the bot filter clears `chats`, `threads` and `messages` (visibility depends on it) and refetches.
5. The server order is not trusted: always sort by `message_id`.
6. Windows are capped (~600 ids); trim the end farthest from the viewport and set `hasOlder/hasNewer = true`.

## 5. Freshness: sync, polling, optimistic sends, read state

Polling pauses while `document.hidden` or offline and resumes immediately on `visibilitychange`/`online`.
Errors back off 2s→60s (jittered); a 429 waits `Retry-After`; ≥2 consecutive failures raise a global
"Reconnecting…" banner which clears on the next success. Every loop is abortable and de-duplicated (one in-flight request per loop).

| Loop                 | Cadence                                        | What                                                                                                                                                                                                       |
| -------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| chats sync           | 5 s                                            | `GET /chats/sync?since=serverTime−15` → merge `ChatDto`s, re-sort; if `truncated` → refetch list. If the endpoint is missing (404) fall back to refetching page 1 every 10 s. Full `refresh()` every 60 s. |
| conversation tail    | 3 s while `!hasNewer`                          | `GET …/messages?after_id=<max id>&limit=200`, repeat until caught up; append.                                                                                                                              |
| conversation refresh | 15 s                                           | re-fetch the newest page and merge **by id, replacing** changed items (catches edits and late-linked messages).                                                                                            |
| threads              | on open + 15 s while the topic list is visible | `GET …/threads`                                                                                                                                                                                            |

**Optimistic send**: `send(text)` inserts a pending message with a negative temp id (`status:'sending'`,
`from` = chosen bot, `date` = now), POSTs, then swaps it for the returned `MessageDto` (dedupe if the tail
poll already delivered the real one — match by real id). Failure ⇒ `status:'failed'` with Retry / Discard;
a failed send is never auto-retried (it may have reached Telegram). Pending messages render at the end of the
live-edge window only. Composer disabled when `!chat.can_send` (reason shown).

**Read tracking**: while the tab is visible+focused, an `IntersectionObserver` tracks the newest fully visible
_incoming_ message; debounced ~700 ms → `PUT …/messages/read {message_thread_id (forum topics only), message_id}`;
apply the returned counts to the chat/thread. Monotonic, fire only when it advances. Unread chat list badge = `chat.unread_count`.
Opening a scope with unread messages: load `around_id = pointer`, place an **"N new messages" divider** before
the first message with `id > pointer` (not from our bots) and scroll it near the top; with no unread (or no
pointer) open at the bottom. A "scroll to bottom" FAB shows the scope's unread count.

## 6. Topics, threads and names

- **Forum chat** (`chat.is_forum`): classify a message by `effectiveTopic(m) = m.is_topic_message ? (m.message_thread_id ?? 1) : 1`.
- **Topic name** = server `ThreadDto.name` ?? derived locally, in this order (and keep the best known per chat):
  1. newest `forum_topic_edited.name` for that topic; 2. `forum_topic_created.name` on the message whose id == topic id;
  2. `reply_to_message.forum_topic_created.name` embedded in _any_ message of that topic (a non-reply message in a
     topic carries the topic-creation message as `reply_to_message` — the key trick that names topics the bot never saw created);
  3. `"General"` for 1, else `"Topic {id}"`. Also derive `icon_color`, `is_closed` (closed/reopened), `is_hidden`.
- **Hide the pseudo-reply**: in a forum chat, a message whose `reply_to_message` is the topic-creation message (it
  has `forum_topic_created`, or `reply_to_message.message_id === message_thread_id`) must **not** render a quote.
- Topic list item: coloured circle (`icon_color`) with the topic's first letter/emoji, name, last-message preview with
  sender, time, unread badge, lock if closed. General is pinned first, the rest by last activity.
- Non-forum chats: `/threads` returns reply roots with `message_count`; roots show a "💬 N replies" chip that opens
  `#/c/:id/r/:root` (right panel ≥1100px, otherwise full screen). Reply threads have no unread state; the composer
  there replies to the root by default.
- Direct-messages topics (`direct_messages_topic`) are out of scope for v1: they render as normal messages.

## 7. Layout & responsive behaviour

Breakpoints: **<768** phone (single pane drill-down) · **768–1099** tablet/small desktop (chat list | main) ·
**≥1100** desktop (chat list | topics column (forum chats only) | conversation | optional thread panel).

- Phone: `#/` chat list → `#/c/:id` (forum: topics) → `#/c/:id/t/:t` conversation. Full-height panes using `100dvh`,
  `env(safe-area-inset-*)`, ≥44 px touch targets, ≥16 px inputs (no iOS zoom), bottom composer follows the keyboard
  (`visualViewport` listener sets `--vvh`; `interactive-widget=resizes-content` covers Chrome Android).
- 768–1099: for a forum chat the main pane first shows the topic list; choosing a topic shows the conversation with a
  back arrow to the topic list.
- ≥1100: forum chat ⇒ topics column always visible; `#/c/:id` for a forum chat auto-selects General with `replace`.
- Desktop sidebar width is drag-resizable (280–480 px, persisted); `Esc` goes back/closes panels; `Ctrl/⌘+K` focuses search;
  `Alt+↑/↓` previous/next chat; Enter sends (Shift+Enter newline) when `enterToSend`, else Ctrl/⌘+Enter. Touch devices default to Enter = newline.

## 8. Message rendering (all Bot API kinds)

`features/messages` renders a `Message` with a **kind registry**: the first matching renderer wins, found by
_field presence_ (not only `message_type`): text · photo · video · animation · audio · voice · video_note · document ·
sticker · location · venue · contact · poll · dice · checklist · paid_media · story · invoice · game · giveaway ·
passport · service · **unknown** (fallback card listing present field names + "View JSON"). A **unit test iterates every
`Message` field in `botapi-spec.json` and asserts it is classified** (content kind, service message, or explicit
"ignored/meta" list), so a new Bot API version cannot silently drop content.

- Text: `MessageEntity` renderer on UTF-16 offsets (JS string indices), correct for nested/overlapping/adjacent entities
  (segment-boundary algorithm, not recursive slicing): bold, italic, underline, strikethrough, spoiler (click to reveal),
  code, pre (+language, copy), blockquote / expandable_blockquote, url, text_link, mention, hashtag, cashtag,
  bot_command, email, phone_number, text_mention, custom_emoji (render the underlying emoji), bank_card_number,
  ton_address, date_time (formatted with `Intl`). Links: only `http(s)`, `tg:`, `mailto:`, `tel:` are navigable
  (`rel="noopener noreferrer"`, `target="_blank"`); everything else renders as plain text. 1–3 emoji-only messages render large.
- Chrome around the content: forward header (`forward_origin`: user / hidden_user / chat / channel), reply quote
  (`reply_to_message`, `quote`, `external_reply`, story/checklist/poll-option replies; click jumps), `via_bot`,
  `sender_tag`, `author_signature`, "edited" (`edit_date`), `has_protected_content`, `show_caption_above_media`,
  `reply_markup` (inline keyboard shown as non-interactive chips; only `url` buttons are links), album grouping by
  `media_group_id` (mosaic), sender grouping, day separators, big-emoji, "seen by bots" in the context menu.
- Media must **reserve its box before loading** (`aspect-ratio` from `width/height`; fixed boxes for stickers / video notes /
  documents) so loading never shifts the scroll position.
- **Media policy** (the API rate-limits and Telegram `getFile` caps at **20 MB**): auto-load only photos (medium size),
  thumbnails, avatars and static/video stickers ≤300 KB — and only when within ~600 px of the viewport. Videos, audio, voice,
  documents and GIFs load on demand (click) with progress. Concurrency-limited queue (4), LRU of object URLs (revoke on evict),
  IndexedDB cache for immutable files (key = `file_unique_id`, never for failures), avatars cached with a 24 h TTL,
  negative results only for 404 (1 h in memory). Files > 20 MB show "Too large for the Bot API" instead of a doomed request.
  `.tgs` stickers use their thumbnail. Voice uses Ogg/Opus; detect `canPlayType` and offer download when unsupported (iOS Safari).
  `html`/`svg`/`xml` blobs are never navigated to — download only.
- Service messages render as centred chips via an exhaustive formatter (`botapi/service.ts`): members joined/left, title/photo
  changes, pins, forum topic created/edited/closed/reopened/hidden, auto-delete timer, boosts, video chats, payments, gifts,
  giveaways, suggested posts, checklist events, etc. Unknown service fields fall back to a generic chip with the field name.
- `botapi/preview.ts` → one-line previews for the chat list ("📷 Photo", "🎤 Voice message 0:12", "Alice joined the group"…).

## 9. Design system

Telegram-like ergonomics, original look. Light + dark (`data-theme` on `<html>`, system by default, no flash).
Tokens are CSS variables declared once in `styles/index.css` and exposed to Tailwind via `@theme`:

| token                                    | light                                                                    | dark                              |
| ---------------------------------------- | ------------------------------------------------------------------------ | --------------------------------- |
| `--bg` / `--bg-subtle` / `--bg-elevated` | `#fff` / `#f4f5f7` / `#fff`                                              | `#0e1014` / `#14171c` / `#1a1e25` |
| `--border`                               | `#e4e7ec`                                                                | `#262b34`                         |
| `--fg` / `--fg-muted` / `--fg-subtle`    | `#14171c` / `#667085` / `#98a2b3`                                        | `#e8eaee` / `#9aa4b2` / `#6b7480` |
| `--accent` / `--accent-fg`               | `#2b7fff` / `#fff`                                                       | `#4c9aff` / `#0b1220`             |
| `--bubble-in` / `--bubble-out`           | `#fff` / `#d9e9ff`                                                       | `#1f252d` / `#244a7e`             |
| `--danger` / `--success` / `--warning`   | `#e5484d` / `#2fa56b` / `#d98a00`                                        | brighter variants                 |
| sender colours                           | 8 hues picked by `id % 8`, each with light/dark variant (`--sender-0…7`) |

Typography: Inter variable (`@fontsource-variable/inter`), system fallback; message text 15 px/1.4, UI 14–15 px, inputs 16 px;
text-size setting scales the root. Radii: bubbles 16 px (tail corner 4 px), controls 10 px, cards 14 px. Wallpaper is CSS-only
(subtle gradient + tiled inline-SVG doodle at low opacity; options none/plain/gradient/doodles). Motion is short (120–200 ms),
disabled under `prefers-reduced-motion`. Focus rings always visible (`:focus-visible`). Skeletons instead of spinners for lists.
All icon-only buttons have `aria-label`; the message list has `role="log"`; menus/dialogs trap focus and restore it.
Chat list items ≥ 64 px, rows are links (`<a href="#/c/…">`) so middle-click / long-press work.

## 10. Quality gates

- `pnpm type-check`, `pnpm lint`, `pnpm test` (Vitest + Testing Library, jsdom), `pnpm build`, `pnpm format:check` all green.
- Required unit tests: entity renderer (nested/overlap/emoji surrogate pairs), message classification against the spec,
  service formatter, topic-name derivation (all 4 sources + pseudo-reply hiding), window merge/trim/jump, polling with fake
  timers (backoff, 429, visibility pause), optimistic send (success / failure / duplicate delivery), read tracking monotonicity,
  router, URL sanitiser, media queue (concurrency, LRU eviction, no negative caching of 429).
- Every `Message` field of the Bot API specification must render (generated minimal, full and per-union-member
  values, with media loading, missing and failed): no crash, no invalid HTML, no "undefined" on screen.
- Visual QA with Playwright against the dev harness (`teleeye-api/dev`) at 390×844 and 1440×900, light and dark.
- Error handling: every list has loading / empty / error(+retry) states; API `detail` is shown to the user, never "Request failed".

## 11. Organizing chats and safe mode

- **Where it lives.** Pins, archive and folders are per user on the server (`stores/organizer.ts`), so they
  follow the account. The store is optimistic: it applies a change at once, rolls it back if the request
  fails, serialises requests per chat and ignores polls that started before a change. If `GET /folders`
  answers 404 (an older API), the menus and folder UI stay hidden.
- **Order.** Pinned chats (latest pin first), then by last message. The chat list is paginated, so a list
  only shows chats down to the point it has been read to; chats known from elsewhere (search, a folder)
  do not appear out of order.
- **Menus.** Right-click or long-press on a chat row: Pin, Mark as read, Add to folder, Remove from the
  folder, Archive. A long press never also opens the chat. Folder tabs have their own menu.
- **Archive.** Archiving unpins. An archived chat stays archived when new messages arrive. It still shows
  in search and in its folders.
- **Badges.** Folder and archive badges come from `GET /chats/summary`, not from the loaded pages.
- **Safe mode** (`settings.readOnly`) is per device: no composer, no reply or retry actions, and
  `send` / `retrySend` in the message store do nothing.
