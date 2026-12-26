// lib/telebibz.js — lifecycle bot, komposisi middleware, polling, dan webhook.
'use strict';

const { makeApi } = require('./api');
const { Context } = require('./context');
const { Composer } = require('./composer');
const { session, getSessionKey } = require('./session');
const { matchInlineQuery } = require('./inline-query');
const { Menu, MenuContainer } = require('./menus');
const { pollLoop } = require('./runner');
const { UpdateProcessor, UpdateQueueFullError } = require('./update-processor');
const wizard = require('./wizard');
const log = require('./logger');
const { humanize } = require('./errors');
const { broadcast } = require('./broadcast');
const { normalizeBotSettings, botInviteLink, BOT_INFO_FIELDS } = require('./bot-settings');

// Semua tipe Update di Bot API 10.5 (2026-11-22), termasuk tipe baru 9.6–10.4:
// managed_bot, subscription, widget_query, shared_widget_query.
// Daftar ini dikirim sebagai allowed_updates, jadi tipe yang tidak ada di sini
// TIDAK akan pernah dikirim Telegram ke bot.
const DEFAULT_UPDATES = [
  'message', 'edited_message', 'channel_post', 'edited_channel_post',
  'business_connection', 'business_message', 'edited_business_message', 'deleted_business_messages',
  'guest_message', 'message_reaction', 'message_reaction_count', 'inline_query',
  'chosen_inline_result', 'callback_query', 'widget_query', 'shared_widget_query',
  'shipping_query', 'pre_checkout_query',
  'purchased_paid_media', 'poll', 'poll_answer', 'my_chat_member', 'chat_member',
  'chat_join_request', 'chat_boost', 'removed_chat_boost', 'managed_bot', 'subscription',
  'stopped_message_generation',
];
const DEFAULT_MAX_CONCURRENT_UPDATES = 256;
const DEFAULT_MAX_PENDING_UPDATES = 4096;

class TeleBibz {
  /**
   * new TeleBibz('123:ABC', {
   *   allowedUpdates: [...], maxConcurrentUpdates: 256,
   *   onError(err, ctx), silent, dropPending,
   *   transport: (method, payload) => Promise<result>,   // ← suntik untuk test
   *   session: {...opsi session}, apiRoot: 'https://api.telegram.org'
   * })
   */
  constructor(token, opts = {}) {
    if (!token || !/^\d+:[\w-]+$/.test(token)) {
      throw new Error('TeleBibz: token tidak valid. Ambil dari @BotFather → /newbot.');
    }
    const maxConcurrentUpdates = opts.maxConcurrentUpdates ?? DEFAULT_MAX_CONCURRENT_UPDATES;
    if (!Number.isSafeInteger(maxConcurrentUpdates) || maxConcurrentUpdates < 1) {
      throw new RangeError('TeleBibz: maxConcurrentUpdates harus bilangan bulat positif.');
    }
    const maxPendingUpdates = opts.maxPendingUpdates ?? DEFAULT_MAX_PENDING_UPDATES;
    if (!Number.isSafeInteger(maxPendingUpdates) || maxPendingUpdates < 1) {
      throw new RangeError('TeleBibz: maxPendingUpdates harus bilangan bulat positif.');
    }
    if (opts.allowedUpdates !== undefined) {
      if (!Array.isArray(opts.allowedUpdates) || opts.allowedUpdates.length === 0) {
        // Array kosong berarti "tidak minta update apa pun" — bot akan diam total.
        // Lebih baik gagal cepat dengan pesan jelas daripada membingungkan.
        throw new RangeError('TeleBibz: allowedUpdates harus array berisi minimal 1 nama tipe update.');
      }
      if (opts.allowedUpdates.some((t) => typeof t !== 'string' || !t)) {
        throw new TypeError('TeleBibz: setiap entri allowedUpdates harus string nama tipe update.');
      }
    }
    // Token dan opsi mentah (proxy/header/session) tidak enumerable agar
    // tidak bocor lewat spread, JSON, atau inspect object bot.
    Object.defineProperty(this, 'opts', { value: opts, enumerable: false });
    Object.defineProperty(this, 'token', { value: token, enumerable: false });
    this.maxConcurrentUpdates = maxConcurrentUpdates;
    this.maxPendingUpdates = maxPendingUpdates;
    this._updateProcessor = new UpdateProcessor(maxConcurrentUpdates, maxPendingUpdates);
    this.api = makeApi(token, opts.transport, opts);
    this.botInfo = undefined;

    this._handlers = new Composer();        // composer publik (use/on/cmd/dll)
    this._report = async (bare) => {
      const err = bare && bare.error ? bare.error : bare;
      const ctx = bare && bare.ctx;
      try {
        if (typeof this.opts.onError === 'function') return await this.opts.onError(err, ctx);
        this.printError(err, ctx);
      } catch (reportError) {
        // Laporkan kegagalan reporter, lalu lempar error handler asli supaya
        // webhook tidak menandai update gagal sebagai sudah diproses.
        try { this.printError(reportError, ctx); } catch { /* abaikan */ }
        throw err;
      }
      return undefined;
    };

    // Registry wizard per instance: dua bot dalam satu proses tidak saling
    // menimpa definisi wizard dengan id yang sama.
    this._wizards = new Map();
    // Pohon eksekusi: session → wizard → user handlers di dalam error boundary.
    this._root = new Composer()
      .use(session(opts.session || {}))
      .use(wizard.middleware(this._wizards));
    this._safe = this._root.errorBoundary(this._report, this._handlers.middleware());
  }

