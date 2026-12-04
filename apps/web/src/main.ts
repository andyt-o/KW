// Web app entry point: loads styles, applies the local preferences before first paint, and mounts App.svelte.
import './styles/fonts';
import './styles/base.css';
import './styles/themes/notebook.css';
import './styles/themes/professional.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { preferences } from './lib/preferences/preferences.svelte';

preferences.loadLocal();

const target = document.getElementById('app');
if (!target) {
  throw new Error('Missing #app mount element in index.html');
}

mount(App, { target });
