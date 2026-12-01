import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import { postRequestSchema } from "@/lib/granjas/post-workflow-model";
import {
  exportPost,
  exportPostDelivery,
  postHistory,
  readPostState,
  renderPost,
  savePostState,
} from "@/lib/granjas/post-workflow";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const querySchema = z.object({
  room: z.string().trim().min(1).max(160),
  mode: z.enum(["state", "preview", "export"]).default("state"),
  delivery: z.string().uuid().optional(),
  revision: z.coerce.number().int().min(0).optional(),
});
export async function GET(request: Request) {
  try {
    const { usuario } = await administrador("granjas");
    const query = querySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const state = readPostState(usuario, query.room);
    const headers = { "Cache-Control": "private, no-store" };
    if (query.mode === "preview")
      return new Response(new Uint8Array(await renderPost(state.draft)), {
        headers: { ...headers, "Content-Type": "image/png", "X-Content-Type-Options": "nosniff" },
      });
    if (query.mode === "export")
      return new Response(
        new Uint8Array(
          await (query.delivery
            ? exportPostDelivery(usuario, query.room, query.delivery)
            : exportPost(usuario, query.room, query.revision ?? -1)),
        ),
        {
          headers: {
            ...headers,
            "Content-Type": "application/zip",
            "Content-Disposition": 'attachment; filename="post-aprobado.zip"',
          },
        },
      );
    return Response.json({ state, history: postHistory(usuario, query.room) }, { headers });
  } catch (error) {
    return errorApi(error);
  }
}
export async function POST(request: Request) {
  try {
    const { usuario } = await administrador("granjas", "escribir");
    const input = await cuerpo(request, postRequestSchema, 80000);
    return Response.json(
      { state: savePostState(usuario, input), history: postHistory(usuario, input.room) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorApi(error);
  }
}
