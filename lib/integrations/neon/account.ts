import "server-only";
import { createNeonAuth } from "@neon/auth/next/server";
import { z } from "zod";
import { getEnv } from "@/lib/config/env";

// Optional accounts on Neon's free plan (D28). Every data call carries the signed-in person's own short-lived token;
// the row policies in prisma/neon/accounts.sql decide what it can reach. No database password exists in this app.

export interface AccountGateway {
  /** The signed-in person, or null. */
  user(): Promise<{ email: string } | null>;
  signIn(email: string, password: string): Promise<SignInResult>;
  signUp(email: string, password: string): Promise<SignInResult>;
  signOut(): Promise<void>;
  /** Null when nobody is signed in. */
  load(): Promise<{ data: unknown; updatedAt: string } | null | "signed-out">;
  save(data: unknown, updatedAt: string): Promise<string | "signed-out">;
  remove(): Promise<"removed" | "signed-out">;
}
export type SignInResult = { ok: true } | { ok: false; code: string };

const Rows = z.array(z.object({ data: z.unknown(), updated_at: z.string() })).max(1);
const TIMEOUT_MS = 10_000;

/** The library returns failures instead of throwing. Only 401 means "nobody is signed in"; an outage must never look like that. */
function assertReached(error: { status?: number } | null | undefined): void {
  if (error && error.status !== 401) throw new Error(`sign-in service returned ${error.status ?? "an error"}`);
}

export function neonAccounts(): AccountGateway | null {
  const { NEON_AUTH_BASE_URL: baseUrl, NEON_DATA_API_URL: dataUrl, NEON_AUTH_COOKIE_SECRET: secret } = getEnv();
  if (!baseUrl || !dataUrl || !secret) return null;
  // Error-level logs only: warnings can carry request detail.
  const auth = createNeonAuth({ baseUrl, cookies: { secret }, logLevel: "error" });

  const call = async (path: string, init: { method: string; headers?: Record<string, string>; body?: string }): Promise<Response | null> => {
    const { data, error } = await auth.token();
    assertReached(error);
    if (!data?.token) return null;
    const res = await fetch(`${dataUrl}/${path}`, {
      ...init, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { ...init.headers, Authorization: `Bearer ${data.token}`, "Content-Type": "application/json" },
    });
    if (res.status === 401) return null;
    if (!res.ok) throw new Error(`account store returned ${res.status}`);
    return res;
  };

  return {
    async user() {
      const { data, error } = await auth.getSession();
      assertReached(error);
      return data?.user ? { email: data.user.email } : null;
    },
    async signIn(email, password) {
      const { error } = await auth.signIn.email({ email, password });
      return error ? { ok: false, code: String(error.code ?? "unknown") } : { ok: true };
    },
    async signUp(email, password) {
      // A name is required by the provider. The app never asks for a real one here.
      const { error } = await auth.signUp.email({ email, password, name: "VectorPath user" });
      return error ? { ok: false, code: String(error.code ?? "unknown") } : { ok: true };
    },
    async signOut() {
      const { error } = await auth.signOut();
      assertReached(error);
    },
    async load() {
      const res = await call("saved_profile?select=data,updated_at", { method: "GET" });
      if (!res) return "signed-out";
      const row = Rows.parse(await res.json())[0];
      return row ? { data: row.data, updatedAt: row.updated_at } : null;
    },
    async save(data, updatedAt) {
      const res = await call("saved_profile?on_conflict=user_id&select=data,updated_at", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify({ data, updated_at: updatedAt }),
      });
      if (!res) return "signed-out";
      const row = Rows.parse(await res.json())[0];
      if (!row) throw new Error("account store kept nothing");
      return row.updated_at;
    },
    async remove() {
      const res = await call("rpc/delete_my_account", { method: "POST", body: "{}" });
      return res ? "removed" : "signed-out";
    },
  };
}
