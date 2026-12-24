import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import type { Prisma } from "@/lib/db/generated/client";
import { getGeneralLlmCache, getPersonalLlmCache, insertLlmCall, putGeneralLlmCache, putPersonalLlmCache } from "@/lib/db/llm-cache";
import type { OwnerCapability } from "@/lib/session/access";

// Model cache helpers and metadata logging (U05, architecture §5/§10, I05/I06/I09).
// Personal entries require an OwnerCapability: the key embeds the owner profile, the row is unique per
// profile, and reads re-check the live owner scope — so personal entries can never be served across
// profiles, to demos or from the general cache. Inputs are hashed here; raw text never becomes a key.

const ident = z.string().regex(/^[A-Za-z0-9._:@/-]{1,128}$/);

export type ModelCacheParts = { task: string; model: string; promptVersion: string; input: string };

const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

/** Deterministic key over task, model, prompt version, input digest and — for personal entries — the owner profile. */
export function modelCacheKey(parts: ModelCacheParts, profileId: string | null): string {
  const { task, model, promptVersion } = parts;
  for (const v of [task, model, promptVersion]) ident.parse(v);
  const scope = profileId === null ? "general" : `personal:${profileId}`;
  return sha256(JSON.stringify([scope, task, model, promptVersion, sha256(parts.input)]));
}

const meta = ({ task, model, promptVersion }: ModelCacheParts) => ({ task, model, promptVersion });

export async function getPersonalModelCache(db: Db, cap: OwnerCapability, parts: ModelCacheParts, now: Date): Promise<unknown> {
  return getPersonalLlmCache(db, cap, now, modelCacheKey(parts, cap.profileId));
}

/** False when the owner is no longer live (revoked/expired/deleted); nothing is written then. */
export async function putPersonalModelCache(db: Db, cap: OwnerCapability, parts: ModelCacheParts, payload: Prisma.InputJsonValue, ttlMs: number, now: Date): Promise<boolean> {
  return putPersonalLlmCache(db, cap, now, modelCacheKey(parts, cap.profileId), meta(parts), payload, new Date(now.getTime() + ttlMs));
}

/**
 * Tasks allowed in the shared general cache: public, non-personal, offline reference work only (architecture
 * §12.1 — seed-time reference embeddings and public-role outlook drafts). Personal tasks (CV/JD extraction,
 * explanations, advisor) are refused even if their input looks public; they use the personal cache.
 */
export const GENERAL_CACHE_TASKS = ["reference-embedding", "public-outlook-draft"] as const;

function assertGeneralTask(task: string): void {
  if (!(GENERAL_CACHE_TASKS as readonly string[]).includes(task)) throw new Error(`task "${task}" is not a public general-cache task`);
}

/** General cache: public, non-personal reference tasks only (architecture §12.1). */
export async function getGeneralModelCache(db: Db, parts: ModelCacheParts, now: Date): Promise<unknown> {
  assertGeneralTask(parts.task);
  return getGeneralLlmCache(db, modelCacheKey(parts, null), now);
}

export async function putGeneralModelCache(db: Db, parts: ModelCacheParts, payload: Prisma.InputJsonValue, ttlMs: number, now: Date): Promise<void> {
  assertGeneralTask(parts.task);
  await putGeneralLlmCache(db, modelCacheKey(parts, null), meta(parts), payload, new Date(now.getTime() + ttlMs));
}

/**
 * Call telemetry: identifiers, status, timing and token counts only. Strict schema — any extra field
 * (prompt, completion, profile id, error text) is rejected rather than stored; fallbackReason is a short code.
 */
export const modelCallSchema = z.strictObject({
  task: ident,
  provider: ident,
  model: ident,
  promptVersion: ident,
  status: z.enum(["ok", "error", "timeout", "invalid-output", "rate-limited", "budget-exhausted", "fallback"]),
  latencyMs: z.number().int().nonnegative(),
  inputTokens: z.number().int().nonnegative().nullable().default(null),
  outputTokens: z.number().int().nonnegative().nullable().default(null),
  fallbackReason: z.string().regex(/^[a-z0-9-]{1,64}$/).nullable().default(null),
});

export async function recordModelCall(db: Db, call: z.input<typeof modelCallSchema>): Promise<void> {
  await insertLlmCall(db, modelCallSchema.parse(call));
}
