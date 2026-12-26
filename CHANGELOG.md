# Changelog

## 3.3.0 — Telegram Bot API 10.5 (2026-12-26)

### Bot API 10.5

- Registry naik dari **193 → 194 metode** dengan `setMySettings`. `bot.setMySettings()` dan `api.setMySettings()` memvalidasi nama field, tipe, dan enum di klien sebelum request dikirim; field terkait pada `bot.botInfo` diperbarui setelah panggilan berhasil.
- `getMe()` dan `bot.init()` mengembalikan `BotFullInfo`, termasuk `active_usernames`, `inline_query_placeholder`, `needs_inline_query_location`, dan `has_topic_sidebar`. Alias lama `UserFromGetMe` tetap tersedia sebagai deprecated.
- Perintah melalui username tambahan di `active_usernames` dikenali.
- `bot.inviteLink()`, `botInviteLink()`, dan `privateTopicLink()` membuat tautan undangan owner serta topik privat dengan validasi username.
- Filter `message:write_access_allowed`, `ctx.writeAccessAllowed`, dan `ctx.inviter` menangani undangan owner.
- Callback `callback_query_mode: 'auto' | 'inline'` tanpa `message` ditangani Context: edit memakai `inline_message_id`, ephemeral reply menghilangkan `chat_id` yang tidak diketahui, dan operasi yang membutuhkan pesan memberi error jelas.
- Kutipan rich yang dapat diperluas memakai `blocks` sesuai Bot API 10.5; builder tetap menerima teks lama dan membungkusnya menjadi blok paragraf.
- Dokumentasi tiga bahasa ditambah panduan pengaturan bot; contoh baru `examples/10-bot-settings.js`.

### Logic dan UX bot

- Throttler kini mengatur jarak antar-start request, bukan menserialisasi penyelesaian request, dan tidak memblokir panggilan lain di belakang long-poll `getUpdates`. `autoRetry` hanya mengulang error 429 dan tidak menunggu `retry_after` di atas batas yang ditetapkan.
- Session `onlyWhenChanged` mendeteksi mutasi nested, termasuk progres wizard. Cache session key dipisahkan per konfigurasi middleware.
- Filter Composer yang salah ketik ditolak saat registrasi. Urutan onion untuk beberapa handler dalam satu registrasi diperbaiki, dan `next()` yang tidak di-await tetap ditunggu.
- Wizard memakai registry per instance, tidak menelan callback/perintah lain, menampilkan progres `{step}`/`{total}`, mempertahankan pertanyaan saat validasi gagal, memberi petunjuk untuk input non-teks, dan tidak memajukan state bila pertanyaan gagal terkirim.
- Webhook hanya menandai update sebagai duplikat setelah proses berhasil pada mode `awaitProcessing`; kegagalan `onError` di latar belakang tidak menjadi unhandled rejection.
- `launch()` ganda ditolak, signal handler dilepas saat berhenti, dan sleep polling dapat diinterupsi `stop()`.
- Broadcast mengisolasi kegagalan per penerima dan tidak mengizinkan payload membajak `chat_id`.
- Transport mempertahankan `null`, menghormati `toJSON()`, mengubah Buffer/Uint8Array menjadi lampiran multipart, dan menolak payload sirkular sebelum request. File dari stream di-cache untuk retry; unduhan gagal tidak meninggalkan file parsial.
- Token API tidak muncul melalui `util.inspect`/spread. Nama metode proxy yang salah ketik gagal dengan saran ejaan; metode custom tetap melalui `api.callApi()`.
- Label menu dapat berupa fungsi keadaan, submenu yang hilang memberi alert, ID menu duplikat ditolak, dan label bawaan wizard/menu/konfirmasi dibuat bersih tanpa emoji atau warna destruktif untuk batal.

### Dokumentasi web

