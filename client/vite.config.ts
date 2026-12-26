import { defineConfig } from 'vite';

const SERVER = process.env.MANGOLE_SERVER ?? 'http://localhost:3001';

export default defineConfig({
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': SERVER,
      '/ws': { target: SERVER.replace('http', 'ws'), ws: true },
    },
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
