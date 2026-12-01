import { NextResponse } from "next/server";
import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import { leerVideoRadar, listarVideos, purgarVideosCaducados } from "@/lib/radar/almacen";
import { cicloRadar } from "@/lib/radar/diario";
import { estadoConectoresRedes } from "@/lib/radar/multired";
import { clasificacionesRadar, plataformasRadar } from "@/lib/radar/modelo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const accionSchema = z.discriminatedUnion("accion", [
  z.object({
    accion: z.literal("recolectar"),
    nichoId: z.string().uuid().optional(),
  }),
  z.object({
    accion: z.literal("purgar"),
  }),
]);

export async function GET(request: Request) {
  try {
    await administrador("radar");
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (id) {
      const video = leerVideoRadar(id);
      if (!video) return NextResponse.json({ error: "Ese video ya no está en el Radar." }, { status: 404 });
      return NextResponse.json({ video });
    }
    const nichoId = searchParams.get("nichoId") || undefined;
    const plataformaRaw = searchParams.get("plataforma");
    const clasificacionRaw = searchParams.get("clasificacion");
    const limiteRaw = searchParams.get("limite");

    const plataforma = (plataformasRadar as readonly string[]).includes(plataformaRaw ?? "")
      ? (plataformaRaw as (typeof plataformasRadar)[number])
      : undefined;

    const clasificacion = (clasificacionesRadar as readonly string[]).includes(clasificacionRaw ?? "")
      ? (clasificacionRaw as (typeof clasificacionesRadar)[number])
      : undefined;

    const limite = limiteRaw ? Math.min(100, Math.max(1, Number(limiteRaw))) : 50;

    const videos = listarVideos({
      nichoId,
      plataforma,
      clasificacion,
      limite,
    });

    const conectores = estadoConectoresRedes();

    return NextResponse.json({ videos, conectores });
  } catch (error) {
    return errorApi(error);
  }
}

export async function POST(request: Request) {
  try {
    const { equipo } = await administrador("radar", "escribir");
    const datos = await cuerpo(request, accionSchema);

    if (datos.accion === "purgar") {
      const eliminados = purgarVideosCaducados();
      return NextResponse.json({ purgados: eliminados });
    }

    if (datos.accion === "recolectar") {
      const { recolectados, errores, nichos } = await cicloRadar({ nichoId: datos.nichoId, equipo, purgar: false });

      const videos = listarVideos({
        nichoId: datos.nichoId,
        limite: 50,
      });

      return NextResponse.json({
        recolectados,
        errores,
        nichos,
        videos,
        conectores: estadoConectoresRedes(),
      });
    }

    return NextResponse.json({ error: "Acción no reconocida" }, { status: 400 });
  } catch (error) {
    return errorApi(error);
  }
}
