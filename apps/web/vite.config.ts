import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// `npm run dev` passes .env down, so the proxy follows PORT when it is changed.
const api = { target: `http://localhost:${process.env.PORT ?? 3000}`, changeOrigin: false }

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

/**
 * Two pages come out of this folder.
 *
 * By default, the app of a self-hosted instance: `index.html`, served by Fastify at the
 * root, next to its API. With `--mode site`, the public price index: `site.html`, served
 * by GitHub Pages under /prumo/ with no server behind it. scripts/build-site.mjs runs
 * that one and writes the numbers into it.
 */
export default defineConfig(({ mode }) => ({
  base: mode === 'site' ? '/prumo/' : '/',
  plugins: [react(), tailwindcss()],
  // The `@/` that shadcn writes in every component it generates.
  resolve: { alias: { '@': here('./src') } },
  server: {
    // In development the SPA runs on Vite and the API on Fastify. In production
    // they are the same origin, because Fastify serves the built SPA — which is
    // what lets the session cookie be host-only.
    proxy: { '/api': api, '/saude': api },
  },
  build:
    mode === 'site'
      ? {
          outDir: here('../../dist/site'),
          emptyOutDir: true,
          rolldownOptions: { input: here('./site.html') },
        }
      : { outDir: 'dist', sourcemap: true },
}))
