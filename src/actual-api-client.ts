import { mkdir } from "node:fs/promises";

import * as api from "@actual-app/api";

import { assertActualCompatibility } from "./actual-version.js";
import type { AppConfig } from "./config.js";
import { ConfigError } from "./errors.js";
import type {
  ActualAccount,
  ActualCategory,
  ActualClient,
  ActualImportedIdFilter,
  ActualImportResult,
  ActualImportTransaction,
  ActualPayee,
  ActualTransaction,
} from "./types.js";

export class ActualApiClient implements ActualClient {
  private opened = false;

  constructor(private readonly app: AppConfig) {}

  private get config() {
    return this.app.actual;
  }

  async open(): Promise<void> {
    if (this.opened) return;
    await mkdir(this.config.cacheDirectory, { recursive: true });
    const base = {
      dataDir: this.config.cacheDirectory,
      serverURL: this.config.serverUrl,
      verbose: false,
    };
    const credentials = this.app.secrets.actual;
    const { syncId } = this.config;
    if (!credentials || !syncId) throw new ConfigError("Configure Actual in the app first");
    try {
      await api.init({
        ...base,
        ...(credentials.method === "password"
          ? { password: credentials.credential }
          : { sessionToken: credentials.credential }),
      });
      await this.serverVersion();
      await api.downloadBudget(syncId, {
        password: credentials.encryptionPassword,
      });
      this.opened = true;
    } catch (error) {
      await api.shutdown().catch(() => {});
      throw error;
    }
  }

  async close(): Promise<void> {
    if (!this.opened) return;
    await api.shutdown();
    this.opened = false;
  }

  async getServerVersion(): Promise<string> {
    await this.open();
    return this.serverVersion();
  }

  /** Every version read rejects a server the pinned API cannot talk to. */
  private async serverVersion(): Promise<string> {
    const result = await api.getServerVersion();
    if ("error" in result) throw new Error("Actual server check failed");
    assertActualCompatibility(result.version);
    return result.version;
  }

  async getAccounts(): Promise<ActualAccount[]> {
    await this.open();
    return api.getAccounts();
  }

  async getCategories(): Promise<ActualCategory[]> {
    await this.open();
    return api.getCategories();
  }

  async getPayees(): Promise<ActualPayee[]> {
    await this.open();
    return api.getPayees();
  }

  async getTransactions(
    accountId: string,
    importedId: ActualImportedIdFilter,
  ): Promise<ActualTransaction[]> {
    await this.open();
    const { data } = (await api.aqlQuery(
      api
        .q("transactions")
        .filter({ account: accountId, imported_id: importedId })
        .select("*")
        .options({ splits: "grouped" }),
    )) as { data: ActualTransaction[] };
    return data;
  }

  async importTransactions(
    accountId: string,
    transactions: ActualImportTransaction[],
  ): Promise<ActualImportResult> {
    await this.open();
    // Each transaction sets its own cleared state, so Actual's default does not apply.
    return api.importTransactions(accountId, transactions, { reimportDeleted: false });
  }

  async updateTransaction(id: string, fields: Partial<ActualTransaction>): Promise<void> {
    await this.open();
    await api.updateTransaction(id, fields);
  }

  async deleteTransaction(id: string): Promise<void> {
    await this.open();
    await api.deleteTransaction(id);
  }

  async sync(): Promise<void> {
    await this.open();
    await api.sync();
  }
}