- Homepage tiga bahasa dipadatkan: klaim terverifikasi, kartu fitur dapat diklik, perintah install dengan tombol salin, dan fakta Node.js 20+/194 metode yang konsisten.
- Animasi hero, reveal saat scroll, transisi navigasi, dan diagram arsitektur memakai `transform`/`opacity` sekali jalan, menghormati `prefers-reduced-motion`, dan tidak memakai library animasi tambahan.
- Diagram tidak lagi menjebak scroll roda mouse/sentuh vertikal; zoom roda mouse memerlukan Ctrl/Cmd. Flow WhatsBibz yang tidak terpakai dihapus dari bundle docs.
- Logo dan simbol dioptimasi dari total sekitar 3 MB menjadi sekitar 49 KB. CSS/registrasi komponen mati dibersihkan.
- README Inggris/Indonesia dibersihkan dari badge berlebihan, statistik basi, dan klaim superlatif; angka diperbarui ke 194 metode, 10 contoh, dan 98 pemeriksaan offline.

### Keamanan

- Axios dinaikkan ke `^1.23.0` untuk menutup CVE-2026-144616; dependency runtime/dev dan GitHub Actions diperbarui, action dipin ke commit SHA, dan audit CI memakai ambang `low` untuk seluruh dependency.
- `bot.webhook()` sekarang mewajibkan `secretToken`. Mode tanpa autentikasi hanya tersedia lewat opt-in eksplisit `allowUnauthenticatedWebhook: true` untuk test lokal.
- Antrean update (`maxPendingUpdates`, default 4096), session memori bawaan (LRU 10.000 entry + TTL 24 jam), antrean throttler, dan tugas `fork()` dibatasi agar flood tidak menumbuhkan memori tanpa batas. Webhook membalas `503` saat antrean penuh agar Telegram dapat retry.
- Nama metode `callApi`, `file_path` unduhan, dan `apiRoot` divalidasi untuk mencegah traversal/SSRF dan pengiriman token lewat HTTP non-localhost. Respons Bot API dibatasi 50 MB dan unduhan file 100 MB secara default.
- Token bot, opsi transport sensitif, dan payload `ApiError` tidak enumerable; debug log transport hanya mencatat nama method dan key payload.
- Workflow docs dipisah menjadi job build read-only dan job deploy Pages; auto-publish menerbitkan versi `package.json` apa adanya bila lebih baru dari npm latest.

### Verifikasi dan batasan

- Pemeriksaan offline naik menjadi **98** (59 fitur + 39 audit), ditambah typecheck TypeScript dan build dokumentasi.
- `setMySettings` dan alur undangan owner belum diuji live dengan token bot sungguhan pada rilis ini; validasinya memakai transport mock dan server HTTP lokal.

## 3.2.1 — 2026-11-17

Terbit otomatis lewat workflow `auto-publish` (selalu menaikkan patch dari `package.json`),
jadi nomor di npm adalah **3.2.1** sementara isi patch Bot API 10.4 tetap didokumentasikan
sebagai 3.2.0 di bawah. Perubahan pada 3.2.1:

- `overrides.vite` → `^6.4.6` (menutup 2 alert Dependabot dev-only pada Vite ≤ 6.4.3).
- Rilis npm perdana yang memuat Bot API 10.4, `index.mjs`, tipe `widget`/`ton`/`share-theme`,
  dan perbaikan `ctx.downloadFile()` + webhook ack/dedupe.

## 3.2.0 — Telegram Bot API 10.4 (2026-11-17)

Rilis ini mengejar Bot API **10.4** (9 November 2026) dan menutup tiga bug runtime yang sebelumnya tidak terdeteksi oleh test suite.

### Bot API 10.4 — permukaan API

- Registry metode naik dari **185 → 193** dan sekarang **persis sama** dengan daftar resmi `core.telegram.org/bots/api` (0 metode berlebih, 0 duplikat):
  `sendWidget`, `sendSharedWidget`, `answerWidgetQuery`, `editMessageWidgetData`, `editSharedWidgetData`, `getUniqueGift`, `deleteBusinessAccountGift`, `getChatShareThemeBackdrops`.
