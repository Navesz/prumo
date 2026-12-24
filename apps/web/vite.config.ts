import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// `npm run dev` passes .env down, so the proxy follows PORT when it is changed.
const api = { target: `http://localhost:${process.env.PORT ?? 3000}`, changeOrigin: false }

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // O `@/` que o shadcn escreve em todo componente gerado. Sem isso, cada
  // `npx shadcn add` produz um import que nao resolve.
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    // In development the SPA runs on Vite and the API on Fastify. In production
    // they are the same origin, because Fastify serves the built SPA — which is
    // what lets the session cookie be host-only.
    proxy: { '/api': api, '/saude': api },
  },
  build: { outDir: 'dist', sourcemap: true },
})
