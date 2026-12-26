---
title: Pengaturan bot (Bot API 10.5)
description: setMySettings, BotFullInfo, callback_query_mode, dan tautan undangan owner.
---

# Pengaturan bot (Bot API 10.5)

Bot API 10.5 menambahkan `setMySettings`, sehingga pengaturan yang sebelumnya hanya tersedia di @BotFather dapat ditetapkan dari kode saat deploy. Field yang tidak dikirim tidak berubah.

```js
await bot.init()
await bot.setMySettings({
  supports_inline_queries: true,
  inline_query_placeholder: 'Cari produk…',
  callback_query_mode: 'auto',
})
```

TeleBibz memvalidasi payload sebelum request dikirim. Nama field yang salah ketik, tipe yang keliru, dan nilai enum di luar daftar resmi ditolak di klien, bukan diam-diam diabaikan Telegram. Setelah berhasil, field terkait pada `bot.botInfo` diperbarui tanpa panggilan `getMe` tambahan.

::: warning
Pengaturan seperti `can_join_groups`, `can_read_all_group_messages`, dan mode inline mengubah perilaku bot untuk semua pengguna. Tetapkan hanya nilai yang memang dibutuhkan, dan uji pada bot non-produksi terlebih dahulu.
:::

## Field yang tersedia

| Field | Nilai |
| --- | --- |
| `supports_inline_queries` | boolean |
| `inline_query_placeholder` | string; string kosong memakai placeholder bawaan |
| `needs_inline_query_location` | boolean |
| `inline_feedback_share_denominator` | `0`, `1`, `10`, `100`, atau `1000` |
| `can_join_groups` | boolean |
| `can_read_all_group_messages` | boolean |
| `can_connect_to_business` | boolean |
| `can_manage_bots` | boolean |
| `supports_guest_queries` | boolean |
| `supports_join_request_queries` | boolean |
| `has_topics_enabled` | boolean |
| `allows_users_to_create_topics` | boolean |
| `has_topic_sidebar` | boolean |
| `can_communicate_with_bots` | boolean |
| `callback_query_mode` | `default`, `auto`, atau `inline` |

## Callback tanpa `message`

Pada mode `auto` dan `inline`, callback dari tombol pesan bot dapat tiba dengan `inline_message_id` sebagai pengganti `message`. Dalam keadaan itu `ctx.chat` dapat kosong. Gunakan operasi yang memang menerima `inline_message_id`:

```js
bot.action('refresh', async (ctx) => {
  await ctx.answerCallbackQuery()
  await ctx.editMessageText('Data terbaru')
})
```

`ctx.replyEphemeralToCallback()` juga tetap bekerja karena `chat_id` dihilangkan saat chat tidak diketahui. Sebaliknya, reaksi dan penghapusan pesan memerlukan `chat_id` serta `message_id`; TeleBibz melempar error yang jelas bila callback tidak membawa keduanya.

## BotFullInfo dan username tambahan

`getMe()` dan `bot.init()` sekarang mengembalikan `BotFullInfo`. Field barunya mencakup `active_usernames`, `inline_query_placeholder`, `needs_inline_query_location`, dan `has_topic_sidebar`. Perintah seperti `/start@username_tambahan` dikenali bila username tersebut tercantum di `active_usernames`.

## Undangan dari owner

Owner dapat mengundang hingga 10 pengguna sekaligus melalui tautan undangan bot:

```js
await bot.init()
console.log(bot.inviteLink()) // https://t.me/botinvite/<username>
```

Saat pengguna menerima undangan, service message `write_access_allowed` membawa field `inviter`. Tangani dengan filter dan helper Context:

```js
bot.on('message:write_access_allowed', (ctx) => {
  if (ctx.inviter) {
    return ctx.reply(`Kamu diundang oleh ${ctx.inviter.first_name}.`)
  }
})
```

## Kutipan yang dapat diperluas

Di Bot API 10.5, `RichBlockExpandableBlockQuotation` dan input-nya memakai `blocks`, bukan `text`, sehingga kutipan dapat berisi blok lain. Builder TeleBibz menerima teks lama maupun array blok:

```js
rich.expandableQuote('Ringkasan singkat')
rich.expandableQuote([rich.paragraph('Isi'), rich.list(['Satu', 'Dua'])])
```

Lihat juga [Rich Messages](/guide/rich-messages) dan [referensi metode](/reference/methods).
