import type { AppState } from "../../src/api.js";

export function createStateReader() {
  let enabled = false;
  let active: AbortController | undefined;
  let etag: string | undefined;

  return {
    start() {
      enabled = true;
    },
    stop() {
      enabled = false;
      active?.abort();
      active = undefined;
      etag = undefined;
    },
    async refresh(replace: boolean, onState: (state: AppState) => void, onSignedOut: () => void) {
      if (!enabled || (active && !replace)) return;
      active?.abort();
      const request = new AbortController();
      active = request;
      try {
        const response = await fetch("/state", {
          headers: etag ? { "if-none-match": etag } : {},
          signal: request.signal,
        });
        if (request.signal.aborted) return;
        if (response.status === 401) return onSignedOut();
        if (response.status === 304 || !response.ok) return;
        const next: AppState = await response.json();
        if (request.signal.aborted) return;
        etag = response.headers.get("etag") ?? undefined;
        onState(next);
      } catch {
        // A later poll can retry a failed or incomplete response.
      } finally {
        if (active === request) active = undefined;
      }
    },
  };
}
