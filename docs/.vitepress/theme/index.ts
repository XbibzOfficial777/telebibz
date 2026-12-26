import DefaultTheme from 'vitepress/theme'
import type { Theme } from 'vitepress'
import Layout from './Layout.vue'
import DocCard from './components/DocCard.vue'
import WorkflowCanvas from './components/WorkflowCanvas.vue'
import './shadcn.css'
import './custom.css'

export default {
  extends: DefaultTheme,
  Layout,
  enhanceApp({ app }) {
    app.component('DocCard', DocCard)
    app.component('WorkflowCanvas', WorkflowCanvas)
  },
} satisfies Theme
