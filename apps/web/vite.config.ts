// Vite configuration for the web app: Svelte plugin, dev proxy to the backend for REST and collaboration, and build target.
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const BACKEND_ORIGIN = process.env.WAYTOGETHER_BACKEND_ORIGIN ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [svelte()],
  server: {
    port: 5173,
    proxy: {
      '/v1': { target: BACKEND_ORIGIN, changeOrigin: false },
      '/collab': { target: BACKEND_ORIGIN.replace('http', 'ws'), ws: true },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
