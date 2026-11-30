import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  // tailwindcss() compiles the `@theme`/token CSS that `@easybiz/ui`'s theme.css (and this
  // app's own src/theme.css, which re-sources it) pulls in — without it the `bg-accent`,
  // `text-ink`, etc. utility classes used throughout the showcase would be inert class names.
  plugins: [react(), tailwindcss()],
  server: {
    // Proxy `/api` to the tenant backend in dev, preserving the `acme.localhost` Host header
    // (changeOrigin: false) — the backend resolves the tenant from Host, and the refresh
    // cookie + same-origin Origin check both depend on it matching what issued them.
    // `/api/platform` is declared first since object key insertion order is Vite's proxy
    // match order, and the platform host must win over the broader `/api` rule below.
    proxy: {
      '/api/platform': { target: 'http://localhost:8000', changeOrigin: false },
      '/api': { target: 'http://acme.localhost:8000', changeOrigin: false },
    },
    host: true,
  },
})
