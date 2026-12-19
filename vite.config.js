import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { carrierApiPlugin } from './server/carrierApiMiddleware.js';
import { googleSheetsApiPlugin } from './server/googleSheetsMiddleware.js';
import { supabaseDbApiPlugin } from './server/supabaseDbMiddleware.js';

export default defineConfig({
  base: './',
  plugins: [
    tailwindcss(),
    react(),
    carrierApiPlugin(),
    googleSheetsApiPlugin(),
    supabaseDbApiPlugin()
  ],
  server: {
    port: 3000,
    open: true
  }
});
