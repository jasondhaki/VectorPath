import "server-only";
import type { Db } from "./client";

// Guest-session and owner-scoped profile queries (U04, architecture §6.1, I06).
// Owner access is an opaque scope minted ONLY here, and only after the database has confirmed
// token hash → live session → owned, active profile (or created that profile under a live session). Every
// private query takes such a scope and binds the profile AND its owning session again; a demo profile
// (sessionId NULL) can never satisfy that predicate, so no helper here can read privately or write a demo row.
// Callers pass `now` per query; expiry is re-evaluated on every call. Review U04 #1/#2.

const MINT: unique symbol = Symbol("mint");

/** Proof of a live guest session, obtained from its token hash. Needed to create profiles. */
export class SessionScope {
  readonly #nominal = "session"; // ES-private field: object literals cannot impersonate a scope
  constructor(key: typeof MINT, readonly sessionId: string) {
    if (key !== MINT) throw new Error("scopes are minted by lib/db/sessions only");
  }
}

/** Proof that a live session owns this private profile. `inactivityMs` is the profile-expiry policy it was minted with. */
export class OwnerScope {
  readonly #nominal = "owner";
  constructor(key: typeof MINT, readonly sessionId: string, readonly profileId: string, readonly inactivityMs: number) {
    if (key !== MINT) throw new Error("scopes are minted by lib/db/sessions only");
  }

  /** Runtime brand check: true only for scopes minted here (casts or lookalike objects fail). */
  static isMinted(value: unknown): value is OwnerScope {
    return typeof value === "object" && value !== null && #nominal in value;
  }
}

export type SessionRow = { id: string; expiresAt: Date; revokedAt: Date | null };
export type ProfileRow = { id: string; sessionId: string | null; demoKey: string | null; country: string; weeklyHours: number; preferences: unknown; revision: number; lastActiveAt: Date };

const profileSelect = { id: true, sessionId: true, demoKey: true, country: true, weeklyHours: true, preferences: true, revision: true, lastActiveAt: true } as const;

/** Live owner predicate: profile belongs to the session, the session is unrevoked/unexpired and the profile is active. */
export function ownerWhere(scope: OwnerScope, now: Date) {
  if (!OwnerScope.isMinted(scope)) throw new Error("owner helpers require a scope minted by lib/db/sessions");
  return {
    id: scope.profileId,
    sessionId: scope.sessionId,
    lastActiveAt: { gt: new Date(now.getTime() - scope.inactivityMs) },
    session: { is: { revokedAt: null, expiresAt: { gt: now } } },
  };
}

export async function insertSession(db: Db, data: { tokenHash: string; expiresAt: Date; consentVersion?: string | undefined }): Promise<{ row: SessionRow; scope: SessionScope }> {
  const row = await db.guestSession.create({
    data: { tokenHash: data.tokenHash, expiresAt: data.expiresAt, consentVersion: data.consentVersion ?? null },
    select: { id: true, expiresAt: true, revokedAt: true },
  });
  return { row, scope: new SessionScope(MINT, row.id) };
}

/** A scope for the live session with this token hash, or null (unknown, revoked or expired). */
export async function resolveSessionScope(db: Db, tokenHash: string, now: Date): Promise<SessionScope | null> {
  const row = await db.guestSession.findUnique({ where: { tokenHash }, select: { id: true, expiresAt: true, revokedAt: true } });
  return row && row.revokedAt === null && row.expiresAt > now ? new SessionScope(MINT, row.id) : null;
}

/** An owner scope iff the live session with this token hash owns this active profile; otherwise null. */
export async function resolveOwnerScope(db: Db, tokenHash: string, profileId: string, now: Date, inactivityMs: number): Promise<OwnerScope | null> {
  const row = await db.profile.findFirst({
    where: { id: profileId, lastActiveAt: { gt: new Date(now.getTime() - inactivityMs) }, session: { is: { tokenHash, revokedAt: null, expiresAt: { gt: now } } } },
    select: { sessionId: true },
  });
  return row?.sessionId ? new OwnerScope(MINT, row.sessionId, profileId, inactivityMs) : null;
}

/** Revokes once; returns whether this call revoked it. Revocation precedes deletion (architecture §6.1). */
export async function revokeSession(db: Db, session: SessionScope, now: Date): Promise<boolean> {
  const { count } = await db.guestSession.updateMany({ where: { id: session.sessionId, revokedAt: null }, data: { revokedAt: now } });
  return count === 1;
}

export type NewProfile = { country: string; weeklyHours?: number | undefined; preferences: object };

/** Creates a profile only while the session is live; the session row is share-locked so a concurrent revoke waits. */
export async function insertOwnedProfile(db: Db, session: SessionScope, now: Date, input: NewProfile, inactivityMs: number): Promise<OwnerScope | null> {
  return db.$transaction(async (tx) => {
    const live = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "GuestSession" WHERE id = ${session.sessionId}::uuid AND "revokedAt" IS NULL AND "expiresAt" > ${now} FOR SHARE`;
    if (live.length !== 1) return null;
    // Explicit field list: identity, ownership and revision columns can never come from caller input.
    const row = await tx.profile.create({
      data: { sessionId: session.sessionId, country: input.country, preferences: input.preferences, lastActiveAt: now, ...(input.weeklyHours === undefined ? {} : { weeklyHours: input.weeklyHours }) },
      select: { id: true },
    });
    return new OwnerScope(MINT, session.sessionId, row.id, inactivityMs);
  });
}

export async function findOwnedProfile(db: Db, scope: OwnerScope, now: Date): Promise<ProfileRow | null> {
  return db.profile.findFirst({ where: ownerWhere(scope, now), select: profileSelect });
}

/** Public demo profile by id; null for any private profile. */
export async function findDemoProfile(db: Db, profileId: string): Promise<ProfileRow | null> {
  return db.profile.findFirst({ where: { id: profileId, sessionId: null, demoKey: { not: null } }, select: profileSelect });
}

export type ProfilePatch = { country?: string | undefined; weeklyHours?: number | undefined; preferences?: object | undefined };

/**
 * Optimistic owner write: applies only while the session is live and the revision still matches, bumps the
 * revision and activity time atomically. Only country, weeklyHours and preferences are copied from the patch.
 * Returns the new revision, or null (not owner, revoked, expired or stale revision — callers re-read to tell 404 from 409).
 */
export async function updateOwnedProfile(db: Db, scope: OwnerScope, now: Date, expectedRevision: number, patch: ProfilePatch): Promise<number | null> {
  const { count } = await db.profile.updateMany({
    where: { ...ownerWhere(scope, now), revision: expectedRevision },
    data: {
      ...(patch.country === undefined ? {} : { country: patch.country }),
      ...(patch.weeklyHours === undefined ? {} : { weeklyHours: patch.weeklyHours }),
      ...(patch.preferences === undefined ? {} : { preferences: patch.preferences }),
      revision: { increment: 1 },
      lastActiveAt: now,
    },
  });
  return count === 1 ? expectedRevision + 1 : null;
}

/** Child lookup bound to the owner's profile: another profile's child id is indistinguishable from unknown. */
export async function findOwnedJobTarget(db: Db, scope: OwnerScope, now: Date, jobTargetId: string): Promise<{ id: string; revision: number } | null> {
  return db.jobTarget.findFirst({ where: { id: jobTargetId, profile: { is: ownerWhere(scope, now) } }, select: { id: true, revision: true } });
}
