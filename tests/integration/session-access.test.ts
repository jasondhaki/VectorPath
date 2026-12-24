import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { findOwnedProfile, OwnerScope, SessionScope, updateOwnedProfile } from "@/lib/db/sessions";
import {
  authorizeOwner, authorizeRead, createGuestProfile, findOwnedJobTargetFor, resolveSession, revokeGuestSession,
  startGuestSession,
} from "@/lib/session/access";
import { checkRateLimit } from "@/lib/session/rate-limit";
import { hashToken, PROFILE_INACTIVITY_MS, SESSION_TTL_MS } from "@/lib/session/token";
import { SETUP_TIMEOUT_MS, setupTestDb } from "../setup/integration-db";

// U04 acceptance: owner read/write; other guest, wrong child id, expired/revoked session fail; demo read
// succeeds and demo writes fail; rate limits are atomic and store only keyed hashes (I06, architecture §6.1–6.2).
let db: Db;
beforeAll(async () => {
  db = await setupTestDb();
}, SETUP_TIMEOUT_MS);
afterAll(async () => {
  await db?.$disconnect();
});

const T0 = new Date("2026-10-21T12:00:00.000Z");
const at = (ms: number) => new Date(T0.getTime() + ms);

async function guest(now = T0) {
  const { token, session } = await startGuestSession(db, now);
  const cap = await createGuestProfile(db, session, now, { country: "BD", preferences: {} });
  if (!cap) throw new Error("profile not created");
  return { token, cap };
}

async function demo() {
  return db.profile.create({ data: { demoKey: `demo-${crypto.randomUUID()}`, country: "GB", preferences: {} } });
}

