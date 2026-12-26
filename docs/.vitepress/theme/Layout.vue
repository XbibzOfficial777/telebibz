<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, watch } from 'vue'
import { useRoute } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import HomeActions from './components/HomeActions.vue'
import LocaleSwitcher from './components/LocaleSwitcher.vue'
import MobileSheet from './components/MobileSheet.vue'

const Layout = DefaultTheme.Layout
const route = useRoute()

// Reveal sekali jalan saat elemen masuk viewport. Hanya transform + opacity,
// observer dilepas setelah elemen tampil, dan tidak jalan sama sekali bila
// pengguna meminta reduced motion. Tanpa JS, konten tetap terlihat karena
// keadaan tersembunyi hanya aktif di bawah class html.reveal-ready.
let observer: IntersectionObserver | null = null

function setupReveal() {
  observer?.disconnect()
  observer = null
  const targets = document.querySelectorAll<HTMLElement>(
    '.VPFeature, .doc-card, .telebibz-note, .wf-shell',
  )
  if (!targets.length) return
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  document.documentElement.classList.add('reveal-ready')
  targets.forEach((el, index) => {
    el.dataset.reveal = ''
    el.style.setProperty('--d', `${(index % 4) * 60}ms`)
    if (reduced) el.classList.add('is-in')
  })
  if (reduced || !('IntersectionObserver' in window)) {
    targets.forEach((el) => el.classList.add('is-in'))
    return
  }
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add('is-in')
        observer?.unobserve(entry.target)
      }
    },
    { threshold: 0.12, rootMargin: '0px 0px -8% 0px' },
  )
  targets.forEach((el) => observer?.observe(el))
}

onMounted(() => nextTick(setupReveal))
watch(() => route.path, () => nextTick(setupReveal))
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <Layout>
    <template #nav-bar-content-after>
      <LocaleSwitcher />
      <MobileSheet />
    </template>
    <template #home-hero-actions-after>
      <HomeActions />
    </template>
  </Layout>
</template>
