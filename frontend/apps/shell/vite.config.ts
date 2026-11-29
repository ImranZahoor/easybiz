import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  // tailwindcss() compiles the `@theme`/token CSS that `@easybiz/ui`'s theme.css (and this
  // app's own src/theme.css, which re-sources it) pulls in — without it the `bg-accent`,
  // `text-ink`, etc. utility classes used throughout the showcase would be inert class names.
  plugins: [react(), tailwindcss()],
})
