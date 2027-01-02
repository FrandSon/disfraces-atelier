import { defineConfig, configDefaults } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {atelierPwaBuild} from './pwaBuild.ts';
export default defineConfig({
  plugins: [react(),tailwindcss(),atelierPwaBuild()],
  server: {host: '127.0.0.1', proxy: {'/api': {target:'http://127.0.0.1:8000'}}},
  test: {environment:'jsdom', globals:false, exclude:[...configDefaults.exclude,'e2e/**']},
});
