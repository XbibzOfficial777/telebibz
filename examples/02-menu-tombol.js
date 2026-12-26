// examples/02-menu-tombol.js — inline keyboard dan callback.
'use strict';

const { TeleBibz, btn, url, kb } = require('..');

const bot = new TeleBibz(process.env.BOT_TOKEN);

bot.cmd('menu', (ctx) =>
  ctx.reply('Menu utama — pilih layanan:', kb([
    [btn('Paket premium', 'premium', 'primary'), btn('Bantuan', 'bantuan')],
    [url('Website', 'https://example.com')],
    [btn('Tutup', 'tutup')],
  ])));

bot.action('premium', async (ctx) => {
  await ctx.answerCallbackQuery();
  await ctx.reply('Paket premium: bulanan dan tahunan. Ganti teks ini dengan katalog bot kamu.');
});
bot.action('bantuan', async (ctx) => {
  await ctx.answerCallbackQuery();
  await ctx.reply('Tulis pertanyaanmu di chat ini. Admin akan membalas pada jam layanan.');
});
bot.action('tutup', async (ctx) => {
  await ctx.answerCallbackQuery();
  await ctx.deleteMessage().catch(() => {});
});

bot.launch();