- `DEFAULT_UPDATES` / `allowed_updates` sekarang memuat `managed_bot` (9.6), `subscription` (10.2), `widget_query` dan `shared_widget_query` (10.4). Sebelumnya update tipe ini **tidak pernah dikirim Telegram** karena whitelist tidak mencantumkannya.
- Tipe baru: `Widget`, `WidgetQuery`, `SharedWidgetQuery`, `WidgetQueryType` (+ `WidgetQueryTypeData`, `WidgetQueryTypeSignData`, `WidgetQueryTypeSentTransaction`, `WidgetQueryWallet`), `InputWidgetMessageContent`, `InputSharedWidgetMessageContent`, `TonWalletCard`, `TonWalletCardSticker`, `TonNft`, `TonNftAttribute`, `TonWalletTransfer`, `RichTextTonAddress`, `PaidMessagesWaived`, `ChatShareTheme` (+ `ChatShareThemeEmoji`, `ChatShareThemeUniqueGift`, `ChatShareThemeBackdrop`, `ChatShareThemeBackdrops`), `EmojiType` (+ `EmojiTypeEmoji`, `EmojiTypeCustomEmoji`). `StoryAreaPosition` di-*rename* menjadi `AreaPosition` dengan alias `@deprecated`.
- Field/parameter baru: `Update.widget_query`, `Update.shared_widget_query`, `Message.widget`, `Message.ton_wallet_transfer`, `Message.paid_messages_waived`, `ExternalReplyInfo.widget`, `TextQuote.rich_texts`, `ReplyParameters.quote_rich_texts`, `ChatFullInfo.ton_wallet_card`, `ChatFullInfo.share_theme`, entity `ton_address` & `bank_card_number`, serta `custom_description_parse_mode`/`custom_description_entities` pada `verifyUser`/`verifyChat`.
- `EphemeralMessageParameters.receiver_user_id` menjadi **opsional** (10.4 mengizinkan ephemeral reply ke callback query hanya dengan `callback_query_id`).
- Runtime helper baru: `ctx.replyWithWidget`, `ctx.replyWithSharedWidget`, `ctx.answerWidgetQuery`, `ctx.editWidgetData`, `ctx.widgetQuery`, `ctx.widgetQueryId`, `ctx.replyEphemeralToCallback`; shortcut API `sendWidget`, `sendSharedWidget`, `answerWidgetQuery`, `editMessageWidgetData`, `editSharedWidgetData`, `getUniqueGift`, `deleteBusinessAccountGift`, `getChatShareThemeBackdrops`.
- Filter baru: `on('widget_query')`, `on('shared_widget_query')`, `on('shared_widget_query:data')`, `on('message:widget')`, serta `:live_photo`, `:rich_message`, `:checklist`, `:widget`, `:paid_media`, `:story`, `:paid_messages_waived`, `:ton_wallet_transfer` (sebelumnya selalu `false`).
- Tombol nonaktif (10.3): `btn.disabled(text)`, `btn(text, null, style)` dan `InlineKeyboard#disabled()`.

### Bug runtime yang diperbaiki

