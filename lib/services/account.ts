import "server-only";
import { AccountDataSchema, CredentialsSchema, type AccountState } from "@/lib/domain/match/account";
import { neonAccounts, type AccountGateway } from "@/lib/integrations/neon/account";

export type Reply = { status: number; body: unknown };
const fail = (status: number, message: string): Reply => ({ status, body: { error: { message } } });
const UNAVAILABLE = fail(503, "Accounts are not available on this site.");
const SIGNED_OUT = fail(401, "You are signed out. Sign in again.");

export async function accountState(gateway: AccountGateway | null = neonAccounts()): Promise<AccountState> {
  if (!gateway) return { status: "unavailable" };
  const user = await gateway.user();
  if (!user) return { status: "signed-out" };
  const row = await gateway.load();
  if (row === "signed-out") return { status: "signed-out" };
  // A row this version cannot read counts as nothing saved, so it can be replaced.
  const parsed = AccountDataSchema.safeParse(row?.data);
  return { status: "signed-in", email: user.email, saved: row && parsed.success ? { ...parsed.data, updatedAt: row.updatedAt } : null };
}

export async function startSession(input: unknown, gateway: AccountGateway | null = neonAccounts()): Promise<Reply> {
  if (!gateway) return UNAVAILABLE;
  const c = CredentialsSchema.safeParse(input);
  if (!c.success) return fail(400, "Enter a valid email address and a password of 8 to 128 characters.");
  const { mode, email, password } = c.data;
  const result = await (mode === "sign-up" ? gateway.signUp(email, password) : gateway.signIn(email, password));
  if (result.ok) return { status: 200, body: { data: { ok: true } } };
  if (/rate|too_many/i.test(result.code)) return fail(429, "Too many attempts. Wait a few minutes, then try again.");
  if (/network|timeout|unknown/i.test(result.code)) return fail(502, "The sign-in service did not answer. Try again shortly.");
  return mode === "sign-up"
    ? fail(400, "This account could not be created. If you already have one, sign in instead. Otherwise try a longer password.")
    : fail(401, "That email and password do not match an account.");
}

export async function saveAccount(input: unknown, now: Date, gateway: AccountGateway | null = neonAccounts()): Promise<Reply> {
  if (!gateway) return UNAVAILABLE;
  const parsed = AccountDataSchema.safeParse(input);
  if (!parsed.success) return fail(400, "This profile could not be saved.");
  const updatedAt = await gateway.save(parsed.data, now.toISOString());
  return updatedAt === "signed-out" ? SIGNED_OUT : { status: 200, body: { data: { updatedAt } } };
}

export async function endSession(gateway: AccountGateway | null = neonAccounts()): Promise<Reply> {
  if (!gateway) return UNAVAILABLE;
  await gateway.signOut();
  return { status: 200, body: { data: { ok: true } } };
}

export async function deleteAccount(gateway: AccountGateway | null = neonAccounts()): Promise<Reply> {
  if (!gateway) return UNAVAILABLE;
  if ((await gateway.remove()) === "signed-out") return SIGNED_OUT;
  // The account is gone; this only clears cookies, so its failure must not read as "not deleted".
  await gateway.signOut().catch(() => undefined);
  return { status: 200, body: { data: { ok: true } } };
}
