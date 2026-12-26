---
layout: home
hero:
  name: TeleBibz
  text: Telegram Bot API untuk Node.js
  tagline: Handler, middleware, wizard, menu, session, dan 194 metode Bot API 10.5 bertipe dalam satu package.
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
    title: 194 metode Bot API bertipe
    details: Seluruh metode Bot API 10.5, termasuk setMySettings, dengan deklarasi TypeScript.
    link: /reference/methods
    linkText: Lihat daftar metode
  - icon:
      src: /feature-modules.svg
      alt: ''
      width: 32
      height: 32
      wrap: true
    title: Wizard, menu, dan session bawaan
    details: Form bertahap dengan validasi, menu inline bertingkat, dan session per pengguna.
    link: /guide/wizard
    linkText: Buka panduan wizard
  - icon:
      src: /feature-reliable.svg
      alt: ''
      width: 32
      height: 32
      wrap: true
    title: Retry 429 dan polling tahan konflik 409
    details: Rate limit, webhook dedupe, graceful shutdown, dan transport yang bisa diuji tanpa jaringan.
    link: /guide/reliability
    linkText: Baca panduan reliabilitas
---

## Jalur belajar

<div class="telebibz-grid">
  <DocCard icon="book" href="/guide/getting-started" title="01 · Instalasi" description="Pasang TeleBibz dan jalankan bot pertama." />
  <DocCard icon="code" href="/guide/architecture" title="02 · Siklus update" description="Ikuti alur update, context, middleware, dan API." />
  <DocCard icon="keyboard" href="/guide/context-keyboards" title="03 · Context & keyboard" description="Tangani message dan buat tombol interaktif." />
  <DocCard icon="bot" href="/guide/wizard" title="04 · Wizard" description="Buat form bertahap dengan validasi dan pilihan." />
</div>

Membutuhkan **Node.js 20 atau lebih baru**. Untuk parameter endpoint, izin, dan batasan terbaru, gunakan [dokumentasi resmi Telegram Bot API](https://core.telegram.org/bots/api).

<div class="telebibz-note">
  <strong>Token bot</strong>
  <p>Simpan token di environment variable atau secret manager. Jangan masukkan token ke source code, browser, atau repository.</p>
</div>
