// lib/menus.js — Menu inline ala @grammyjs/menu (mandiri, tanpa dep tambahan).
'use strict';

const { Composer } = require('./composer');

const re = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * const menu = new Menu('cfg');
 * menu.text('Notifikasi', async (ctx) => ctx.answerCallbackQuery('ditekan!'))
 *     .row()
 *     .url('Web', 'https://x')
 *     .submenu('Lanjut', 'cfg-lanjut');
 *
 * bot.use(menu);                          // handler tombol terdaftar otomatis
 * bot.cmd('cfg', async (ctx) =>
 *   ctx.reply('Menu:', { reply_markup: await menu.render(ctx) }));
 */
class Menu extends Composer {
  constructor(id, opts = {}) {
    super();
    if (typeof id !== 'string' || !id || Buffer.byteLength(id) > 60) {
      throw new RangeError('Menu: id harus string 1–60 byte agar callback_data tidak melebihi 64 byte');
    }
    this.id = id;
    this.staleText = opts.staleText || 'Tombol ini sudah tidak berlaku. Buka menunya lagi.';
    this._ops = [];
    this.callbackQuery(new RegExp(`^${re(id)}\\|`), async (ctx) => {
      const i = Number(ctx.callback_query.data.slice(id.length + 1));
      const op = this._ops[i];
      if (!op) return ctx.answerCallbackQuery({ text: this.staleText, show_alert: true }).catch(() => {});
      if (op.type === 'text' && op.handler) return op.handler(ctx);
      if (op.type === 'submenu') {
        const target = this._menus && this._menus.get(op.target);
        if (!target) {
          return ctx.answerCallbackQuery({
            text: 'Menu tujuan tidak ditemukan. Buka menu dari awal.',
            show_alert: true,
          }).catch(() => {});
        }
        try { await ctx.editMessageReplyMarkup({ reply_markup: await target.render(ctx) }); }
        catch { /* pesan mungkin termodifikasi */ }
        return ctx.answerCallbackQuery().catch(() => {});
      }
      return ctx.answerCallbackQuery().catch(() => {});
    });
  }

  _add(o) {
    const callbackData = `${this.id}|${this._ops.length}`;
    if (Buffer.byteLength(callbackData) > 64) {
      throw new RangeError('Menu: callback_data melebihi 64 byte; pendekkan id menu');
    }
    this._ops.push(o);
    return this;
  }

  /** Tombol teks + handler. Label boleh string atau (ctx) => string untuk keadaan dinamis. */
  text(label, handler) { return this._add({ type: 'text', label, handler }); }
  /** Tombol tautan. Label boleh string atau (ctx) => string. */
  url(label, link, opts = {}) { return this._add({ type: 'url', label, link, opts }); }
  /** Tombol WebApp. Label boleh string atau (ctx) => string. */
  webApp(label, link) { return this._add({ type: 'webApp', label, link }); }
  /** Tombol pindah ke menu lain. Label boleh string atau (ctx) => string. */
  submenu(label, targetId) { return this._add({ type: 'submenu', label, target: targetId }); }
  /** Baris baru. */
  row() { return this._add({ type: 'row' }); }
  /** Shortcut: kembali ke menu parent. */
  back(label = 'Kembali', parentId) { return this.submenu(label, parentId); }

  /** Render keyboard (inline_keyboard). */
  async render(ctx) {
    const rows = [[]];
    const push = (b) => rows[rows.length - 1].push(b);
    for (let i = 0; i < this._ops.length; i++) {
      const o = this._ops[i];
      if (o.type === 'row') { rows.push([]); continue; }
      const label = typeof o.label === 'function' ? String(await o.label(ctx)) : o.label;
      if (o.type === 'url') { push({ text: label, url: o.link, ...(o.opts.style ? { style: o.opts.style } : {}), ...(o.opts.iconId ? { icon_custom_emoji_id: o.opts.iconId } : {}) }); continue; }
      if (o.type === 'webApp') { push({ text: label, web_app: { url: o.link } }); continue; }
      push({ text: label, callback_data: `${this.id}|${i}` });
    }
    return { inline_keyboard: rows.filter((r) => r.length) };
  }
}

/**
 * Wadah beberapa menu terkait (dengan submenu silang):
 *   const mc = new MenuContainer();
 *   const utama = mc.create('utama'), lanjut = mc.create('lanjut');
 *   utama.submenu('Lanjut', 'lanjut'); lanjut.back('Kembali', 'utama');
 *   bot.use(mc);
 */
class MenuContainer extends Composer {
  constructor() { super(); this._menus = new Map(); }
  create(id) {
    if (this._menus.has(id)) throw new Error(`MenuContainer: id menu "${id}" sudah dipakai (duplikat)`);
    const m = new Menu(id);
    m._menus = this._menus;
    this._menus.set(id, m);
    this.use(m);
    return m;
  }
  get(id) { return this._menus.get(id); }
}

module.exports = { Menu, MenuContainer };
