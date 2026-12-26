import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  server: {
    port: 3000,
    host: 'localhost',
    // A API (server/) roda em 3333; o site chama /api no mesmo endereço, então o cookie de
    // sessão é "do próprio site" e não precisa de CORS.
    proxy: { '/api': { target: 'http://127.0.0.1:3333', ws: true } },
  },
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
});
