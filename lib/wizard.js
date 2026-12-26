// lib/wizard.js — percakapan tanya-jawab berurutan (form) berbasis sesi.
// Tombol pilihan (reply/inline keyboard), mode tampilan 'send' | 'edit' |
// 'delete', cleanup pesan, dan placeholder progres {step}/{total} pada ask.
'use strict';

const crypto = require('crypto');

const KEY = '__telebibz_wizard';

/**
 * Definisi wizard:
 * {
 *   mode: 'send' | 'edit' | 'delete',   // ops, default 'send' (per-step bisa override)
 *   cleanup: true,                       // ops: hapus pesan tanya terakhir saat selesai
 *   removeKeyboard: true,                // ops: singkirkan reply keyboard saat selesai
 *   steps: [
 *     { key:'nama', ask:'Siapa namamu?' },
 *     { key:'jk', ask:'Jenis kelamin?', buttons: ['Laki-laki', 'Perempuan'] },
 *     { key:'setuju', ask:'Setuju?', inline: true,
 *       buttons: [[{ text:'✅ Ya', value:'ya' }, { text:'❌ Tidak', value:'tdk' }]] },
 *     { key:'umur', ask:'Umur berapa?', parse: Number, mode: 'edit', onlyButtons: false,
 *       validate: (n) => (n>0 && n<120) ? null : 'Umur tidak masuk akal, ulangi:' },
 *   ],
 *   done: async (answers, ctx) => {},
 *   cancelWords: ['batal', '/batal', 'cancel'],   // ops, default ada
 *   onCancel: (ctx) => ctx.reply('Dibatalkan.'),  // ops
 *   messages: { cancelled, staleButton, onlyButtons, nonText }, // ops, teks bawaan
 * }
 * Teks `ask` boleh memakai {step} dan {total} untuk progres, misalnya
 * 'Langkah {step} dari {total}. Nama kamu?'
 *
 * Format `buttons`:
 *   ['A', 'B']                          → label polos, nilai = label
 *   [{ text:'A', value:'a' }]           → label + nilai berbeda (flat, disusun 2 per baris)
 *   [['A','B'], ['C']]                  → baris eksplisit (reply maupun inline)
 * `inline: true`  → tombol callback (klik = nilai langsung, tanpa mengetik)
 * `onlyButtons: true` → tolak ketikan bebas, wajib pilih tombol
 */
// Registry global hanya untuk pemakaian mandiri (wizard.define langsung).
// Setiap instance TeleBibz memakai registry sendiri supaya dua bot dalam
// satu proses tidak saling menimpa definisi wizard dengan id yang sama.
const wizards = new Map();

const DEFAULT_MESSAGES = {
  cancelled: 'Formulir dibatalkan.',
  staleButton: 'Tombol ini sudah tidak berlaku. Buka formulirnya lagi dari awal.',
  onlyButtons: 'Pilih salah satu tombol yang tersedia.',
  nonText: 'Kirim jawaban berupa teks, atau ketik batal untuk berhenti.',
};

function define(id, def, registry = wizards) {
  if (!def || !Array.isArray(def.steps) || !def.steps.length || typeof def.done !== 'function') {
    throw new Error(`wizard "${id}" butuh steps[] dan done(answers, ctx)`);
  }
  const cancelWords = new Set((def.cancelWords || ['batal', '/batal', 'cancel']).map((s) => String(s).toLowerCase()));
  registry.set(id, { ...def, cancelWords, messages: { ...DEFAULT_MESSAGES, ...(def.messages || {}) } });
  return id;
}

function get(id, registry = wizards) { return registry.get(id); }

/** Teks pertanyaan langkah idx, dengan placeholder progres terisi. */
async function askText(ctx, def, idx) {
  const step = def.steps[idx];
  const raw = typeof step.ask === 'function'
    ? await step.ask(ctx, { step: idx + 1, total: def.steps.length })
    : step.ask;
  return String(raw)
    .replaceAll('{step}', String(idx + 1))
    .replaceAll('{total}', String(def.steps.length));
}

/* ---------- normalisasi tombol ---------- */
function normalizeButtons(input) {
  if (!Array.isArray(input) || !input.length) return null;
  const norm = (b) => (b && typeof b === 'object' && b.text !== undefined
    ? { text: String(b.text), value: b.value !== undefined ? b.value : String(b.text) }
    : { text: String(b), value: String(b) });
  if (Array.isArray(input[0])) return input.map((r) => (Array.isArray(r) ? r : [r]).map(norm));
  // daftar flat → susun rapi maksimal 2 tombol per baris
  const flat = input.map(norm);
  const rows = [];
  for (let i = 0; i < flat.length; i += 2) rows.push(flat.slice(i, i + 2));
  return rows;
}
const flatten = (rows) => rows.reduce((a, r) => a.concat(r), []);

