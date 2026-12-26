---
title: 机器人设置（Bot API 10.5）
description: setMySettings、BotFullInfo、callback_query_mode 与所有者邀请链接。
---

# 机器人设置（Bot API 10.5）

Bot API 10.5 新增了 `setMySettings`，原本只能在 @BotFather 中修改的设置，现在可以在部署时通过代码声明。未发送的字段保持不变。

```js
await bot.init()
await bot.setMySettings({
  supports_inline_queries: true,
  inline_query_placeholder: '搜索商品…',
  callback_query_mode: 'auto',
})
```

TeleBibz 会在发送前验证 payload。字段拼写错误、类型错误，以及不在官方枚举范围内的值，都会在客户端直接报错，而不是被 Telegram 静默忽略。调用成功后，`bot.botInfo` 中对应字段会同步更新，无需额外调用 `getMe`。

::: warning
`can_join_groups`、`can_read_all_group_messages` 和 inline 模式等设置会影响所有用户。只设置机器人真正需要的项目，并先在非生产机器人上测试。
:::

## 可用字段

| 字段 | 值 |
| --- | --- |
| `supports_inline_queries` | boolean |
| `inline_query_placeholder` | string；空字符串恢复默认占位文本 |
| `needs_inline_query_location` | boolean |
| `inline_feedback_share_denominator` | `0`、`1`、`10`、`100` 或 `1000` |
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
| `callback_query_mode` | `default`、`auto` 或 `inline` |

## 没有 `message` 的 callback

在 `auto` 和 `inline` 模式下，机器人消息按钮的 callback 可能只带 `inline_message_id`，而不带 `message`，因此 `ctx.chat` 可能为空。请使用接受 `inline_message_id` 的操作：

```js
bot.action('refresh', async (ctx) => {
  await ctx.answerCallbackQuery()
  await ctx.editMessageText('最新数据')
})
```

`ctx.replyEphemeralToCallback()` 同样可用，因为聊天未知时会自动省略 `chat_id`。反应和删除消息仍需要 `chat_id` 与 `message_id`；callback 不携带这两项时，TeleBibz 会抛出明确错误。

## BotFullInfo 与额外用户名

`getMe()` 和 `bot.init()` 现在返回 `BotFullInfo`。新字段包括 `active_usernames`、`inline_query_placeholder`、`needs_inline_query_location` 和 `has_topic_sidebar`。当额外用户名出现在 `active_usernames` 中时，`/start@additional_username` 等命令也会被识别。

## 所有者邀请

所有者可以通过邀请链接一次邀请最多 10 名用户：

```js
await bot.init()
console.log(bot.inviteLink()) // https://t.me/botinvite/<username>
```

用户接受邀请后，`write_access_allowed` 服务消息会携带 `inviter` 字段，可通过过滤器和 Context 辅助属性处理：

```js
bot.on('message:write_access_allowed', (ctx) => {
  if (ctx.inviter) {
    return ctx.reply(`你由 ${ctx.inviter.first_name} 邀请。`)
  }
})
```

## 可展开引用

Bot API 10.5 中，`RichBlockExpandableBlockQuotation` 及其输入形式使用 `blocks` 而不是 `text`，因此引用可以包含任意区块。TeleBibz builder 同时接受旧式文本和区块数组：

```js
rich.expandableQuote('简短摘要')
rich.expandableQuote([rich.paragraph('正文'), rich.list(['一', '二'])])
```

另见 [Rich Messages](/zh/guide/rich-messages) 与[方法参考](/zh/reference/methods)。
