import { afterEach, expect, it, vi } from "vitest";
import type { AppState } from "../src/api.js";
import { invalidateSession, logout, send, signedOutEvent } from "../web/src/api.js";
import { createStateReader } from "../web/src/state.js";

const appState = (connection: string): AppState => ({
  actual: {
    configured: false,
    encryptionPassword: false,
    method: "session",
    serverUrl: "",
    syncId: "",
  },
  accounts: [],
  connections: [connection],
  jobs: [],
  logs: [],
  revisions: { mappings: "mappings", settings: "settings" },
  schedule: { backfillCron: "", cron: "", enabled: false, lookbackDays: 1, timezone: "UTC" },
  unavailable: { actual: false, connections: [] },
});
const stateResponse = (connection: string) =>
  Response.json(appState(connection), { headers: { etag: connection } });

afterEach(() => vi.unstubAllGlobals());

it("skips overlapping polls and keeps the newest state and ETag after an explicit refresh", async () => {
  let finishBody!: (value: AppState) => void;
  const body = new Promise<AppState>((resolve) => {
    finishBody = resolve;
  });
  const older = stateResponse("older");
  vi.spyOn(older, "json").mockReturnValueOnce(body);
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(older)
    .mockResolvedValueOnce(stateResponse("newer"))
    .mockResolvedValueOnce(new Response(null, { status: 304 }));
  vi.stubGlobal("fetch", fetch);
  const reader = createStateReader();
  const onState = vi.fn();
  const onSignedOut = vi.fn();
  reader.start();

  const poll = reader.refresh(false, onState, onSignedOut);
  await Promise.resolve();
  expect(older.json).toHaveBeenCalledOnce();
  await reader.refresh(false, onState, onSignedOut);
  expect(fetch).toHaveBeenCalledTimes(1);
  await reader.refresh(true, onState, onSignedOut);
  expect(fetch.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);

  finishBody(appState("older"));
  await poll;
  expect(onState.mock.calls).toEqual([[appState("newer")]]);
  await reader.refresh(false, onState, onSignedOut);
  expect(fetch.mock.calls[2]?.[1]?.headers).toEqual({ "if-none-match": "newer" });
});

it.each([200, 401])("ignores a pending %s after stopping the status reader", async (status) => {
  let finishFetch!: (value: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finishFetch = resolve;
  });
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce(stateResponse("current"));
  vi.stubGlobal("fetch", fetch);
  const reader = createStateReader();
  const onState = vi.fn();
  const onSignedOut = vi.fn();
  reader.start();

  const poll = reader.refresh(false, onState, onSignedOut);
  reader.stop();
  await reader.refresh(true, onState, onSignedOut);
  expect(fetch).toHaveBeenCalledTimes(1);
  reader.start();
  await reader.refresh(false, onState, onSignedOut);
  finishFetch(status === 200 ? stateResponse("previous") : new Response(null, { status }));
  await poll;
  expect(onState.mock.calls).toEqual([[appState("current")]]);
  expect(onSignedOut).not.toHaveBeenCalled();
});

it.each([
  [() => send("/settings"), 401],
  [logout, 204],
])("only sends a POST sign-out event for the current session", async (post, status) => {
  const window = new EventTarget();
  const onSignedOut = vi.fn();
  window.addEventListener(signedOutEvent, onSignedOut);
  let finishFetch!: (value: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finishFetch = resolve;
  });
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce(new Response(null, { status }));
  vi.stubGlobal("window", window);
  vi.stubGlobal("fetch", fetch);

  const oldPost = post();
  invalidateSession();
  finishFetch(new Response(null, { status }));
  await oldPost;
  expect(onSignedOut).not.toHaveBeenCalled();
  await post();
  expect(onSignedOut).toHaveBeenCalledOnce();
});
