import type { SyncReport } from "../../src/api.js";

export function syncReport(overrides: Partial<SyncReport> = {}): SyncReport {
  return {
    accounts: [],
    conflicts: 0,
    deleted: 0,
    failed: 0,
    imported: 0,
    inspected: 0,
    skipped: 0,
    preview: false,
    unchanged: 0,
    updated: 0,
    ...overrides,
  };
}
