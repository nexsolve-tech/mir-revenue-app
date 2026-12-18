import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { carrierApiPlugin } from './server/carrierApiMiddleware.js';
import { googleSheetsApiPlugin } from './server/googleSheetsMiddleware.js';

export default defineConfig({
  base: './',
  plugins: [
    tailwindcss(),
    react(),
    carrierApiPlugin(),
    googleSheetsApiPlugin()
  ],
  server: {
    port: 3000,
    open: true
  }
});
