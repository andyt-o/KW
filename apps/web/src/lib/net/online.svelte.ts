// Reactive online state from browser connectivity events. Read by the offline banner and the plan editor.
class ConnectionStore {
  online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);

  watch(): () => void {
    const up = (): void => {
      this.online = true;
    };
    const down = (): void => {
      this.online = false;
    };
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }
}

export const connection = new ConnectionStore();
