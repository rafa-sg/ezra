import { NextResponse } from "next/server";
import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import { WorkflowError } from "@/lib/workflow";
import {
  leerNicho,
  leerVersion,
  listarExperimentos,
  listarVideos,
} from "@/lib/radar/almacen";
import { analizarGanadoresYMejorarPrompt } from "@/lib/radar/analisis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const analisisSchema = z.object({
  nichoId: z.string().uuid(),
  versionId: z.string().uuid(),
  proveedor: z.enum(["claude", "astra", "gemini"]).default("claude"),
});

export async function POST(request: Request) {
  try {
    await administrador("laboratorio", "escribir");
    const { nichoId, versionId, proveedor } = await cuerpo(
      request,
      analisisSchema,
    );

    const nicho = leerNicho(nichoId);
    if (!nicho) throw new WorkflowError("Nicho no encontrado.", 404);

    const version = leerVersion(versionId);
    if (!version) throw new WorkflowError("Versión de prompt no encontrada.", 404);

    const videos = listarVideos({ nichoId, limite: 25 });
    if (!videos.length) {
      throw new WorkflowError(
        "No hay videos suficientes en este nicho para realizar análisis de ingeniería inversa.",
        400,
      );
    }

    const experimentos = listarExperimentos(versionId);

    const propuesta = await analizarGanadoresYMejorarPrompt(
      nicho.nombre,
      videos,
      version,
      experimentos,
      proveedor,
    );

    return NextResponse.json({ propuesta });
  } catch (error) {
    return errorApi(error);
  }
}
