// lib/keyboard.js — pembangun tombol inline, tanpa perlu tahu struktur mentah API.
'use strict';

/**
 * Buat tombol callback.
 *   btn('Menu', 'menu')
 *   btn('Hapus', 'del', 'danger')                      // warna merah
 *   btn('Gas', 'go', 'success', '5408846744727334338') // + ikon animated
 *   btn('Segera hadir', null, null, null, { disabled: true })  // tombol mati (Bot API 10.3)
 * Warna (Bot API 9.4): 'danger' merah · 'success' hijau · 'primary' biru/ungu.
 * iconId = custom_emoji_id animated (butuh Premium owner / username Fragment).
 */
function btn(text, callbackData, style, iconId, opts = {}) {
  if (callbackData !== undefined && callbackData !== null && !opts.disabled) {
    const bytes = Buffer.byteLength(String(callbackData), 'utf8');
    if (bytes < 1 || bytes > 64) {
      throw new RangeError(`btn: callback_data harus 1–64 byte (sekarang ${bytes} byte)`);
    }
  }
  // Tombol nonaktif: Telegram memakai field `disabled` (objek kosong), bukan
  // callback_data — dipakai untuk slot yang belum tersedia / anti-klik ganda.
  if (opts.disabled || callbackData === undefined || callbackData === null) {
    const b = { text, disabled: {} };
    if (style) b.style = style;
    if (iconId) b.icon_custom_emoji_id = String(iconId);
    return b;
  }
  const b = { text, callback_data: String(callbackData) };
  if (style) b.style = style;
  if (iconId) b.icon_custom_emoji_id = String(iconId);
  return b;
}
/** Tombol mati yang tidak melakukan apa-apa (Bot API 10.3, class DisabledButton). */
btn.disabled = (text, style, iconId) => btn(text, undefined, style, iconId, { disabled: true });

/** Tombol tautan (membuka URL). */
function url(text, link, style, iconId) {
  const b = { text, url: String(link) };
  if (style) b.style = style;
  if (iconId) b.icon_custom_emoji_id = String(iconId);
  return b;
}

/** Tombol WebApp (khusus chat pribadi). */
function webApp(text, link, iconId) {
  const b = { text, web_app: { url: String(link) } };
  if (iconId) b.icon_custom_emoji_id = String(iconId);
  return b;
}

/** Tombol salin teks ke clipboard. */
function copy(text, value, iconId) {
  const b = { text, copy_text: { text: String(value) } };
  if (iconId) b.icon_custom_emoji_id = String(iconId);
  return b;
}

/**
 * Susun keyboard dari array 2 dimensi baris-kolom, lalu kirim apa adanya lewat
 * ctx.reply(..., { keyboard: kb([...]) }) atau simpan sebagai markup.
 */
function kb(rows) {
  return { reply_markup: { inline_keyboard: rows } };
}

/** Versi markup polos (untuk editMessageReplyMarkup dll). */
kb.markup = (rows) => ({ inline_keyboard: rows });

/** Konfirmasi dua pilihan. Batal tidak diwarnai merah: membatalkan bukan aksi destruktif. */
kb.confirm = (yesData, noData, labelYes = 'Ya, lanjut', labelNo = 'Tidak') =>
  kb([[btn(labelYes, yesData, 'success'), btn(labelNo, noData)]]);

module.exports = { btn, url, webApp, copy, kb };

/* ===== kelas builder fluent (kompat gaya grammY) ===== */
class InlineKeyboard {
  constructor(initRows = []) { this.rows = initRows; }
  _add(b) { (this.rows[this.rows.length - 1] || (this.rows.push([]), this.rows[this.rows.length - 1])).push(b); return this; }
  text(t, data, style, iconId) { return this._add(btn(t, data, style, iconId)); }
  url(t, link, style, iconId) { return this._add(url(t, link, style, iconId)); }
  webApp(t, link, iconId) { return this._add(webApp(t, link, iconId)); }
  copy(t, v, iconId) { return this._add(copy(t, v, iconId)); }
  /** Tombol nonaktif (Bot API 10.3). */
  disabled(t, style, iconId) { return this._add(btn.disabled(t, style, iconId)); }
  row() {
    const last = this.rows[this.rows.length - 1];
    if (!last || last.length) this.rows.push([]);
    return this;
  }
  build() { return { reply_markup: { inline_keyboard: this.rows.filter((r) => r.length) } }; }
}
class Keyboard {
  constructor() { this.rows = [[]]; this.opts = { resize_keyboard: true }; }
  _add(b) { this.rows[this.rows.length - 1].push(b); return this; }
  text(t) { return this._add({ text: t }); }
  requestContact(t) { return this._add({ text: t, request_contact: true }); }
  requestLocation(t) { return this._add({ text: t, request_location: true }); }
  row() { if (this.rows[this.rows.length - 1].length) this.rows.push([]); return this; }
  resized(v = true) { this.opts.resize_keyboard = v; return this; }
  oneTime(v = true) { this.opts.one_time_keyboard = v; return this; }
  build() {
    return { reply_markup: { keyboard: this.rows.filter((r) => r.length), ...this.opts } };
  }
}

module.exports = { btn, url, webApp, copy, kb, InlineKeyboard, Keyboard };
