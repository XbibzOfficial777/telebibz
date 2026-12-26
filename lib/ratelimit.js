// lib/ratelimit.js — auto-retry 429, throttler antre, dan batas laju per-user.
'use strict';

const dbg = require('debug')('telebibz:ratelimit');

/** Transformer 429: hormati retry_after Telegram (maks maxRetry kali).
 *  Pasang: bot.api.config.use(autoRetry()) */
function autoRetry({ maxRetry = 5, baseDelayMs = 500, maxWaitMs = 60000 } = {}) {
  return async (prev, method, payload) => {
    let attempt = 0;
    for (;;) {
      try { return await prev(method, payload); }
      catch (err) {
        const ra = err && err.parameters && err.parameters.retry_after;
        const isRateLimited = err && (err.error_code === 429 || err.code === 429);
        const wait = Number(ra) * 1000 + baseDelayMs * (attempt + 1);
        // Hanya 429 yang di-retry, dan retry_after raksasa tidak ditunggu:
        // handler yang menggantung berjam-jam lebih buruk daripada error jelas.
        if (isRateLimited && Number.isFinite(ra) && attempt < maxRetry && wait <= maxWaitMs) {
          attempt++;
          dbg('429 pada %s — tidur %dms (attempt %d)', method, wait, attempt);
          await new Promise((r) => setTimeout(r, wait));
          continue;
        }
        throw err;
      }
    }
  };
}

/** Transformer antrean: jaga maks `perSecond` panggilan API global.
 *  Pasang: bot.api.config.use(throttler()) */
function throttler({ perSecond = 28 } = {}) {
  if (!Number.isFinite(perSecond) || perSecond <= 0) throw new RangeError('throttler: perSecond harus > 0');
  const interval = 1000 / perSecond;
  let nextSlot = 0;
  let chain = Promise.resolve();
  return (prev, method, payload) => {
    // Long-poll getUpdates tidak boleh memblokir panggilan lain di belakangnya.
    if (method === 'getUpdates') return prev(method, payload);
    // Antrean hanya mengatur waktu MULAI tiap request (jarak antar-start),
    // bukan menunggu request sebelumnya selesai — throughput tetap perSecond
    // walaupun latensi jaringan tinggi.
    const slot = chain.then(async () => {
      const wait = nextSlot - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      nextSlot = Date.now() + interval;
    });
    chain = slot.then(() => undefined, () => undefined);
    return slot.then(() => prev(method, payload));
  };
}

/** Middleware anti-spam: maks `limit` update per user per `windowMs`. */
function limiter({ windowMs = 2000, limit = 3, onExceeded } = {}) {
  if (!Number.isFinite(windowMs) || windowMs <= 0 || !Number.isInteger(limit) || limit <= 0) {
    throw new RangeError('limiter: windowMs dan limit harus > 0');
  }
  const bucket = new Map();
  let checks = 0;
  return async (ctx, next) => {
    const key = ctx.from && ctx.from.id !== undefined ? `u:${ctx.from.id}` : `c:${ctx.chatId ?? '?'}`;
    const now = Date.now();
    const arr = bucket.get(key) || [];
    const alive = arr.filter((t) => now - t < windowMs);
    if (alive.length >= limit) {
      if (onExceeded) return onExceeded(ctx);
      return; // diamkan spam
    }
    alive.push(now); bucket.set(key, alive);
    // Bersihkan bucket user/chat tidak aktif agar Map tidak tumbuh tanpa batas.
    if (++checks % 256 === 0) {
      for (const [k, times] of bucket) {
        if (!times.some((t) => now - t < windowMs)) bucket.delete(k);
      }
    }
    return next();
  };
}

module.exports = { autoRetry, throttler, limiter };