- **`ctx.downloadFile()` mengabaikan `apiRoot`.** Dulu URL file di-*hardcode* ke `https://api.telegram.org`, sehingga unduhan gagal total untuk pengguna Local Bot API Server (wajib untuk file > 20 MB) dan menembus proxy. Sekarang didelegasikan ke downloader terpusat (`createDownloader`) yang menghormati `apiRoot`, `proxy`, `timeoutMs`, `maxBytes`, dan bisa menulis ke Writable stream. `api.downloadFile(id, dest, { maxBytes, timeoutMs, axios })` dan `api.downloadFilePath()` juga tersedia.
- **Webhook menahan ACK sampai handler selesai.** Handler yang lambat (> 60 detik) membuat Telegram menganggap delivery gagal dan mengirim ulang update → handler jalan berkali-kali. Sekarang respons `200` dikirim lebih dulu dan update diproses di latar belakang (`bot.drainWebhook()` untuk menunggu), dengan dedupe `update_id` (LRU, default 1000). Mode lama tetap tersedia lewat `webhook({ awaitProcessing: true })` untuk serverless.
- **Timeout upload multipart** memakai batas long-poll (35 detik) sehingga file besar gagal `ECONNABORTED`. Sekarang upload memakai `uploadTimeoutMs` (default `max(timeoutMs, 300_000)`), dan unduhan punya `downloadTimeoutMs` (default 60 detik).
- `allowedUpdates: []` kini ditolak dengan `RangeError` (sebelumnya lolos dan membuat bot diam total tanpa penjelasan).
- `lib/session.js`: ekspresi `delete` yang duplikat dibersihkan; opsi baru `onlyWhenChanged: true` menulis session hanya jika berubah (hemat I/O Redis/DB).
- `lib/file.js`/`lib/net.js`: agent proxy & keep-alive dipakai bersama lewat `makeAgent()`; downloader memakai agent yang sama.

### Paket, tipe, dan dokumentasi

- `package.json`: versi **3.2.0**, `engines.node >= 20` (Node 18 EOL), `sideEffects: false`, peta `exports` (CJS + ESM + deep import `lib/*`, `types/*`), dan entri ESM baru `index.mjs`.
- Test otomatis naik dari 48 → **66** (46 di `test/all.test.js` + 20 di `test/audit.test.js`). Harness `test/all.test.js` kini menghitung jumlah test otomatis sehingga menambah test tidak lagi bisa membuat proses keluar lebih awal. Cakupan baru: webhook ACK/dedupe/`awaitProcessing`/secret token, `widget_query` & `shared_widget_query`, filter `:live_photo`/`:rich_message`/`:widget`, `ctx.downloadFile` dengan `apiRoot` lokal, `btn.disabled`, `allowedUpdates` validasi, `session onlyWhenChanged`, dan registry 193 metode.
- Dokumentasi baru tiga bahasa (id/en/zh): [Mengirim pesan](docs/guide/sending-messages.md), [Widget HTML (10.4)](docs/guide/widgets.md), dan [Studi kasus bot lengkap](docs/guide/full-project.md) — plus `examples/09-widget.js`.
- Seluruh angka di README (id/en), `VERIFIKASI-MENDALAM.md`, dan CI diperbarui ke 193 metode / 1000 parameter / 66 test / Bot API 10.4.

## 3.1.0 — Telegram Bot API 10.3 / Rich Messages

### API surface and types

- Added a runtime registry containing **185 Bot API method names**. An audit test compares the registry exactly with all vendored method signatures and rejects duplicates.
- Vendored `@grammyjs/types@5.0.0` declarations (MIT; attribution/license in `NOTICE.md` and `types/telegram-bot-api/LICENSE`) for Bot API methods, objects, updates and payloads. These declarations add **no runtime dependency**; TypeScript is a development-only dependency for type tests.
- `api.callApi(method, payload)` and `api.raw(...)` now provide method-specific parameter and result typing for all methods in the vendored schema. `TelegramTypes`, `TelegramMethodName`, `TelegramMethodPayload<M>`, `TelegramMethodResult<M>`, `TelegramApiMethods` and `TelegramApiPayloads` are exported. The dynamic API Proxy remains available but is not runtime schema validation.

### Rich Message authoring

