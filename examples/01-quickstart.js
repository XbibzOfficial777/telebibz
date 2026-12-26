// examples/01-quickstart.js — bot pertama: command dan text handler.
//   BOT_TOKEN=... node examples/01-quickstart.js
'use strict';

const { TeleBibz } = require('..');

const bot = new TeleBibz(process.env.BOT_TOKEN);

bot.cmd('start', (ctx) => ctx.reply(`Halo, ${ctx.from.first_name}. Bot sudah berjalan.`));
bot.hears(/^(halo|hai)$/i, (ctx) => ctx.reply('Halo juga.'));
bot.hears('ping', (ctx) => ctx.reply('pong'));

bot.launch();
