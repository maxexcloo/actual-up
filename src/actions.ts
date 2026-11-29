import type { FastifyInstance } from "fastify";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { Logger } from "pino";

import type { ActionResponse } from "./api.js";
import type { AppConfig } from "./config.js";
import type { Runtime } from "./runtime.js";
import { syncForm } from "./schemas.js";

/** Queue syncs and connection checks from the dashboard. */
export function registerActions(
  server: FastifyInstance<Server, IncomingMessage, ServerResponse, Logger>,
  config: AppConfig,
  { clients, engine, runner }: Runtime,
) {
  const queued = (accepted: boolean): ActionResponse =>
    accepted
      ? { message: "Queued. Follow progress in Sync Status." }
      : { message: "An action is already queued, or the queue is full. Please wait." };

  server.post("/actions/sync", async (request, reply) => {
    const parsed = syncForm.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]!.message });
    const { upAccountId, since, mode } = parsed.data;
    const selected = config.mappings.find((mapping) => mapping.upAccountId === upAccountId);
    if (upAccountId && !selected) return reply.code(400).send({ error: "Unknown account" });
    const accepted = runner.enqueue(
      `manual:${JSON.stringify(parsed.data)}`,
      mode === "dry-run" ? "dry-run" : since ? "backfill" : "manual",
      async (progress) => ({
        kind: "sync",
        report: await engine.reconcile({
          dryRun: mode === "dry-run",
          progress,
          since: since || undefined,
          upAccountId: upAccountId || undefined,
        }),
      }),
      { account: selected?.alias, mode, since, upAccountId },
    );
    return reply.code(accepted ? 202 : 409).send(queued(accepted));
  });

  server.post("/actions/validate", async (_request, reply) => {
    const accepted = runner.enqueue("manual", "validate", async () => {
      for (const client of clients.values()) await client.ping();
      return { kind: "complete", ...(await engine.validate()) };
    });
    return reply.code(accepted ? 202 : 409).send(queued(accepted));
  });
}
