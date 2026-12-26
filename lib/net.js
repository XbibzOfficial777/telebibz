// lib/net.js — transport Bot API (axios keep-alive, proxy, timeout,
// multipart attach://, batas respons, dan validasi trust boundary).
'use strict';

const axios = require('axios');
const crypto = require('crypto');
const http = require('http');
const https = require('https');
const dbg = require('debug')('telebibz:net');
let HttpsProxyAgent = null;
try { ({ HttpsProxyAgent } = require('https-proxy-agent')); } catch { /* proxy opsional */ }

const { File } = require('./file');
const mime = require('mime-types');

const DEFAULT_MAX_RESPONSE_BYTES = 50 * 1024 * 1024;
const DEFAULT_MAX_DOWNLOAD_BYTES = 100 * 1024 * 1024;
const MAX_PAYLOAD_DEPTH = 100;

/** Error API Telegram dengan konteks debugging. Payload tidak enumerable agar
 * tidak ikut ter-log utuh saat error diserialisasi. */
class ApiError extends Error {
  constructor(description, errorCode, method, payload, parameters) {
    super(description);
    this.name = 'ApiError';
    this.description = description;
    this.error_code = errorCode;
    this.parameters = parameters || {};
    this.method = method;
    Object.defineProperty(this, 'payload', { value: payload, enumerable: false });
  }
}

const keepAliveHttp = new http.Agent({ keepAlive: true, maxSockets: 64 });
const keepAliveHttps = new https.Agent({ keepAlive: true, maxSockets: 64 });

/** Agent HTTP(S) sesuai opsi: proxy kalau ada, kalau tidak keep-alive bersama. */
function makeAgent(proxy) {
  if (proxy && HttpsProxyAgent) return new HttpsProxyAgent(proxy);
  return keepAliveHttps;
}

function validateMethod(method) {
  if (typeof method !== 'string' || !/^[A-Za-z][A-Za-z0-9]*$/.test(method)) {
    throw new TypeError('TeleBibz: nama metode Bot API tidak valid');
  }
  return method;
}

function validateApiRoot(value) {
  const raw = value || 'https://api.telegram.org';
  let url;
  try { url = new URL(raw); } catch { throw new TypeError('TeleBibz: apiRoot harus URL valid'); }
  if (url.username || url.password || url.search || url.hash) {
    throw new TypeError('TeleBibz: apiRoot tidak boleh berisi kredensial, query, atau fragment');
  }
  const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new TypeError('TeleBibz: apiRoot harus HTTPS (HTTP hanya untuk localhost)');
  }
  return url.toString().replace(/\/$/, '');
}

function validateByteLimit(value, fallback, name) {
  const limit = value ?? fallback;
  if (limit !== Infinity && (!Number.isSafeInteger(limit) || limit < 1)) {
    throw new RangeError(`TeleBibz: ${name} harus bilangan bulat positif atau Infinity`);
  }
  return limit;
}

/**
 * Bangun fungsi transport (method, payload) => result.
 * opts: { apiRoot, proxy, timeoutMs, uploadTimeoutMs, maxResponseBytes, headers }
 */
function createTransport(token, opts = {}) {
  const apiRoot = validateApiRoot(opts.apiRoot);
  const agent = makeAgent(opts.proxy);
  const maxResponseBytes = validateByteLimit(opts.maxResponseBytes, DEFAULT_MAX_RESPONSE_BYTES, 'maxResponseBytes');
  // Upload multipart (file besar) butuh waktu jauh lebih lama daripada getUpdates.
  const uploadTimeoutMs = opts.uploadTimeoutMs || Math.max(Number(opts.timeoutMs) || 35000, 300000);
  const client = axios.create({
    baseURL: `${apiRoot}/bot${token}/`,
    httpAgent: keepAliveHttp,
    httpsAgent: agent,
    timeout: opts.timeoutMs || 35000, // sedikit > long-poll 25s
    headers: opts.headers || {},
    maxContentLength: maxResponseBytes,
    maxBodyLength: Infinity,
    maxRedirects: 0,
    proxy: false, // kendalikan lewat httpsAgent sendiri
  });

  return async function transport(method, payload = {}) {
    validateMethod(method);
    if (dbg.enabled) {
      const keys = payload && typeof payload === 'object' ? Object.keys(payload).slice(0, 20).join(',') : '';
      dbg('--> %s payloadKeys=%s', method, keys);
    }
    const files = [];
    // Deep-walk: File di MANA PUN (media[i].media, photo top-level, thumbnail, dll)
    const clean = collectAttach(payload, files);

    let data;
    const config = {};
    if (files.length) {
      const fd = new FormData();
      for (const [k, v] of Object.entries(clean)) fd.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
      for (const [an, f] of files) {
        const buf = await f.data();
        fd.append(an, new Blob([buf], { type: f.type || mime.lookup(f.filename) || 'application/octet-stream' }), f.filename || an);
      }
      data = fd;
    } else {
      data = JSON.stringify(clean);
      config.headers = { 'Content-Type': 'application/json' };
    }

    let res;
    try {
      const perRequest = files.length ? { ...config, timeout: uploadTimeoutMs } : config;
      res = await client.post(method, data, perRequest);
    } catch (err) {
      const d = err.response && err.response.data;
      if (d && typeof d === 'object' && !Array.isArray(d)) {
        dbg('<-- ERR %s: %s', method, d.description);
        throw new ApiError(d.description || `HTTP ${err.response.status}`, d.error_code || err.response.status, method, payload, d.parameters);
      }
      // error jaringan murni: tag agar Runner menganggapnya sementara
      err.network = !err.response;
      dbg('<-- NETWORK ERR %s: %s', method, err.message);
      throw err;
    }
    const env = res.data;
    if (!env || typeof env !== 'object' || Array.isArray(env) || typeof env.ok !== 'boolean') {
      throw new ApiError('Respons Bot API tidak valid', res.status, method, payload, {});
    }
    if (!env.ok) {
      dbg('<-- ERR %s: %s', method, env.description);
      throw new ApiError(env.description || 'unknown error', env.error_code, method, payload, env.parameters);
    }
    dbg('<-- OK %s', method);
    return env.result;
  };
}

