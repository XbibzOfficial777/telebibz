<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useData } from 'vitepress'
import { ArrowRight, BookOpen, Check, Code2, Copy } from '@lucide/vue'
import { Button } from './ui/button'

const { localeIndex } = useData()
const copy = computed(() => ({
  root: { start: 'Buka panduan', repository: 'Lihat repository', copy: 'Salin', copied: 'Tersalin' },
  en: { start: 'Read the guide', repository: 'View repository', copy: 'Copy', copied: 'Copied' },
  zh: { start: '阅读指南', repository: '查看仓库', copy: '复制', copied: '已复制' },
}[localeIndex.value] || { start: 'Read the guide', repository: 'View repository', copy: 'Copy', copied: 'Copied' }))
const prefix = computed(() => localeIndex.value === 'root' ? '' : `/${localeIndex.value}`)

const installCommand = 'npm install @xbibzlibrary/telebibz'
const copied = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

async function copyInstall() {
  try {
    await navigator.clipboard.writeText(installCommand)
  } catch {
    // Clipboard API tidak tersedia (konteks tidak aman): seleksi manual tetap bisa.
    return
  }
  copied.value = true
  clearTimeout(timer)
  timer = setTimeout(() => { copied.value = false }, 1600)
}
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div class="telebibz-home-actions">
    <Button as="a" :href="`${prefix}/guide/getting-started`" size="lg" class="home-primary-action">
      <BookOpen :size="17" />
      {{ copy.start }}
      <ArrowRight :size="16" />
    </Button>
    <Button as="a" href="https://github.com/XbibzOfficial777/telebibz" variant="outline" size="lg" class="home-secondary-action" target="_blank" rel="noreferrer">
      <Code2 :size="17" />
      {{ copy.repository }}
    </Button>
  </div>
  <div class="install-bar">
    <code>{{ installCommand }}</code>
    <button type="button" class="install-copy" @click="copyInstall">
      <Check v-if="copied" :size="14" />
      <Copy v-else :size="14" />
      {{ copied ? copy.copied : copy.copy }}
    </button>
  </div>
</template>
