import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import {
  linkManualVideo,
  manualLibrary,
  measureManualLink,
  unlinkManualVideo,
} from "@/lib/granjas/youtube-manual";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const connection = z.string().uuid();
const body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("link"),
    connection,
    link: z.string().max(2048),
    key: z.string().max(200),
    confirmed: z.literal(true),
  }),
  z.object({
    action: z.enum(["measure", "unlink"]),
    connection,
    videoId: z.string().regex(/^[\w-]{11}$/),
  }),
]);
const reply = (data: unknown) =>
  Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
export async function GET(request: Request) {
  try {
    const { equipo } = await administrador("apps");
    return reply(
      await manualLibrary(
        connection.parse(new URL(request.url).searchParams.get("conexion")),
        equipo,
      ),
    );
  } catch (error) {
    return errorApi(error);
  }
}
export async function POST(request: Request) {
  try {
    const { equipo } = await administrador("apps");
    const data = await cuerpo(request, body, 5000);
    if (data.action === "unlink") {
      unlinkManualVideo(data.connection, equipo, data.videoId);
      return reply({ ok: true });
    }
    return reply(
      data.action === "link"
        ? await linkManualVideo(data.connection, equipo, data.link, data.key)
        : await measureManualLink(data.connection, equipo, data.videoId),
    );
  } catch (error) {
    return errorApi(error);
  }
}
