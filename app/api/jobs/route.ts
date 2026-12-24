import { COUNTRY_CODES } from "@/lib/domain/match/engine";
import { remoteJobs } from "@/lib/services/jobs";

export async function GET(request: Request): Promise<Response> {
  const asked = new URL(request.url).searchParams.get("country");
  const country = COUNTRY_CODES.find((c) => c === asked);
  if (!country) return Response.json({ error: { message: "Unknown country." } }, { status: 400 });
  return Response.json({ data: await remoteJobs(country, new Date()) });
}