- Added `rich.html()`, `rich.markdown()`, `rich.blocks()`, `inputRichMessage()`, and `RichMessageBuilder` (`html`, `markdown`, `blocks`, `add`, `media`, `rtl`, `skipEntityDetection`, `build`, `buildDraft`). Exactly one content mode—HTML, Markdown or blocks—is required.
- Added RichText entity builders for bold/italic/underline/strikethrough/spoiler/marked/code/subscript/superscript, date-time, mentions, custom emoji, math, links, email/phone/card, hashtag/cashtag/bot command, anchors/references, and inline rich-text buttons.
- Added block builders for paragraph, heading, preformatted text, footer, divider, math, anchor, list, block/expandable/pull quotations, collage, slideshow, table, details, map, animation, audio, document, photo, video, voice note, buttons and draft-only thinking blocks.
- `rich.button()` now builds a `RichMessageButton` for the buttons block; `rich.buttonText()` builds the separate inline `RichTextButton` entity. Runtime validation checks the one-action rule, supported style/alignment and 1–8 button count. This correction followed a live Telegram parse error.
- Added draft-safe `rich.draftHtml()`, `rich.draftMarkdown()`, `rich.draftBlocks()` and `RichMessageBuilder.buildDraft()`. They reject new `File` uploads; use existing Telegram file IDs for draft media.
- Added animated custom emoji support via `rich.customEmoji(customEmojiId, alternativeText)` and rich-message embedding of media through `tg://...` references plus `media` entries.

### Bot API 10.x helpers and media

- Added/typed API and Context support for `sendRichMessage`, `editMessageText` with `rich_message`, `sendLivePhoto`, `sendMessageDraft`, `sendRichMessageDraft`, `answerGuestQuery`, ephemeral send/edit/delete methods, and `iq.richArticle()`.
- Added live-photo and paid-media builders (`InputMediaBuilder.livePhoto()` and `InputPaidMediaBuilder.livePhoto()`). Existing multipart transport now has audit coverage for nested rich-media attachments.
- Added Context helpers: `replyWithRichMessage`, `editRichMessage`, `replyWithLivePhoto`, `sendMessageDraft`, `sendRichMessageDraft`, `replyEphemeral`, `editEphemeralRichMessage`, ephemeral media/caption/reply-markup edits, and `deleteEphemeralMessage`.
- Added `examples/08-rich-message.js` and expanded both English and Indonesian README sections with usage, helper catalogs, typing, media, drafts, animated emoji, limits/permissions and troubleshooting.

### Verification, live-test findings and publishing

- Automated suite: **30/30** existing feature checks + **18/18** audit checks (**48 total**); `npm run typecheck`, JavaScript syntax, workflow YAML, `npm pack --dry-run`, `git diff --check`, and `npm audit --omit=dev` pass.
- Live smoke test: rich blocks, HTML/Markdown, animated custom emoji, plain/rich drafts, photo/audio/document/video/voice-note media blocks, collage/slideshow, standalone live photo, GIF with `sendAnimation`, and rich HTML media references succeeded. For a rich `animation` block, MP4 succeeded while GIF returned `RICH_MESSAGE_VIDEO_INVALID`; the same GIF worked with standalone `sendAnimation`.
- Live ephemeral sends returned Telegram `BOT_NOT_ADMIN`; paid-media sending was not attempted because it can involve Telegram Stars. Callback execution and all 185 endpoints were not live-tested; see `VERIFIKASI-MENDALAM.md`. No bot token or user/chat identifier is recorded in repo documentation.
- CI/release workflows now run TypeScript checks. Auto-publish remains gated by GitHub Environment `npm-release` and secret `NPM_TOKEN`; no credential is committed and no release is implied by this Unreleased entry.

## 3.1.0 — wizard: tombol pilihan + mode edit/delete (2026-09-13)

- **Wizard mendukung tombol pilihan**: `step.buttons` sebagai reply keyboard
  (`['A','B']`, `[{text,value}]`, atau baris eksplisit) atau inline keyboard
  callback (`step.inline: true`) — klik tombol langsung menjadi nilai jawaban.
