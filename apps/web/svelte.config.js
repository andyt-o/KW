// Svelte compiler options used by Vite; enables TypeScript preprocessing in .svelte files.
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

export default {
  preprocess: vitePreprocess(),
};
