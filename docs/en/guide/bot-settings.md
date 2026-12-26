---
title: Bot settings (Bot API 10.5)
description: setMySettings, BotFullInfo, callback_query_mode, and owner invite links.
---

# Bot settings (Bot API 10.5)

Bot API 10.5 adds `setMySettings`, so settings that previously lived only in @BotFather can be declared in code at deploy time. Fields you omit remain unchanged.

```js
await bot.init()
await bot.setMySettings({
  supports_inline_queries: true,
  inline_query_placeholder: 'Search products…',
  callback_query_mode: 'auto',
})
```

TeleBibz validates the payload before sending it. Misspelled fields, wrong types, and enum values outside the official lists fail on the client instead of being silently ignored by Telegram. After a successful call, matching fields on `bot.botInfo` are updated without an extra `getMe` request.

::: warning
Settings such as `can_join_groups`, `can_read_all_group_messages`, and inline mode change behavior for every user. Set only what the bot needs, and test on a non-production bot first.
:::

## Available fields

| Field | Value |
| --- | --- |
| `supports_inline_queries` | boolean |
| `inline_query_placeholder` | string; an empty string restores the default placeholder |
| `needs_inline_query_location` | boolean |
| `inline_feedback_share_denominator` | `0`, `1`, `10`, `100`, or `1000` |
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
| `callback_query_mode` | `default`, `auto`, or `inline` |

## Callbacks without `message`

In `auto` and `inline` modes, a callback from a bot message button may arrive with `inline_message_id` instead of `message`. `ctx.chat` can therefore be undefined. Use operations that accept `inline_message_id`:

```js
bot.action('refresh', async (ctx) => {
  await ctx.answerCallbackQuery()
  await ctx.editMessageText('Latest data')
})
```

`ctx.replyEphemeralToCallback()` also keeps working because `chat_id` is omitted when the chat is unknown. Reactions and message deletion still require `chat_id` plus `message_id`; TeleBibz throws a clear error when the callback carries neither.

## BotFullInfo and additional usernames

`getMe()` and `bot.init()` now return `BotFullInfo`. New fields include `active_usernames`, `inline_query_placeholder`, `needs_inline_query_location`, and `has_topic_sidebar`. Commands such as `/start@additional_username` are recognized when that username appears in `active_usernames`.

## Owner invitations

The owner can invite up to 10 users at once through the bot invite link:

```js
await bot.init()
console.log(bot.inviteLink()) // https://t.me/botinvite/<username>
```

When a user accepts, the `write_access_allowed` service message carries an `inviter` field. Handle it with the filter and Context helpers:

```js
bot.on('message:write_access_allowed', (ctx) => {
  if (ctx.inviter) {
    return ctx.reply(`You were invited by ${ctx.inviter.first_name}.`)
  }
})
```

## Expandable quotations

In Bot API 10.5, `RichBlockExpandableBlockQuotation` and its input form use `blocks` instead of `text`, so a quotation can contain arbitrary blocks. The TeleBibz builder accepts legacy text or a block array:

```js
rich.expandableQuote('Short summary')
rich.expandableQuote([rich.paragraph('Body'), rich.list(['One', 'Two'])])
```

See also [Rich Messages](/en/guide/rich-messages) and the [method reference](/en/reference/methods).
