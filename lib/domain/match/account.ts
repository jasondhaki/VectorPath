import { z } from "zod";
import { ProfileSchema, type Profile } from "./engine";

/** What an account keeps. CV quotes are never part of it: they can hold details that redaction missed. */
export const AccountDataSchema = z.object({
  profile: ProfileSchema.transform((p): Profile => ({ ...p, skills: p.skills.map(({ id, level, source }) => ({ id, level, source })) })),
  completed: z.array(z.string().max(120)).max(3000),
});
export type AccountData = z.infer<typeof AccountDataSchema>;

export const AccountStateSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("unavailable") }),
  z.object({ status: z.literal("signed-out") }),
  z.object({ status: z.literal("signed-in"), email: z.string(), saved: AccountDataSchema.extend({ updatedAt: z.string() }).nullable() }),
]);
export type AccountState = z.infer<typeof AccountStateSchema>;

export const CredentialsSchema = z.object({
  mode: z.enum(["sign-in", "sign-up"]),
  email: z.email().max(254),
  password: z.string().min(8).max(128),
});
