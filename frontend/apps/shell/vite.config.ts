import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  // tailwindcss() compiles the `@theme`/token CSS that `@easybiz/ui`'s theme.css (and this
  // app's own src/theme.css, which re-sources it) pulls in — without it the `bg-accent`,
  // `text-ink`, etc. utility classes used throughout the showcase would be inert class names.
  plugins: [react(), tailwindcss()],
  server: {
    // Proxy API calls to the backend in dev, preserving the `acme.localhost` Host header
    // (changeOrigin: false) — the backend resolves the tenant from Host, and the refresh
    // cookie + same-origin Origin check both depend on it matching what issued them.
    // The keys are RegExps (leading `^`) that REQUIRE the trailing slash so only real API
    // paths match — a bare-prefix `/api` would also swallow SPA routes like `/apikeys` on a
    // hard refresh and proxy them to Django (404). `^/api/platform` is first so the platform
    // host wins over the broader `^/api/` rule (object key order is Vite's proxy match order).
    proxy: {
      '^/api/platform/': { target: 'http://localhost:8000', changeOrigin: false },
      '^/api/': { target: 'http://acme.localhost:8000', changeOrigin: false },
    },
    host: true,
  },
})