  [Symbol.for('nodejs.util.inspect.custom')]() {
    return 'TeleBibz { token: <redacted> }';
  }

  /* ---------- shortcut publik ---------- */
  use(...mw) { this._handlers.use(...mw); return this; }
  cmd(names, ...mw) { this._handlers.command(names, ...mw); return this; }
  hears(match, ...mw) {
    this._handlers.hears(match instanceof RegExp || Array.isArray(match) ? match : new RegExp(`^${escapeRe(match)}$`, 'i'), ...mw);
    return this;
  }
  action(trigs, ...mw) { this._handlers.callbackQuery(trigs, ...mw); return this; }

  /** Mode inline: bot.inlineQuery(/kucing/, handler) atau bot.inlineQuery('*', h) */
  branch(...a) { this._handlers.branch(...a); return this; }
  filter(...a) { this._handlers.filter(...a); return this; }
  drop(...a) { this._handlers.drop(...a); return this; }
  route(...a) { this._handlers.route(...a); return this; }
  lazy(...a) { this._handlers.lazy(...a); return this; }
  fork(...a) { this._handlers.fork(...a); return this; }

  inlineQuery(trigger, ...mw) { this._handlers.use(async (ctx, next) => (matchInlineQuery(trigger)(ctx) ? runChain(mw, ctx, next) : next())); return this; }

  /** Daftarkan daftar perintah ke tombol menu Telegram. */
  setMyCommands(commands, extra = {}) { return this.api.setMyCommands(commands, extra); }

  /**
   * Ubah pengaturan bot dari kode (Bot API 10.5), pengganti klik manual di
   * @BotFather. Setelah berhasil, field yang sama di botInfo ikut diperbarui
   * supaya bot.botInfo tidak basi. Contoh:
   *   await bot.setMySettings({ can_read_all_group_messages: false, has_topic_sidebar: true });
   */
  async setMySettings(settings) {
    const payload = normalizeBotSettings(settings);
    const result = await this.api.callApi('setMySettings', payload);
    if (this.botInfo) {
      for (const field of BOT_INFO_FIELDS) {
        if (field in payload) this.botInfo[field] = payload[field];
      }
    }
    return result;
  }

