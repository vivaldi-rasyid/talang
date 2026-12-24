import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  server: { port: 3200, strictPort: true, proxy: { '/api': 'http://localhost:3201' } },
  build: { outDir: '../dist/web', emptyOutDir: true },
});
