import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import { trendRegions } from "@/lib/radar/trend-model";
import { discoverTrends, readTrends } from "@/lib/radar/trends";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const inputSchema = z.object({ region: z.enum(trendRegions).default("SV") });
export async function GET(request: Request) {
  try { await administrador("radar"); const { region } = inputSchema.parse(Object.fromEntries(new URL(request.url).searchParams)); return Response.json({ snapshot: readTrends(region) }, { headers: { "Cache-Control": "private, no-store" } }); } catch (error) { return errorApi(error); }
}
export async function POST(request: Request) {
  try { await administrador("radar", "escribir"); const { region } = await cuerpo(request, inputSchema); return Response.json({ snapshot: await discoverTrends(region) }, { headers: { "Cache-Control": "no-store" } }); } catch (error) { return errorApi(error); }
}
