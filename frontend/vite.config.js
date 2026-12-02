import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Must match ALLOWED_ORIGINS in backend/.env (http://localhost:5173).
    port: 5173,
    strictPort: true,
    // /api/* → backend, so the browser sees one origin in dev.
    proxy: {
      '/api': 'http://localhost:5000',
    },
  },
})