describe("guest sessions", () => {
  it("stores only the token hash with a 30-day expiry", async () => {
    const { token } = await startGuestSession(db, T0);
    const rows = await db.guestSession.findMany({ where: { tokenHash: hashToken(token) ?? "" } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.expiresAt.getTime()).toBe(T0.getTime() + SESSION_TTL_MS);
    const all = await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM "GuestSession" WHERE "tokenHash" = ${token}`;
    expect(Number(all[0]?.n)).toBe(0);
  });

  it("resolves until expiry; unknown, malformed and expired tokens fail", async () => {
    const { token } = await startGuestSession(db, T0);
    expect(await resolveSession(db, token, at(SESSION_TTL_MS - 1))).not.toBeNull();
    expect(await resolveSession(db, token, at(SESSION_TTL_MS))).toBeNull();
    expect(await resolveSession(db, undefined, T0)).toBeNull();
    expect(await resolveSession(db, "not-a-token", T0)).toBeNull();
    expect(await resolveSession(db, "A".repeat(43), T0)).toBeNull();
  });
});

describe("owner access", () => {
  it("owner reads and writes; the revision check rejects a stale write", async () => {
    const { token, cap } = await guest();
    const read = await authorizeRead(db, token, cap.profileId, T0);
    expect(read?.kind).toBe("owner");
    const owner = await authorizeOwner(db, token, cap.profileId, T0);
    if (!owner) throw new Error("owner denied");
    expect(await updateOwnedProfile(db, owner, at(1000), 0, { weeklyHours: 12 })).toBe(1);
    expect(await updateOwnedProfile(db, owner, at(2000), 0, { weeklyHours: 3 })).toBeNull();
    const row = await findOwnedProfile(db, owner, at(2000));
    expect(row).toMatchObject({ weeklyHours: 12, revision: 1, lastActiveAt: at(1000) });
  });

  it("another guest's token cannot read or write the profile (same answer as unknown)", async () => {
    const a = await guest();
    const b = await guest();
    expect(await authorizeOwner(db, b.token, a.cap.profileId, T0)).toBeNull();
    expect(await authorizeRead(db, b.token, a.cap.profileId, T0)).toBeNull();
    expect(await authorizeRead(db, b.token, crypto.randomUUID(), T0)).toBeNull();
    expect(await authorizeRead(db, b.token, "not-a-uuid", T0)).toBeNull();
    expect(await authorizeOwner(db, undefined, a.cap.profileId, T0)).toBeNull();
    expect(await db.profile.findUnique({ where: { id: a.cap.profileId } })).toMatchObject({ weeklyHours: 8, revision: 0 });
  });

  it("only country, weeklyHours and preferences are writable; identity/ownership/revision keys in a body are ignored (review #2)", async () => {
    const a = await guest();
    const b = await guest();
    const body = { weeklyHours: 9, id: crypto.randomUUID(), sessionId: b.cap.sessionId, revision: 99, demoKey: "x", lastActiveAt: new Date(0) };
    expect(await updateOwnedProfile(db, a.cap, at(1000), 0, body)).toBe(1);
    expect(await db.profile.findUnique({ where: { id: a.cap.profileId } })).toMatchObject({ id: a.cap.profileId, sessionId: a.cap.sessionId, demoKey: null, weeklyHours: 9, revision: 1, lastActiveAt: at(1000) });
    const { session } = await startGuestSession(db, T0);
    const created = await createGuestProfile(db, session, T0, { country: "IN", preferences: {}, ...{ sessionId: b.cap.sessionId, revision: 7, demoKey: "y" } });
    if (!created) throw new Error("profile not created");
    expect(await db.profile.findUnique({ where: { id: created.profileId } })).toMatchObject({ sessionId: session.sessionId, revision: 0, demoKey: null, weeklyHours: 8 });
  });

  it("a child id belonging to another profile is not found", async () => {
    const a = await guest();
    const b = await guest();
    const mine = await db.jobTarget.create({ data: { profileId: a.cap.profileId, redactedText: "Synthetic JD" } });
    const theirs = await db.jobTarget.create({ data: { profileId: b.cap.profileId, redactedText: "Synthetic JD" } });
    expect(await findOwnedJobTargetFor(db, a.cap, mine.id, T0)).toEqual({ id: mine.id, revision: 0 });
    expect(await findOwnedJobTargetFor(db, a.cap, theirs.id, T0)).toBeNull();
    expect(await findOwnedJobTargetFor(db, a.cap, "x", T0)).toBeNull();
  });

  it("expired session, inactive profile and revoked session all fail on read and write", async () => {
    const expired = await guest();
    expect(await authorizeOwner(db, expired.token, expired.cap.profileId, at(SESSION_TTL_MS))).toBeNull();
    expect(await updateOwnedProfile(db, expired.cap, at(SESSION_TTL_MS), 0, { weeklyHours: 2 })).toBeNull();

    const idle = await guest();
    await db.guestSession.updateMany({ where: { id: idle.cap.sessionId }, data: { expiresAt: at(10 * SESSION_TTL_MS) } });
    expect(await authorizeOwner(db, idle.token, idle.cap.profileId, at(PROFILE_INACTIVITY_MS - 1))).not.toBeNull();
    expect(await authorizeOwner(db, idle.token, idle.cap.profileId, at(PROFILE_INACTIVITY_MS))).toBeNull();

    const revoked = await guest();
    expect(await revokeGuestSession(db, revoked.token, T0)).toBe(true);
    expect(await revokeGuestSession(db, revoked.token, T0)).toBe(false);
    expect(await authorizeRead(db, revoked.token, revoked.cap.profileId, T0)).toBeNull();
    expect(await updateOwnedProfile(db, revoked.cap, T0, 0, { weeklyHours: 2 })).toBeNull();
    const { session } = await startGuestSession(db, T0);
    await db.guestSession.update({ where: { id: session.sessionId }, data: { revokedAt: T0 } });
    expect(await createGuestProfile(db, session, T0, { country: "BD", preferences: {} })).toBeNull();
  });
});

describe("demo immutability (U03 review #8)", () => {
  it("demo reads succeed without a session and with any session", async () => {
    const d = await demo();
    expect((await authorizeRead(db, undefined, d.id, T0))?.kind).toBe("demo");
    const g = await guest();
    expect((await authorizeRead(db, g.token, d.id, T0))?.kind).toBe("demo");
  });

  it("no capability is ever issued for a demo profile, and every owner-scoped write misses it", async () => {
    const d = await demo();
    const g = await guest();
    expect(await authorizeOwner(db, g.token, d.id, T0)).toBeNull();
    expect(await authorizeOwner(db, undefined, d.id, T0)).toBeNull();
    const jt = await db.jobTarget.create({ data: { profileId: d.id, redactedText: "Synthetic JD" } });
    expect(await findOwnedJobTargetFor(db, g.cap, jt.id, T0)).toBeNull();
    expect(await db.profile.findUnique({ where: { id: d.id } })).toMatchObject({ weeklyHours: 8, revision: 0 });
  });

  it("owner/session scopes cannot be minted outside lib/db/sessions, nor impersonated by plain objects (review #1)", async () => {
    const d = await demo();
    const g = await guest();
    expect(() => Reflect.construct(OwnerScope, [Symbol("mint"), g.cap.sessionId, d.id, 1e12])).toThrow(/minted by lib\/db\/sessions/);
    expect(() => Reflect.construct(SessionScope, [Symbol("mint"), g.cap.sessionId])).toThrow(/minted by lib\/db\/sessions/);
    expect(g.cap).toBeInstanceOf(OwnerScope);
    // A plain object passes no ES-private brand check; spreading a real scope does not carry its #nominal field.
    const lookalike = { ...g.cap, profileId: d.id };
    expect(OwnerScope.isMinted(lookalike)).toBe(false);
    await expect(Reflect.apply(updateOwnedProfile, undefined, [db, lookalike, T0, 0, { weeklyHours: 40 }])).rejects.toThrow(/minted by lib\/db\/sessions/);
    await expect(Reflect.apply(findOwnedProfile, undefined, [db, { ...g.cap }, T0])).rejects.toThrow(/minted by lib\/db\/sessions/);
    expect(await db.profile.findUnique({ where: { id: d.id } })).toMatchObject({ weeklyHours: 8, revision: 0 });
  });
});

describe("rate limits", () => {
  const SECRET = "integration-test-secret-0123456789abcdef";
  const rule = { action: "test:action", limit: 5, windowMs: 3_600_000 };

  it("concurrent hits never allow more than the limit, and only an HMAC key is stored", async () => {
    const subject = "198.51.100.23";
    const results = await Promise.all(Array.from({ length: 20 }, () => checkRateLimit(db, SECRET, rule, subject, T0)));
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
    expect(results.map((r) => r.count).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    const rows = await db.rateLimit.findMany();
    expect(rows.some((r) => r.key.includes(subject))).toBe(false);
    expect(rows.every((r) => /^[0-9a-f]{64}$/.test(r.key))).toBe(true);
  });

  it("a new UTC window starts a new count with a bounded expiry", async () => {
    const subject = "session-xyz";
    const late = new Date("2026-10-21T12:59:59.000Z");
    for (let i = 0; i < 5; i += 1) await checkRateLimit(db, SECRET, rule, subject, late);
    const denied = await checkRateLimit(db, SECRET, rule, subject, late);
    expect(denied).toEqual({ allowed: false, count: 6, retryAfterSec: 1 });
    expect(await checkRateLimit(db, SECRET, rule, subject, new Date("2026-10-21T13:00:00.000Z"))).toEqual({ allowed: true, count: 1, retryAfterSec: 0 });
    const row = await db.rateLimit.findFirst({ where: { windowStart: new Date("2026-10-21T13:00:00.000Z") } });
    expect(row?.expiresAt).toEqual(new Date("2026-10-21T14:00:00.000Z"));
  });
});
