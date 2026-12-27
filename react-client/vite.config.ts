import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react-swc'

/**
 * Half of Radix's stylesheet repeats its layout classes for every screen size (.sm\\:rt-r-m-4). No page gives a prop per
 * screen size, so those rules only made every page slower to style; `npm run check:architecture` refuses such a prop.
 */
const SCREEN_VARIANT = /\.(xs|sm|md|lg|xl)\\:/
const withoutScreenVariants = {
  postcssPlugin: 'without-screen-variants',
  Rule(rule: { selectors: string[]; remove(): void }) {
    if (rule.selectors.every(selector => SCREEN_VARIANT.test(selector))) rule.remove()
  },
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  css: { postcss: { plugins: [withoutScreenVariants] } },
  server: { proxy: { '/api': {
    target: loadEnv(mode, process.cwd(), 'VITE_').VITE_API_PROXY_TARGET || 'http://localhost:8080',
    changeOrigin: true,
  } } },
}))
