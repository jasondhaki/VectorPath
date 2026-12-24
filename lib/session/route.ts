import { getEnv } from "@/lib/config/env";
import { isAllowedMutation, PRIVATE_NO_STORE } from "./http";

const MAX_BODY = 200_000;
type Reply = { status: number; body: unknown };
const error = (status: number, message: string): Reply => ({ status, body: { error: { message } } });

/** Runs a private JSON handler: same-origin check, bounded body, never cached, no internal detail in errors. */
export async function privateJson(request: Request, run: (body: unknown) => Promise<Reply>, failure = "The account service did not answer. Try again shortly."): Promise<Response> {
  const send = (r: Reply) => Response.json(r.body, { status: r.status, headers: PRIVATE_NO_STORE });
  if (!isAllowedMutation(request.method, request.headers, getEnv().NEXT_PUBLIC_APP_URL)) return send(error(403, "Cross-origin request rejected."));
  let body: unknown = null;
  if (request.method === "POST" || request.method === "PUT") {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return send(error(413, "That is too large to save."));
    const text = await request.text();
    if (text.length > MAX_BODY) return send(error(413, "That is too large to save."));
    try {
      body = JSON.parse(text);
    } catch {
      return send(error(400, "The request could not be read."));
    }
  }
  try {
    return send(await run(body));
  } catch (e) {
    console.error("private route failed:", e instanceof Error ? e.message : "unknown");
    return send(error(502, failure));
  }
}
