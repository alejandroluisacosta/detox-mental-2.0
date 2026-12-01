import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  server: {
    port: 3001,
  },
  plugins: [react()],
  // PROTOTYPE — throwaway branch only: prototype routes in dev and Vercel preview builds, never production.
  define: {
    __SHOW_PROTOTYPES__: JSON.stringify(process.env.VERCEL_ENV !== 'production'),
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.js',
  },
})