/** Susun reply_markup untuk langkah ke-`idx` (jika ada tombolnya). */
function stepExtra(def, st, idx) {
  const step = def.steps[idx];
  const extra = { ...(step.opts || {}) };
  const rows = normalizeButtons(step.buttons);
  if (!rows) return extra;
  if (step.inline) {
    let n = 0;
    extra.reply_markup = {
      inline_keyboard: rows.map((r) => r.map((b) => ({
        text: b.text,
        callback_data: `wiz:${st.cb}:${idx}:${n++}`,
      }))),
    };
  } else {
    st.rk = true; // pernah memakai reply keyboard → perlu dibersihkan saat selesai
    extra.reply_markup = {
      keyboard: rows.map((r) => r.map((b) => ({ text: b.text }))),
      resize_keyboard: true,
      ...(step.oneTime ? { one_time_keyboard: true } : {}),
    };
  }
  return extra;
}

/** Tampilkan pertanyaan langkah `idx` sesuai mode ('send' | 'edit' | 'delete'). */
async function tampil(ctx, st, def, idx, text) {
  const step = def.steps[idx];
  const mode = step.mode || def.mode || 'send';
  const extra = stepExtra(def, st, idx);

  if (mode === 'edit' && st.msgId) {
    try {
      await ctx.api.editMessageText(st.chatId, st.msgId, text, extra);
      return;
    } catch (e) {
      if (/not modified/i.test((e && (e.description || e.message)) || '')) return;
      // pesan tak ditemukan (sudah dihapus) → jatuh ke kirim baru
    }
  } else if (mode === 'delete' && st.msgId) {
    try { await ctx.api.deleteMessage(st.chatId, st.msgId); } catch { /* sudah hilang */ }
    st.msgId = undefined;
  }
  const sent = await ctx.reply(text, extra);
  if (sent && sent.message_id) { st.chatId = ctx.chatId; st.msgId = sent.message_id; }
}

/** Bersihkan jejak wizard: hapus pesan tanya (cleanup) + singkirkan reply keyboard. */
async function bersih(ctx, st, def) {
  if (!def) return;
  const cleanupOn = def.cleanup !== undefined ? !!def.cleanup : (def.mode === 'delete');
  if (cleanupOn && st.msgId) {
    try { await ctx.api.deleteMessage(st.chatId, st.msgId); } catch { /* sudah hilang */ }
  }
  if (st.rk && def.removeKeyboard !== false) {
    try {
      await ctx.api.sendMessage(st.chatId, '\u200b', { reply_markup: { remove_keyboard: true } });
    } catch { /* chat tak terjangkau */ }
  }
}

/** Mulai wizard dari handler mana pun (command/action/dll). */
async function start(ctx, id, registry = wizards) {
  const def = registry.get(id);
  if (!def) throw new Error(`wizard "${id}" belum didefinisikan`);
  if (!ctx.session) throw new Error('telebibz: session belum aktif (lib internal)');
  const st = { id, i: 0, ans: {}, cb: crypto.randomBytes(6).toString('hex') };
  // State baru disimpan setelah pertanyaan pertama berhasil terkirim.
  const sent = await tampil(ctx, st, def, 0, await askText(ctx, def, 0));
  ctx.session[KEY] = st;
  return sent;
}

/** Proses satu jawaban (teks ketikan ATAU nilai tombol) untuk langkah aktif. */
async function jawab(ctx, st, def, input) {
  const step = def.steps[st.i];
  let value = input;
  if (step.parse) value = await step.parse(input, ctx);
  if (step.validate) {
    const errMsg = await step.validate(value, ctx);
    if (errMsg) {
      // Pertanyaan ditampilkan lagi di bawah pesan error supaya user tidak
      // kehilangan konteks, terutama pada mode edit/delete.
      return tampil(ctx, st, def, st.i, `${errMsg}\n\n${await askText(ctx, def, st.i)}`);
    }
  }
  // Commit state hanya setelah pertanyaan berikutnya (atau done) berhasil.
  // Kalau pengiriman gagal, jawaban user berikutnya tidak boleh diperlakukan
  // sebagai jawaban atas pertanyaan yang tidak pernah terkirim.
  const prev = { i: st.i, ans: { ...st.ans }, msgId: st.msgId, chatId: st.chatId, rk: st.rk };
  st.ans[step.key] = value;
  st.i += 1;
  try {
    if (st.i >= def.steps.length) {
      await bersih(ctx, st, def);
      delete ctx.session[KEY];
      return await def.done(st.ans, ctx);
    }
    return await tampil(ctx, st, def, st.i, await askText(ctx, def, st.i));
  } catch (err) {
    Object.assign(st, prev);
    ctx.session[KEY] = st;
    throw err;
  }
}

/** Batalkan wizard yang sedang berjalan secara programatis. */
async function cancel(ctx, registry = wizards) {
  const st = ctx.session && ctx.session[KEY];
  if (!st) return false;
  const def = registry.get(st.id);
  await bersih(ctx, st, def);
  delete ctx.session[KEY];
  if (def && def.onCancel) { await def.onCancel(ctx); return true; }
  await ctx.reply(def ? def.messages.cancelled : DEFAULT_MESSAGES.cancelled);
  return true;
}

