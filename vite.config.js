import { defineConfig } from 'vite';
export default defineConfig({ base: './', server: { port: 5178, strictPort: true, hmr: false }, build: { chunkSizeWarningLimit: 2000, rollupOptions: { input: ['index.html', 'game.html'] } } });
