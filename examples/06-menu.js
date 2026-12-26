// examples/06-menu.js — menu inline dengan submenu dan label keadaan.
'use strict';

const { TeleBibz, MenuContainer } = require('..');

const bot = new TeleBibz(process.env.BOT_TOKEN);
const menus = new MenuContainer();
const utama = menus.create('utama');
const setelan = menus.create('setelan');
const state = { notifikasi: true };

utama
  .submenu('Setelan', 'setelan')
  .row()
  .url('Dokumentasi', 'https://github.com/XbibzOfficial777/telebibz');

setelan
  .text(
    () => `Notifikasi: ${state.notifikasi ? 'Aktif' : 'Nonaktif'}`,
    async (ctx) => {
      state.notifikasi = !state.notifikasi;
      await ctx.editMessageReplyMarkup({ reply_markup: await setelan.render(ctx) });
      await ctx.answerCallbackQuery(`Notifikasi ${state.notifikasi ? 'diaktifkan' : 'dimatikan'}`);
    },
  )
  .row()
  .back('Kembali', 'utama');

bot.use(menus);
bot.cmd('menu', async (ctx) => {
  await ctx.reply('Menu utama — pilih layanan:', { reply_markup: await utama.render(ctx) });
});

bot.launch();