- `onlyButtons` menolak ketikan bebas; `parse`/`validate` tetap berlaku untuk
  nilai tombol; tombol usang dijawab alert aman tanpa crash.
- **Wizard mendukung edit & delete pesan**: `mode: 'edit'` (satu pesan diedit
  dari awal sampai akhir) dan `mode: 'delete'` (pesan tanya lama dihapus
  sebelum pertanyaan berikutnya), bisa di-override per langkah via `step.mode`.
- `cleanup` menghapus pesan tanya terakhir saat wizard selesai (default aktif
  pada mode `'delete'`); `removeKeyboard` otomatis menyingkirkan reply keyboard.
- Helper programatis baru: `wizard.cancel/editAsk/deleteAsk` + shortcut
  `bot.wizardCancel()`, `bot.wizardEdit()`, `bot.wizardDelete()`.
- Modul `wizard` kini diekspor dari `index.js` (sebelumnya hanya lewat kelas).
- API lama 100% backward-compatible (tanpa `buttons`/`mode`, perilaku identik v3.0).
- Test offline bertambah 24 → **30/30 lulus**. Contoh `examples/03-wizard.js` diperbarui.

## 3.0.0 — production-grade parity grammY (2026-09-07)

- DEPENDENSI NYATA & TERTEST: axios (keep-alive transport), mime-types, https-proxy-agent, debug.
- Proxy API: metode APA PUN `api.metodeBebas(payload)` → callApi otomatis.
- Transformer pipeline `api.config.use` + `autoRetry()` (hormati retry_after 429) + `throttler()`.
- `limiter()` anti-spam per-user; composer lanjut `branch/filter/drop/route/lazy/fork` — semantik = grammY.
- `Menu` + `MenuContainer` (submenu, back) bawaan.
- `inlineQuery` matcher + builder hasil (`iq.article/photo/gif/...`).
- `InputMediaBuilder` + `sendMediaGroup`; `downloadFile()` streaming; `getFile()` pintar (photo terbesar).
- Filter tambahan: `:text` leading-colon, `chat_type:private/group/supergroup/channel`, payment, dll.
- Context: business_connection_id otomatis; ~70 shortcut; react(), replyWithInvoice, stopPoll, forum topic.
- 24/24 test offline.


## 2.0.0 — clone & recode penuh: 0 dependency (2026-09-07)

- ENGINE BARU 100% milik sendiri: net/api/composer/context/session/runner ditulis ulang
  dari nol dalam JS modern. Dependency runtime: **0**.
- Sama-sama mudah: API publik kompatibel penuh dengan v1.0 (tidak ada perubahan pemakaian).
- Transport multipart `attach://` untuk File/InputFile (foto, video, dokumen, stiker).
- Webhook handler Node murni (`bot.webhook()`), session storage swappable, runner
  retry 409 + backoff error jaringan (bisa diatur via `conflictDelay`).
- 14 test tanpa jaringan (injeksi transport) + 8/8 live test valid pada @xbibzrat_bot.
- NOTICE.md: kredit MIT untuk grammY sebagai acuan arsitektur.


## 1.0.0 — recode grammY (2026-09-07)

- RECODE TOTAL: framework TS 152 file → wrapper ramping di atas grammY 1.46.
- API baru: TeleBibz, cmd/hears/action/on/start/use, wizard, broadcast.
- Keyboard: tombol berwarna (Bot API 9.4) + ikon animated, builder btn/url/kb/copy.
- Session & error boundary otomatis; laporan error dengan saran Bahasa Indonesia.
- Polling long-polling TAHAN 409: auto-retry tiap 5 detik tanpa crash (terbukti live di @xbibzrat_bot).
- 12 test tanpa jaringan + 6 live test API asli; 5 contoh siap jalan; README lengkap Indonesia.
- Dihapus: build step tsc, API client tulisan tangan, CLI, struktur docs 3 bahasa.
