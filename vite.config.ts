import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  base: './', // относительные пути: сайт работает на GitHub Pages по адресу вида user.github.io/repo/
  plugins: [react()],
})