/** Edit pesan-tanya wizard yang sedang tampil (fallback: kirim baru). */
async function editAsk(ctx, text, extra = {}) {
  const st = ctx.session && ctx.session[KEY];
  if (!st || !st.msgId) return ctx.reply(text, extra);
  try { await ctx.api.editMessageText(st.chatId, st.msgId, text, extra); }
  catch {
    const sent = await ctx.reply(text, extra);
    if (sent && sent.message_id) { st.chatId = ctx.chatId; st.msgId = sent.message_id; }
  }
}

/** Hapus pesan-tanya wizard yang sedang tampil. */
async function deleteAsk(ctx) {
  const st = ctx.session && ctx.session[KEY];
  if (!st || !st.msgId) return false;
  try { await ctx.api.deleteMessage(st.chatId, st.msgId); } catch { /* sudah hilang */ }
  st.msgId = undefined;
  return true;
}

/** Middleware global: memproses jawaban wizard yang sedang berjalan. */
function middleware(registry = wizards) {
  return async (ctx, next) => {
    const st = ctx.session && ctx.session[KEY];
    if (!st) return next();
    const def = registry.get(st.id);
    if (!def || !Number.isSafeInteger(st.i) || st.i < 0 || st.i >= def.steps.length ||
        !st.ans || typeof st.ans !== 'object' || Array.isArray(st.ans) || typeof st.cb !== 'string') {
      delete ctx.session[KEY];
      return next();
    }
    /* ---- klik tombol inline (callback_query) ---- */
    const q = ctx.callback_query;
    if (q && typeof q.data === 'string') {
      const m = /^wiz:([a-z0-9]+):(\d+):(\d+)$/i.exec(q.data);
      if (m) {
        const stale = (pesan) => ctx.answerCallbackQuery({ text: pesan, show_alert: true }).catch(() => {});
        if (m[1] !== st.cb || Number(m[2]) !== st.i) return stale(def.messages.staleButton);
        const rows = normalizeButtons(def.steps[st.i].buttons);
        const tombol = rows && flatten(rows)[Number(m[3])];
        if (!tombol) return stale(def.messages.staleButton);
        await ctx.answerCallbackQuery().catch(() => {});
        return jawab(ctx, st, def, tombol.value);
      }
      // Callback lain (menu, tombol fitur lain) diteruskan ke handler-nya;
      // wizard tetap menunggu jawaban di langkah yang sama.
      return next();
    }
    // Update selain pesan/callback (inline query, reaction, dll) bukan
    // urusan wizard — teruskan.
    if (!ctx.message) return next();

    /* ---- jawaban teks (caption media juga dihitung jawaban) ---- */
    const rawText = ctx.message && (typeof ctx.message.text === 'string' ? ctx.message.text
      : typeof ctx.message.caption === 'string' ? ctx.message.caption : null);
    const text = rawText === null ? null : rawText.trim();
    if (text === null) {
      // Media tanpa caption: beri petunjuk sekali per langkah, jangan diam
      // total dan jangan mengulang petunjuk untuk setiap kiriman.
      const m = ctx.message;
      const isMedia = m && (m.photo || m.video || m.document || m.sticker || m.voice ||
        m.audio || m.animation || m.video_note || m.contact || m.location);
      if (isMedia && st.warnedStep !== st.i) {
        st.warnedStep = st.i;
        return ctx.reply(def.messages.nonText);
      }
      return;
    }

    // Perintah lain (mis. /start untuk memulai ulang) diteruskan, bukan
    // ditelan sebagai jawaban. Kata batal tetap ditangani di bawah.
    if (text.startsWith('/') && !def.cancelWords.has(text.toLowerCase())) return next();

    if (def.cancelWords.has(text.toLowerCase())) {
      await bersih(ctx, st, def);
      delete ctx.session[KEY];
      if (def.onCancel) return def.onCancel(ctx);
      return ctx.reply(def.messages.cancelled);
    }

    const step = def.steps[st.i];
    let input = text;
    const rows = normalizeButtons(step.buttons);
    if (rows) {
      const hit = flatten(rows).find((b) => b.text.toLowerCase() === text.toLowerCase());
      if (hit) input = hit.value; // tekan tombol reply → pakai nilainya
      else if (step.onlyButtons) {
        const pesan = step.onlyButtons === true ? def.messages.onlyButtons : step.onlyButtons;
        return tampil(ctx, st, def, st.i, `${pesan}\n\n${await askText(ctx, def, st.i)}`);
      }
    }
    return jawab(ctx, st, def, input);
  };
}

/** True kalau user ini sedang di tengah wizard. */
function active(ctx) { return Boolean(ctx.session && ctx.session[KEY]); }

module.exports = { define, get, start, middleware, active, cancel, editAsk, deleteAsk, KEY, DEFAULT_MESSAGES };
