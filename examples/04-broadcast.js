// examples/04-broadcast.js — broadcast admin dengan konfirmasi jumlah penerima.
'use strict';

const { TeleBibz, kb } = require('..');

const bot = new TeleBibz(process.env.BOT_TOKEN);
const subscribers = new Set(); // Produksi: simpan di database.
const pending = new Map(); // adminId -> teks yang menunggu konfirmasi

bot.cmd('start', (ctx) => {
  subscribers.add(ctx.chat.id);
  return ctx.reply('Kamu terdaftar untuk menerima pengumuman.');
});

bot.cmd('blast', async (ctx) => {
  if (String(ctx.from.id) !== process.env.ADMIN_ID) return ctx.reply('Perintah ini khusus admin.');
  const text = ctx.message.text.replace(/^\/blast\s*/i, '').trim();
  if (!text) return ctx.reply('Format: /blast isi pengumuman');
  if (!subscribers.size) return ctx.reply('Belum ada penerima terdaftar.');

  pending.set(ctx.from.id, text);
  return ctx.reply(
    `Kirim pengumuman ini ke ${subscribers.size} chat?\n\n${text}`,
    kb.confirm('blast:confirm', 'blast:cancel'),
  );
});

bot.action('blast:cancel', async (ctx) => {
  pending.delete(ctx.from.id);
  await ctx.answerCallbackQuery('Broadcast dibatalkan');
  await ctx.editMessageText('Broadcast dibatalkan.');
});

bot.action('blast:confirm', async (ctx) => {
  if (String(ctx.from.id) !== process.env.ADMIN_ID) {
    return ctx.answerCallbackQuery({ text: 'Khusus admin.', show_alert: true });
  }
  const text = pending.get(ctx.from.id);
  pending.delete(ctx.from.id);
  if (!text) return ctx.answerCallbackQuery({ text: 'Tidak ada broadcast yang menunggu konfirmasi.', show_alert: true });

  await ctx.answerCallbackQuery();
  await ctx.editMessageText(`Mengirim ke ${subscribers.size} chat…`);
  const result = await bot.broadcast([...subscribers], { text });
  await ctx.reply(`Selesai. Terkirim ${result.terkirim}, gagal ${result.gagal}.`);
});

bot.launch();
