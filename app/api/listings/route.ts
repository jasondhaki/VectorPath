import { COUNTRY_CODES } from "@/lib/domain/match/engine";
import { ROLE_TITLES } from "@/lib/services/demo";
import { localJobs } from "@/lib/services/jobs";

export async function GET(request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const country = COUNTRY_CODES.find((c) => c === query.get("country"));
  const soc = query.get("soc");
  if (!country || (soc !== null && !Object.hasOwn(ROLE_TITLES, soc))) return Response.json({ error: { message: "Unknown country or role." } }, { status: 400 });
  return Response.json({ data: await localJobs(country, soc) });
}
