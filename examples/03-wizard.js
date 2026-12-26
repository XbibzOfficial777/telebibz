// examples/03-wizard.js — form pendaftaran dengan tombol dan mode edit.
//   BOT_TOKEN=... node examples/03-wizard.js
'use strict';

const { TeleBibz } = require('..');

const bot = new TeleBibz(process.env.BOT_TOKEN);

bot.wizard('daftar', {
  // 'send'   → tiap pertanyaan jadi pesan baru
  // 'edit'   → satu pesan diedit dari awal sampai akhir
  // 'delete' → pesan lama dihapus sebelum pertanyaan berikutnya
  mode: 'edit',
  steps: [
    {
      key: 'nama',
      ask: 'Langkah {step} dari {total}. Siapa nama lengkapmu? Ketik "batal" untuk berhenti.',
    },
    {
      key: 'jenisKelamin',
      ask: 'Langkah {step} dari {total}. Jenis kelamin?',
      buttons: ['Laki-laki', 'Perempuan', 'Tidak ingin menyebutkan'],
      onlyButtons: true,
    },
    {
      key: 'kota',
      ask: 'Langkah {step} dari {total}. Kamu tinggal di kota mana?',
    },
    {
      key: 'umur',
      ask: 'Langkah {step} dari {total}. Berapa umurmu?',
      parse: (text) => Number(text),
      validate: (age) => (
        Number.isInteger(age) && age > 0 && age < 120
          ? null
          : 'Umur harus berupa angka antara 1 dan 119.'
      ),
    },
  ],
  done: async (answers, ctx) => {
    await ctx.reply([
      'Pendaftaran selesai.',
      `Nama: ${answers.nama}`,
      `Jenis kelamin: ${answers.jenisKelamin}`,
      `Kota: ${answers.kota}`,
      `Umur: ${answers.umur}`,
    ].join('\n'));
  },
  onCancel: (ctx) => ctx.reply('Pendaftaran dibatalkan.'),
});

bot.launch();