  /**
   * Tautan undangan owner (Bot API 10.5): owner bisa mengundang maks. 10 user
   * sekaligus ke chat privat bot; user yang diundang muncul sebagai service
   * message write_access_allowed dengan field inviter.
   */
  inviteLink() {
    const username = this.botInfo && this.botInfo.username;
    if (!username) throw new Error('TeleBibz: inviteLink() butuh botInfo — panggil await bot.init() dulu');
    return botInviteLink(username);
  }
  on(filter, ...mw) { this._handlers.on(filter, ...mw); return this; }
  start(replies) {
    const h = typeof replies === 'function' ? replies : async (ctx) => ctx.reply(replies);
    return this.cmd('start', h);
  }

  /* ---------- wizard ---------- */
  wizard(id, def, bindCommand = true) {
    wizard.define(id, def, this._wizards);
    if (bindCommand) this.cmd(id, (ctx) => wizard.start(ctx, id, this._wizards));
    return this;
  }
  wizardStart(ctx, id) { return wizard.start(ctx, id, this._wizards); }
  wizardActive(ctx) { return wizard.active(ctx); }
  wizardCancel(ctx) { return wizard.cancel(ctx, this._wizards); }
  wizardEdit(ctx, text, extra) { return wizard.editAsk(ctx, text, extra); }
  wizardDelete(ctx) { return wizard.deleteAsk(ctx); }

  /* ---------- broadcast ---------- */
  broadcast(ids, pesan, opts) { return broadcast(this.api, ids, pesan, opts); }

  /* ---------- siklus hidup ---------- */

  /** Ambil identitas bot (dipanggil otomatis oleh launch; panggil manual untuk webhook). */
  async init() {
    const me = await this.api.getMe();
    this.botInfo = me;
    return me;
  }

  /** Tangani SATU update mentah (webhook/serverless/test). */
  async handleUpdate(update) {
    if (!update || typeof update !== 'object' || Array.isArray(update)) {
      throw new TypeError('TeleBibz: update harus berupa object');
    }
    if (update.update_id !== undefined && !Number.isSafeInteger(update.update_id)) {
      throw new TypeError('TeleBibz: update_id harus bilangan bulat');
    }
    const ctx = new Context(update, this.api, this.botInfo);
    await this._updateProcessor.process(this._updateKey(ctx), async () => {
      try { await this._root.run(ctx); }
      catch (err) { await this._report({ error: err, ctx }); }
    });
  }

  /** Updates dengan session key sama berjalan berurutan; key berbeda berjalan paralel. */
  _updateKey(ctx) {
    let key;
    try { key = getSessionKey(ctx, this.opts.session || {}); }
    catch { /* session middleware reports the cached getKey error */ }
    if (key !== undefined) return `session:${String(key)}`;

    // Updates without a session key (for example inline queries) still keep a
    // single sender's stateful handlers ordered when sender information exists.
    const fromId = ctx.from && ctx.from.id;
    if (fromId !== undefined) return `user:${String(fromId)}`;
    const chatId = ctx.chat && ctx.chat.id;
    return chatId === undefined ? undefined : `chat:${String(chatId)}`;
  }

  /** Nyalakan long polling (dengan retry 409 & backoff jaringan). */
  async launch(launchOpts = {}) {
    if (this._running) throw new Error('TeleBibz: bot sudah berjalan (launch dipanggil dua kali)');
    this._running = true;
    this._stopping = false;
    try {
      return await this._launch(launchOpts);
    } catch (err) {
      this._running = false;
      throw err;
    }
  }

