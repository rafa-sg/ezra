import { NextResponse } from "next/server";
import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import {
  guardarExperimento,
  listarExperimentos,
} from "@/lib/radar/almacen";
import { calificacionesExperimento } from "@/lib/radar/modelo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const guardarExperimentoSchema = z.object({
  id: z.string().uuid().optional(),
  versionId: z.string().uuid(),
  videoUrl: z.string().trim().url().optional().or(z.literal("")),
  medioId: z.string().uuid().nullable().optional(),
  calificacion: z.enum(calificacionesExperimento),
  vistas: z.number().int().nonnegative().nullable().optional(),
  retencionPorcentaje: z.number().min(0).max(100).nullable().optional(),
  likes: z.number().int().nonnegative().nullable().optional(),
  comentarios: z.number().int().nonnegative().nullable().optional(),
  aprendizajes: z.string().max(2000).default(""),
});

export async function GET(request: Request) {
  try {
    await administrador("laboratorio");
    const { searchParams } = new URL(request.url);
    const versionId = searchParams.get("versionId") || undefined;
    const experimentos = listarExperimentos(versionId);
    return NextResponse.json({ experimentos });
  } catch (error) {
    return errorApi(error);
  }
}

export async function POST(request: Request) {
  try {
    await administrador("laboratorio", "escribir");
    const datos = await cuerpo(request, guardarExperimentoSchema);
    const experimento = guardarExperimento(datos);
    return NextResponse.json({ experimento }, { status: 201 });
  } catch (error) {
    return errorApi(error);
  }
}
