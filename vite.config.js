
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: {
    watch: {
      ignored: ['**/supabase/**', '**/release*/**', '**/node_modules/**', '**/.git/**'],
    },
  },
  plugins: [react()],
})
