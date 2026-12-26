---
layout: home
hero:
  name: TeleBibz
  text: Telegram Bot API for Node.js
  tagline: Handlers, middleware, wizards, menus, sessions, and all 194 typed Bot API 10.5 methods in one package.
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
    title: 194 typed Bot API methods
    details: The complete Bot API 10.5 surface, including setMySettings, with TypeScript declarations.
    link: /en/reference/methods
    linkText: Browse the method list
  - icon:
      src: /feature-modules.svg
      alt: ''
      width: 32
      height: 32
      wrap: true
    title: Built-in wizards, menus, and sessions
    details: Multi-step forms with validation, nested inline menus, and per-user sessions.
    link: /en/guide/wizard
    linkText: Open the wizard guide
  - icon:
      src: /feature-reliable.svg
      alt: ''
      width: 32
      height: 32
      wrap: true
    title: 429 retries and 409-safe polling
    details: Rate limits, webhook deduplication, graceful shutdown, and transports you can test offline.
    link: /en/guide/reliability
    linkText: Read the reliability guide
---

## Learning path

<div class="telebibz-grid">
  <DocCard icon="book" href="/en/guide/getting-started" title="01 · Install" description="Install TeleBibz and run your first bot." />
  <DocCard icon="code" href="/en/guide/architecture" title="02 · Update lifecycle" description="Follow updates through context, middleware, and the API." />
  <DocCard icon="keyboard" href="/en/guide/context-keyboards" title="03 · Context and keyboards" description="Handle messages and build interactive buttons." />
  <DocCard icon="bot" href="/en/guide/wizard" title="04 · Wizards" description="Build multi-step forms with validation and choices." />
</div>

Requires **Node.js 20 or later**. For current endpoint parameters, permissions, and limits, consult the [official Telegram Bot API documentation](https://core.telegram.org/bots/api).

<div class="telebibz-note">
  <strong>Bot token</strong>
  <p>Keep the token in an environment variable or secret manager. Never put it in source code, a browser, or a repository.</p>
</div>
