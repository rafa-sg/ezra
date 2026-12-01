import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import { videoProjectDraftSchema } from "@/lib/radar/project-model";
import { readProjects, saveProject } from "@/lib/radar/projects";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  try { const { usuario } = await administrador("laboratorio"); return Response.json(readProjects(usuario), { headers: { "Cache-Control": "private, no-store" } }); }
  catch (error) { return errorApi(error); }
}
export async function POST(request: Request) {
  try {
    const { usuario } = await administrador("laboratorio", "escribir");
    const input = await cuerpo(request, z.object({ revision: z.number().int().min(0), id: z.string().uuid().optional(), draft: videoProjectDraftSchema }));
    return Response.json(saveProject(usuario, input.revision, input.id, input.draft));
  } catch (error) { return errorApi(error); }
}