  async _launch(launchOpts = {}) {
    await this.init();
    if (this._stopping) {
      this._running = false;
      return this;
    }
    const me = this.botInfo;
    if (!this.opts.silent) {
      log.banner('🤖 TeleBibz ON', [
        `bot      : @${me.username} (id ${me.id})`,
        'mode     : long-polling',
        `library  : telebibz ${require('../package.json').version} (Node.js)`,
      ]);
      log.ok('menunggu update… (Ctrl+C untuk berhenti)');
    }
    this._runPromise = pollLoop({
      api: this.api,
      handleUpdate: (u) => this.handleUpdate(u),
      allowedUpdates: this.opts.allowedUpdates || DEFAULT_UPDATES,
      maxInFlightUpdates: Math.max(100, this.maxConcurrentUpdates * 4),
      dropPending: launchOpts.dropPending ?? this.opts.dropPending ?? false,
      shouldStop: () => this._stopping,
      conflictDelay: launchOpts.conflictDelay ?? 5000,
      onConflict: () => { if (!this.opts.silent) log.warn('bot lain masih polling (409) — coba lagi 5 detik…'); },
      onFatal: (err) => this._report({ error: err }),
    });
    // Ctrl+C → berhenti bersih. Handler sinyal terpisah dari opsi silent dan
    // dilepas lagi saat bot berhenti, supaya tidak menumpuk antar-launch.
    if (!launchOpts.noSignalHandlers) {
      this._signalHandler = () => { if (!this.opts.silent) log.warn('mematikan…'); this.stop(); };
      process.once('SIGINT', this._signalHandler);
      process.once('SIGTERM', this._signalHandler);
    }
    const settle = () => {
      this._running = false;
      this._removeSignalHandlers();
    };
    this._runPromise.then(settle, settle);
    return this;
  }

  _removeSignalHandlers() {
    if (!this._signalHandler) return;
    process.removeListener('SIGINT', this._signalHandler);
    process.removeListener('SIGTERM', this._signalHandler);
    this._signalHandler = null;
  }

  /** Tunggu semua handler webhook latar belakang selesai (untuk graceful shutdown). */
  async drainWebhook() {
    while (this._webhookPending && this._webhookPending.size) {
      await Promise.all([...this._webhookPending]);
    }
  }
  /** Berhenti polling (resolve runPromise). */
  stop() {
    this._stopping = true;
    this._removeSignalHandlers();
  }
  /** Promise loop polling — ditunggu utk graceful shutdown/test. */
  get runPromise() { return this._runPromise; }

