import { accountState, deleteAccount, saveAccount } from "@/lib/services/account";
import { privateJson } from "@/lib/session/route";

export const dynamic = "force-dynamic";

export const GET = (request: Request) => privateJson(request, async () => ({ status: 200, body: { data: await accountState() } }));
export const PUT = (request: Request) => privateJson(request, (body) => saveAccount(body, new Date()));
export const DELETE = (request: Request) => privateJson(request, () => deleteAccount());
