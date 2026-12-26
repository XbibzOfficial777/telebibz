// examples/05-kirim-file.js — kirim foto dari URL dan dokumen dari Buffer.
'use strict';

const { TeleBibz, InputFile } = require('..');

const bot = new TeleBibz(process.env.BOT_TOKEN);

bot.cmd('kucing', async (ctx) => {
  const response = await fetch('https://cataas.com/cat');
  if (!response.ok) return ctx.reply('Foto tidak bisa diambil saat ini. Coba lagi nanti.');
  const buffer = Buffer.from(await response.arrayBuffer());
  return ctx.replyWithPhoto(new InputFile(buffer, 'kucing.jpg'), { caption: 'Foto kucing untukmu.' });
});

bot.cmd('laporan', (ctx) => {
  const data = Buffer.from(`Laporan ${new Date().toISOString()}\nSemua layanan berjalan.`);
  return ctx.replyWithDocument(new InputFile(data, 'laporan.txt'));
});

bot.launch();
