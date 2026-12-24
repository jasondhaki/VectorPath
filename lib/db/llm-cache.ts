import "server-only";
import type { Db } from "./client";
import type { Prisma } from "./generated/client";
import { ownerWhere, type OwnerScope } from "./sessions";

// Model cache and call telemetry (U05, architecture §5/§10, I05/I06/I09). Personal rows are bound to their
// owning profile (unique on profileId+key) and read only through a live owner scope; general rows have no
// profile. LlmCall holds counts/timing/status only.

export type CacheMeta = { task: string; model: string; promptVersion: string };

export async function getPersonalLlmCache(db: Db, scope: OwnerScope, now: Date, key: string): Promise<unknown> {
  const row = await db.llmCache.findFirst({
    where: { key, scope: "personal", profileId: scope.profileId, expiresAt: { gt: now }, profile: { is: ownerWhere(scope, now) } },
    select: { payload: true },
  });
  return row?.payload ?? null;
}

/**
 * Writes only while the owner is live. The session row is share-locked first (a concurrent revoke waits), then
 * ownership is checked with the same `ownerWhere` predicate every owner read uses, so the rule cannot drift.
 * Profile deletion cannot race either: the FK insert key-share-locks the profile row.
 */
export async function putPersonalLlmCache(db: Db, scope: OwnerScope, now: Date, key: string, meta: CacheMeta, payload: Prisma.InputJsonValue, expiresAt: Date): Promise<boolean> {
  const where = ownerWhere(scope, now); // also asserts the scope is minted
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "GuestSession" WHERE id = ${scope.sessionId}::uuid FOR SHARE`;
    if (!(await tx.profile.findFirst({ where, select: { id: true } }))) return false;
    await tx.llmCache.upsert({
      where: { profileId_key: { profileId: scope.profileId, key } },
      create: { key, scope: "personal", profileId: scope.profileId, ...meta, payload, expiresAt },
      update: { ...meta, payload, expiresAt, createdAt: now },
    });
    return true;
  });
}

export async function getGeneralLlmCache(db: Db, key: string, now: Date): Promise<unknown> {
  const row = await db.llmCache.findFirst({ where: { key, scope: "general", profileId: null, expiresAt: { gt: now } }, select: { payload: true } });
  return row?.payload ?? null;
}

export async function putGeneralLlmCache(db: Db, key: string, meta: CacheMeta, payload: Prisma.InputJsonValue, expiresAt: Date): Promise<void> {
  const json = JSON.stringify(payload);
  await db.$executeRaw`
    INSERT INTO "LlmCache" ("id", "key", "scope", "profileId", "task", "model", "promptVersion", "payload", "expiresAt")
    VALUES (gen_random_uuid(), ${key}, 'general', NULL, ${meta.task}, ${meta.model}, ${meta.promptVersion}, ${json}::jsonb, ${expiresAt})
    ON CONFLICT ("key") WHERE "profileId" IS NULL DO UPDATE SET
      "task" = EXCLUDED."task", "model" = EXCLUDED."model", "promptVersion" = EXCLUDED."promptVersion",
      "payload" = EXCLUDED."payload", "expiresAt" = EXCLUDED."expiresAt", "createdAt" = CURRENT_TIMESTAMP`;
}

export type LlmCallRow = {
  task: string; provider: string; model: string; promptVersion: string; status: string; latencyMs: number;
  inputTokens: number | null; outputTokens: number | null; fallbackReason: string | null;
};

export async function insertLlmCall(db: Db, row: LlmCallRow): Promise<void> {
  await db.llmCall.create({ data: row });
}
