// examples/10-bot-settings.js — Bot API 10.5: baca BotFullInfo dan terapkan
// pengaturan yang aman dari kode. Jalankan hanya pada bot uji terlebih dahulu:
// setMySettings mengubah perilaku bot untuk semua pengguna.
'use strict';

const { TeleBibz } = require('..');

const bot = new TeleBibz(process.env.BOT_TOKEN);

bot.cmd('info', async (ctx) => {
  const info = bot.botInfo;
  await ctx.reply([
    `Bot: @${info.username || '-'}`,
    `Username aktif: ${(info.active_usernames || []).join(', ') || '-'}`,
    `Inline mode: ${info.supports_inline_queries ? 'aktif' : 'nonaktif'}`,
    `Placeholder inline: ${info.inline_query_placeholder || '(bawaan)'}`,
    `Tautan undangan owner: ${bot.inviteLink()}`,
  ].join('\n'));
});

bot.on('message:write_access_allowed', (ctx) => {
  if (!ctx.inviter) return undefined;
  return ctx.reply(`Kamu diundang oleh ${ctx.inviter.first_name}. Selamat datang.`);
});

bot.action('refresh', async (ctx) => {
  // Dengan callback_query_mode 'auto', callback ini bisa tiba tanpa message.
  await ctx.answerCallbackQuery();
  await ctx.editMessageText(`Diperbarui pada ${new Date().toLocaleString('id-ID')}.`);
});

async function main() {
  await bot.init();

  // Contoh ini sengaja hanya mengubah placeholder dan mode callback.
  // Tambahkan field lain hanya setelah memahami dampaknya untuk pengguna.
  await bot.setMySettings({
    inline_query_placeholder: 'Cari sesuatu…',
    callback_query_mode: 'auto',
  });

  await bot.launch();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
