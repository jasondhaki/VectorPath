import "server-only";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import {
  findDemoProfile, findOwnedJobTarget, findOwnedProfile, insertOwnedProfile, insertSession, resolveOwnerScope,
  resolveSessionScope, revokeSession, type NewProfile, type OwnerScope, type ProfileRow, type SessionScope,
} from "@/lib/db/sessions";
import { hashToken, generateToken, PROFILE_INACTIVITY_MS, SESSION_TTL_MS } from "./token";

// Request-level access (U04, architecture §6.1, I06): cookie token → hashed → opaque scopes that only
// lib/db/sessions can mint after checking the database. Unknown, foreign, expired, revoked and malformed ids
// all resolve to null = "not found". Demo profiles are readable by anyone and never get an owner scope.

/** A live guest session (needed to create profiles). */
export type SessionCapability = SessionScope;
/** Proof that the request's session owns a private profile; pass it to every lib/db owner helper. */
export type OwnerCapability = OwnerScope;

const uuid = z.uuid();

export async function startGuestSession(db: Db, now: Date, consentVersion?: string): Promise<{ token: string; expiresAt: Date; session: SessionCapability }> {
  const token = generateToken();
  const tokenHash = hashToken(token);
  if (tokenHash === null) throw new Error("generated token failed validation");
  const { row, scope } = await insertSession(db, { tokenHash, expiresAt: new Date(now.getTime() + SESSION_TTL_MS), consentVersion });
  return { token, expiresAt: row.expiresAt, session: scope };
}

export async function resolveSession(db: Db, token: string | undefined, now: Date): Promise<SessionCapability | null> {
  const tokenHash = hashToken(token);
  return tokenHash === null ? null : resolveSessionScope(db, tokenHash, now);
}

export async function createGuestProfile(db: Db, session: SessionCapability, now: Date, data: NewProfile): Promise<OwnerCapability | null> {
  return insertOwnedProfile(db, session, now, data, PROFILE_INACTIVITY_MS);
}

/** Owner capability for read/write, or null (not found) — the same answer for every failure cause. */
export async function authorizeOwner(db: Db, token: string | undefined, profileId: string, now: Date): Promise<OwnerCapability | null> {
  const tokenHash = hashToken(token);
  if (tokenHash === null || !uuid.safeParse(profileId).success) return null;
  return resolveOwnerScope(db, tokenHash, profileId, now, PROFILE_INACTIVITY_MS);
}

export type ReadAccess = { kind: "owner"; cap: OwnerCapability; profile: ProfileRow } | { kind: "demo"; profile: ProfileRow };

/** Read access: the owner's private profile, or any public demo profile (read-only, no capability). */
export async function authorizeRead(db: Db, token: string | undefined, profileId: string, now: Date): Promise<ReadAccess | null> {
  if (!uuid.safeParse(profileId).success) return null;
  const demo = await findDemoProfile(db, profileId);
  if (demo) return { kind: "demo", profile: demo };
  const cap = await authorizeOwner(db, token, profileId, now);
  const profile = cap ? await findOwnedProfile(db, cap, now) : null;
  return cap && profile ? { kind: "owner", cap, profile } : null;
}

/** Child-row lookup through the owner's profile; another profile's child id resolves to null. */
export async function findOwnedJobTargetFor(db: Db, cap: OwnerCapability, jobTargetId: string, now: Date) {
  if (!uuid.safeParse(jobTargetId).success) return null;
  return findOwnedJobTarget(db, cap, now, jobTargetId);
}

/** Revokes the request's session (first step of Delete my data and sign-out). Idempotent. */
export async function revokeGuestSession(db: Db, token: string | undefined, now: Date): Promise<boolean> {
  const session = await resolveSession(db, token, now);
  return session ? revokeSession(db, session, now) : false;
}
