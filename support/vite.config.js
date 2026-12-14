import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    chunkSizeWarningLimit: 2500,
    rolldownOptions: { input: ['index.html', 'diapo.html'] },
  },
});
