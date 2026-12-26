---
layout: home
hero:
  name: TeleBibz
  text: 面向 Node.js 的 Telegram Bot API 库
  tagline: 处理器、中间件、Wizard、菜单、会话，以及全部 194 个带类型的 Bot API 10.5 方法，集于一个软件包。
  image:
    src: /telebibz-hero.svg
    alt: ''
features:
  - icon:
      src: /feature-start.svg
      alt: ''
      width: 32
      height: 32
      wrap: true
    title: 194 个带类型的 Bot API 方法
    details: 完整的 Bot API 10.5 接口，包括 setMySettings，并附带 TypeScript 类型声明。
    link: /zh/reference/methods
    linkText: 查看方法列表
  - icon:
      src: /feature-modules.svg
      alt: ''
      width: 32
      height: 32
      wrap: true
    title: 内置 Wizard、菜单与会话
    details: 带验证的分步表单、多级 inline 菜单和按用户隔离的会话。
    link: /zh/guide/wizard
    linkText: 打开 Wizard 指南
  - icon:
      src: /feature-reliable.svg
      alt: ''
      width: 32
      height: 32
      wrap: true
    title: 429 重试与抗 409 冲突轮询
    details: 速率限制、Webhook 去重、优雅停机，以及可离线测试的 transport。
    link: /zh/guide/reliability
    linkText: 阅读可靠性指南
---

## 学习路径

<div class="telebibz-grid">
  <DocCard icon="book" href="/zh/guide/getting-started" title="01 · 安装" description="安装 TeleBibz 并运行第一个机器人。" />
  <DocCard icon="code" href="/zh/guide/architecture" title="02 · 更新处理流程" description="了解更新如何经过 Context、中间件和 API。" />
  <DocCard icon="keyboard" href="/zh/guide/context-keyboards" title="03 · Context 与键盘" description="处理消息并创建交互按钮。" />
  <DocCard icon="bot" href="/zh/guide/wizard" title="04 · Wizard" description="通过验证与选项创建分步表单。" />
</div>

需要 **Node.js 20 或更高版本**。关于最新接口参数、权限与限制，请参阅 [Telegram Bot API 官方文档](https://core.telegram.org/bots/api)。

<div class="telebibz-note">
  <strong>机器人令牌</strong>
  <p>请将令牌保存在环境变量或密钥管理器中，不要写入源代码、浏览器端或代码仓库。</p>
</div>