function validateFilePath(filePath) {
  const raw = String(filePath || '').replace(/^\/+/, '');
  if (!raw || raw.includes('\\') || raw.includes('?') || raw.includes('#') || raw.includes('\0')) {
    throw new TypeError('download: file_path tidak valid');
  }
  const segments = raw.split('/');
  for (const segment of segments) {
    let decoded;
    try { decoded = decodeURIComponent(segment); } catch { throw new TypeError('download: file_path tidak valid'); }
    if (!segment || decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\')) {
      throw new TypeError('download: file_path tidak valid');
    }
  }
  return segments.map((segment) => encodeURIComponent(decodeURIComponent(segment))).join('/');
}

/**
 * Downloader file Bot API yang sadar apiRoot + proxy + timeout + batas ukuran.
 * Default maxBytes 100 MB; naikkan eksplisit untuk Local Bot API Server.
 */
function createDownloader(token, opts = {}) {
  const apiRoot = validateApiRoot(opts.apiRoot);
  const agent = makeAgent(opts.proxy);
  const defaultTimeout = opts.downloadTimeoutMs || 60000;
  return async function download(filePath, dest, dlOpts = {}) {
    if (!dest) throw new Error('download: tujuan (path/stream) wajib');
    const fs = require('fs');
    const { pipeline } = require('stream/promises');
    const maxBytes = validateByteLimit(dlOpts.maxBytes, DEFAULT_MAX_DOWNLOAD_BYTES, 'maxBytes');
    const timeoutMs = dlOpts.timeoutMs || defaultTimeout;
    // Hanya opsi axios yang aman diteruskan; field kritis tidak bisa ditimpa caller.
    const extra = { ...(dlOpts.axios || {}), ...dlOpts };
    const axiosConfig = {};
    for (const key of ['headers', 'adapter', 'signal', 'auth']) {
      if (extra[key] !== undefined) axiosConfig[key] = extra[key];
    }
    const safePath = validateFilePath(filePath);
    const url = `${apiRoot}/file/bot${token}/${safePath}`;
    const res = await axios.get(url, {
      ...axiosConfig,
      responseType: 'stream',
      httpsAgent: agent,
      httpAgent: keepAliveHttp,
      timeout: timeoutMs,
      maxContentLength: maxBytes,
      maxBodyLength: Infinity,
      maxRedirects: 0,
      proxy: false,
      validateStatus: (status) => status >= 200 && status < 300,
    });
    let received = 0;
    res.data.on('data', (c) => {
      received += c.length;
      if (received > maxBytes) res.data.destroy(new Error(`download: file > ${maxBytes} byte (batas maxBytes)`));
    });
    if (typeof dest !== 'string') {
      await pipeline(res.data, dest);
      return dest;
    }
    // Tulis ke file temporer eksklusif di direktori yang sama, rename hanya
    // saat sukses: unduhan gagal tidak meninggalkan file parsial yang valid,
    // dan symlink yang sudah ditanam tidak diikuti.
    const tmp = `${dest}.part-${process.pid}-${crypto.randomBytes(8).toString('hex')}`;
    try {
      await pipeline(res.data, fs.createWriteStream(tmp, { flags: 'wx', mode: 0o600 }));
      await fs.promises.rename(tmp, dest);
    } catch (err) {
      await fs.promises.rm(tmp, { force: true }).catch(() => {});
      throw err;
    }
    return dest;
  };
}

/**
 * Rekursif: salin payload sambil mengganti File/Buffer jadi "attach://fileN".
 * Menghormati toJSON(), mempertahankan null eksplisit, hanya membuang
 * undefined, dan menolak payload sirkular/terlalu dalam sebelum request.
 */
function collectAttach(value, files, seen = new WeakSet(), depth = 0) {
  if (depth > MAX_PAYLOAD_DEPTH) throw new TypeError('payload terlalu dalam untuk dikirim ke Bot API');
  if (value instanceof File) {
    const an = `file${files.length}`;
    files.push([an, value]);
    return `attach://${an}`;
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    const an = `file${files.length}`;
    files.push([an, new File(value)]);
    return `attach://${an}`;
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) throw new TypeError('payload sirkular tidak bisa dikirim ke Bot API');
    seen.add(value);
    try {
      return value.map((v) => collectAttach(v, files, seen, depth + 1));
    } finally {
      seen.delete(value);
    }
  }
  if (value && typeof value === 'object') {
    if (seen.has(value)) throw new TypeError('payload sirkular tidak bisa dikirim ke Bot API');
    seen.add(value);
    try {
      if (typeof value.toJSON === 'function') return collectAttach(value.toJSON(), files, seen, depth + 1);
      const o = {};
      for (const [k, v] of Object.entries(value)) {
        if (v === undefined) continue;
        // Jangan biarkan key khusus mengubah prototype object hasil.
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        o[k] = collectAttach(v, files, seen, depth + 1);
      }
      return o;
    } finally {
      seen.delete(value);
    }
  }
  return value;
}

module.exports = {
  createTransport,
  createDownloader,
  makeAgent,
  ApiError,
  validateMethod,
  validateApiRoot,
  validateFilePath,
};
