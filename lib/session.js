// lib/session.js — sesi per-user-per-chat, tanpa konfigurasi.
'use strict';

/**
 * session({ initial, getKey, storage, maxEntries, ttlMs })
 *  - default getKey: from.id + chat.id (khas), fallback chat.id.
 *  - default storage: Map LRU di memori, maks 10.000 entry, TTL 24 jam.
 *    Boleh kirim storage custom { read(key), write(key,val), delete(key) }.
 *  - session baru yang tidak disentuh handler tidak disimpan, supaya update
 *    dari banyak user/chat unik tidak menumbuhkan storage tanpa batas.
 */
const SESSION_KEY_CACHE = Symbol('telebibz.sessionKeyCache');
const DEFAULT_OPTS = {};
const DEFAULT_MAX_ENTRIES = 10000;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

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
  const maxEntries = opts.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 1) {
    throw new RangeError('session: maxEntries harus bilangan bulat positif');
  }
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
    throw new RangeError('session: ttlMs harus > 0');
  }

  const customStorage = opts.storage;
  const memory = customStorage ? null : new Map(); // key -> { value, expiresAt }

  const read = async (k) => {
    if (customStorage) {
      return customStorage.read ? customStorage.read(k) : customStorage.get(k);
    }
    const entry = memory.get(k);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      memory.delete(k);
      return undefined;
    }
    // LRU touch.
    memory.delete(k);
    memory.set(k, entry);
    return entry.value;
  };
  const write = async (k, v) => {
    if (customStorage) {
      return customStorage.write ? customStorage.write(k, v) : customStorage.set(k, v);
    }
    memory.delete(k);
    memory.set(k, { value: v, expiresAt: Date.now() + ttlMs });
    while (memory.size > maxEntries) memory.delete(memory.keys().next().value);
    return undefined;
  };
  const del = async (k) => {
    if (customStorage) {
      return typeof customStorage.delete === 'function' ? customStorage.delete(k) : undefined;
    }
    memory.delete(k);
    return undefined;
  };

  return async (ctx, next) => {
    const key = getSessionKey(ctx, opts);
    if (key === undefined) { ctx.session = {}; return next(); }
    let s = await read(key);
    const created = s === undefined || s === null;
    if (created) s = initial();
    if (!s || typeof s !== 'object') throw new TypeError('session: initial/storage harus mengembalikan object');
    // onlyWhenChanged: true → hemat I/O untuk storage eksternal (Redis/DB) karena
    // session hanya ditulis kalau memang berubah. Snapshot JSON juga dipakai
    // untuk session baru: yang tidak disentuh handler tidak disimpan sama sekali.
    const onlyWhenChanged = opts.onlyWhenChanged === true;
    const snapshot = safeStringify(s);
    ctx.session = s;

    let result;
    let primaryError;
    try {
      result = await next();
    } catch (err) {
      primaryError = err;
    }

    try {
      const changed = snapshot === null || safeStringify(s) !== snapshot;
      if (s.__deleted === true) await del(key);
      else if (created ? changed : (!onlyWhenChanged || changed)) await write(key, s);
    } catch (storageError) {
      if (primaryError) {
        // Error handler adalah error utama; kegagalan storage jangan menutupinya.
        if (primaryError.cause === undefined) primaryError.cause = storageError;
      } else {
        throw storageError;
      }
    }
    if (primaryError) throw primaryError;
    return result;
  };
}

function safeStringify(value) {
  try { return JSON.stringify(value); } catch { return null; }
}

module.exports = { session, getSessionKey };
