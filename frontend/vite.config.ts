import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Game data lives outside the app (shared with ml/). Import as '@data/p3r/compendium.json'.
  resolve: { alias: { '@data': fileURLToPath(new URL('../data/games', import.meta.url)) } },
  // Only the game data: the project folder may hold donated save files.
  server: { fs: { allow: ['.', '../data/games'] } },
})
