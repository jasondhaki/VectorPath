import { endSession, startSession } from "@/lib/services/account";
import { privateJson } from "@/lib/session/route";

export const POST = (request: Request) => privateJson(request, (body) => startSession(body));
export const DELETE = (request: Request) => privateJson(request, () => endSession());