  /**
   * Handler webhook gaya Node/Express. Secret token wajib agar update palsu
   * tidak bisa mengatasnamakan admin/user lain:
   *   const handler = bot.webhook({ secretToken: process.env.TG_WEBHOOK_SECRET });
   * Mode tanpa autentikasi hanya untuk test lokal dan harus opt-in eksplisit:
   *   bot.webhook({ allowUnauthenticatedWebhook: true })
   */
  webhook(webhookOpts = {}) {
    const secretToken = webhookOpts.secretToken;
    const allowUnauthenticated = webhookOpts.allowUnauthenticatedWebhook === true;
    const maxBodyBytes = webhookOpts.maxBodyBytes ?? 1024 * 1024;
    const bodyTimeoutMs = webhookOpts.bodyTimeoutMs ?? 10000;
    const awaitProcessing = webhookOpts.awaitProcessing ?? false;
    const dedupe = webhookOpts.dedupe ?? true;
    const dedupeWindow = webhookOpts.dedupeWindow ?? 1000;
    const seen = new Map();
    const background = this._webhookPending || (this._webhookPending = new Set());
    if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes <= 0) throw new RangeError('webhook: maxBodyBytes harus > 0');
    if (!Number.isSafeInteger(bodyTimeoutMs) || bodyTimeoutMs <= 0) throw new RangeError('webhook: bodyTimeoutMs harus > 0');
    if (!Number.isSafeInteger(dedupeWindow) || dedupeWindow < 0) throw new RangeError('webhook: dedupeWindow harus >= 0');
    if (secretToken !== undefined && (typeof secretToken !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(secretToken))) {
      throw new TypeError('webhook: secretToken harus 1–256 karakter A-Z, a-z, 0-9, _ atau -');
    }
    if (secretToken === undefined && !allowUnauthenticated) {
      throw new TypeError('webhook: secretToken wajib; gunakan allowUnauthenticatedWebhook: true hanya untuk test lokal');
    }
    return async (req, res) => {
      if (req.method && req.method !== 'POST') { res.statusCode = 405; res.end('method not allowed'); return; }
      if (secretToken !== undefined) {
        const received = req.headers && req.headers['x-telegram-bot-api-secret-token'];
        const expectedBuf = Buffer.from(String(secretToken));
        const receivedBuf = Buffer.from(typeof received === 'string' ? received : '');
        const valid = expectedBuf.length === receivedBuf.length && require('crypto').timingSafeEqual(expectedBuf, receivedBuf);
        if (!valid) { res.statusCode = 401; res.end('unauthorized'); return; }
      }
      try {
        const chunks = [];
        let size = 0;
        let timer;
        const timeout = new Promise((_, reject) => {
          timer = setTimeout(() => {
            const err = new Error('webhook body timeout');
            err.code = 'TELEBIBZ_WEBHOOK_BODY_TIMEOUT';
            if (typeof req.destroy === 'function') req.destroy(err);
            reject(err);
          }, bodyTimeoutMs);
          if (typeof timer.unref === 'function') timer.unref();
        });
        try {
          await Promise.race([
            (async () => {
              for await (const c of req) {
                const chunk = Buffer.from(c);
                size += chunk.length;
                if (size > maxBodyBytes) {
                  const err = new Error('payload too large');
                  err.code = 'TELEBIBZ_WEBHOOK_TOO_LARGE';
                  throw err;
                }
                chunks.push(chunk);
              }
            })(),
            timeout,
          ]);
        } finally {
          clearTimeout(timer);
        }
        const update = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!update || typeof update !== 'object' || Array.isArray(update)) throw new Error('invalid update');
        if (update.update_id !== undefined && !Number.isSafeInteger(update.update_id)) throw new Error('invalid update_id');

        const markSeen = () => {
          if (!dedupe || update.update_id === undefined) return;
          seen.set(update.update_id, true);
          while (seen.size > dedupeWindow) seen.delete(seen.keys().next().value);
        };
        if (dedupe && update.update_id !== undefined && seen.has(update.update_id)) {
          res.statusCode = 200; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ok: true, duplicate: true }));
          return;
        }
        if (!this._updateProcessor.canAccept()) {
          res.statusCode = 503; res.end('update queue full');
          return;
        }

        if (awaitProcessing) {
          await this.handleUpdate(update);
          markSeen();
          res.statusCode = 200; res.setHeader('Content-Type', 'application/json'); res.end('{}');
          return;
        }
        markSeen();
        res.statusCode = 200; res.setHeader('Content-Type', 'application/json'); res.end('{}');
        const task = this.handleUpdate(update)
          .catch(async (err) => {
            if (update.update_id !== undefined) seen.delete(update.update_id);
            await this._report({ error: err });
          })
          .then(() => background.delete(task));
        background.add(task);
      } catch (e) {
        if (e && e.code === 'TELEBIBZ_WEBHOOK_TOO_LARGE') { res.statusCode = 413; res.end('payload too large'); return; }
        if (e && e.code === 'TELEBIBZ_WEBHOOK_BODY_TIMEOUT') { res.statusCode = 408; res.end('request timeout'); return; }
        if (e instanceof UpdateQueueFullError) { res.statusCode = 503; res.end('update queue full'); return; }
        res.statusCode = 400; res.end('bad request');
      }
    };
  }

  /* ---------- error cantik ---------- */
  printError(err, ctx) {
    const h = humanize(err);
    log.error(`Telegram error${h.code ? ` (${h.code})` : ''}: ${h.pesan}`);
    if (h.method) log.error(`  saat memanggil : ${h.method}`);
    const c = ctx && ctx.chat ? ctx.chat.id : '-';
    if (c !== '-') log.error(`  di chat        : ${c}`);
    if (h.saran) log.warn(`  💡 saran: ${h.saran}`);
  }
}

function runChain(mws, ctx, next) {
  let i = 0;
  const step = () => (i < mws.length ? mws[i++](ctx, step) : next());
  return step();
}

function escapeRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

module.exports = { TeleBibz };
