import { build, defineConfig, loadEnv, type Plugin, type Rollup } from 'vite'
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

/**
 * An exported simulation is one file that opens without a connection. Its page is the workspace's own components, packed here
 * into one script and one style sheet, which the export then puts in the file (engine/offlinePage.ts).
 */
const OFFLINE_PAGE = 'virtual:offline-page'
const offlinePage = (): Plugin => ({
  name: 'offline-page',
  resolveId: id => id === OFFLINE_PAGE ? '\0' + OFFLINE_PAGE : undefined,
  async load(id) {
    if (id !== '\0' + OFFLINE_PAGE) return
    const built = await build({
      configFile: false, mode: 'production', logLevel: 'error', publicDir: false,
      // not the React plugin: under the dev server it writes calls that only React's development build answers
      esbuild: { jsx: 'automatic', jsxDev: false },
      define: { 'process.env.NODE_ENV': '"production"' },
      // not `lib`: that mode rewrites the first "use strict" it finds, which here is inside the scene engine's source text
      build: { write: false, cssCodeSplit: false, modulePreload: false, assetsInlineLimit: () => true,
        rollupOptions: { input: 'src/app/offlineEntry.tsx', output: { format: 'iife' } } },
    })
    const { output } = (Array.isArray(built) ? built[0] : built) as Rollup.RollupOutput
    const page = output.find(file => file.type === 'chunk')
    const script = page?.code ?? ''
    // under the dev server a change in any of its sources makes the page again
    for (const source of page?.moduleIds ?? []) if (source.includes('/src/')) this.addWatchFile(source)
    // the formula font in its newest format only: the two older ones would triple the file
    const style = output.filter(file => file.type === 'asset').map(file => String(file.source)).join('')
      .replaceAll(/,\s*url\(data:font\/(?:woff|ttf)[^)]*\)\s*format\([^)]*\)/g, '')
    return `export default ${JSON.stringify({ script, style })}`
  },
})

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), offlinePage()],
  css: { postcss: { plugins: [withoutScreenVariants] } },
  server: { proxy: { '/api': {
    target: loadEnv(mode, process.cwd(), 'VITE_').VITE_API_PROXY_TARGET || 'http://localhost:8080',
    changeOrigin: true,
  } } },
}))
