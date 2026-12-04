// Reactive hash-router state. Reads location.hash, exposes the matched route, and navigates by changing the hash.
import { findRoute, parseHash, type RouteMatch } from './match';
import { NOT_FOUND_ROUTE, ROUTES } from './routes';

class HashRouter {
  path = $state('/');
  query = $state(new URLSearchParams());

  match = $derived.by((): RouteMatch => {
    return findRoute(ROUTES, this.path) ?? { route: NOT_FOUND_ROUTE, params: {} };
  });

  constructor() {
    this.sync();
    window.addEventListener('hashchange', () => this.sync());
  }

  sync(): void {
    const parsed = parseHash(window.location.hash);
    this.path = parsed.path;
    this.query = parsed.query;
  }

  navigate(hash: string): void {
    if (window.location.hash === hash) {
      return;
    }
    window.location.hash = hash;
  }
}

export const router = new HashRouter();
