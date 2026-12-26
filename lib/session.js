// lib/session.js — sesi per-user-per-chat, tanpa konfigurasi.
'use strict';

/**
 * session({ initial, getKey, storage })
 *  - default getKey: from.id + chat.id (khas), fallback chat.id.
 *  - default storage: Map di memori. Boleh kirim storage custom { read(key), write(key,val), delete(key) }.
 */
const SESSION_KEY_CACHE = Symbol('telebibz.sessionKeyCache');
const DEFAULT_OPTS = {};

function getSessionKey(ctx, opts = DEFAULT_OPTS) {
  // Cache per objek opsi: dua middleware session dengan getKey berbeda pada
  // ctx yang sama tidak boleh saling memakai key.
  let cache = ctx[SESSION_KEY_CACHE];
  if (!cache) {
    cache = new WeakMap();
    Object.defineProperty(ctx, SESSION_KEY_CACHE, { value: cache });
  }
  const cached = cache.get(opts);
  if (cached) {
    if (cached.failed) throw cached.error;
    return cached.key;
  }

  const getKey = opts.getKey || ((current) => {
    const from = current.from && current.from.id;
    const chat = current.chat && current.chat.id;
    if (from !== undefined && chat !== undefined) return `${from}:${chat}`;
    return chat !== undefined ? String(chat) : undefined;
  });
  try {
    const key = getKey(ctx);
    cache.set(opts, { key, failed: false });
    return key;
  } catch (error) {
    cache.set(opts, { error, failed: true });
    throw error;
  }
}

function session(opts = {}) {
  const initial = opts.initial || (() => ({}));
  const store = opts.storage || new Map();

  const read = (k) => (store.read ? store.read(k) : store.get(k));
  const write = (k, v) => (store.write ? store.write(k, v) : store.set(k, v));
  // storage custom boleh punya delete() sendiri; Map punya delete(); kalau tidak ada, tidak apa-apa.
  const del = (k) => (typeof store.delete === 'function' ? store.delete(k) : undefined);

  return async (ctx, next) => {
    const key = getSessionKey(ctx, opts);
    if (key === undefined) { ctx.session = {}; return next(); }
    let s = await read(key);
    const created = s === undefined || s === null;
    if (created) s = initial();
    if (!s || typeof s !== 'object') throw new TypeError('session: initial/storage harus mengembalikan object');
    // onlyWhenChanged: true → hemat I/O untuk storage eksternal (Redis/DB) karena
    // session hanya ditulis kalau memang berubah (deteksi via proxy di bawah).
    const onlyWhenChanged = opts.onlyWhenChanged === true;
    // Deteksi perubahan lewat snapshot JSON, bukan proxy level atas: mutasi
    // nested (mis. progres wizard di ctx.session.__telebibz_wizard.i) juga
    // terdeteksi. Session memang harus serializable untuk storage eksternal.
    const snapshot = onlyWhenChanged && !created ? safeStringify(s) : null;
    ctx.session = s;
    try {
      return await next();
    } finally {
      if (s.__deleted === true) await del(key);
      else if (!onlyWhenChanged || created || snapshot === null || safeStringify(s) !== snapshot) {
        await write(key, s);
      }
    }
  };
}

function safeStringify(value) {
  try { return JSON.stringify(value); } catch { return null; }
}

module.exports = { session, getSessionKey };
