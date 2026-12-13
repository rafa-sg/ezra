import { NextResponse } from "next/server";
import { proveedores } from "@/lib/produccion/modelo";
import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import { WorkflowError } from "@/lib/workflow";
import { leerVideoRadar } from "@/lib/radar/almacen";
import { generarGuionDesdePrompt } from "@/lib/radar/analisis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const guionSchema = z.object({
  promptTexto: z.string().trim().min(10).max(24000),
  tema: z.string().trim().min(2).max(300),
  duracionDeseadaSegundos: z.number().int().min(10).max(180).default(30),
  proveedor: z.enum(proveedores).default("claude"),
  referenciaVideoId: z.string().uuid().optional(),
});

export async function POST(request: Request) {
  try {
    await administrador("laboratorio", "escribir");
    const { promptTexto, tema, duracionDeseadaSegundos, proveedor, referenciaVideoId } =
      await cuerpo(request, guionSchema);
    const referencia = referenciaVideoId ? leerVideoRadar(referenciaVideoId) : null;
    if (referenciaVideoId && !referencia)
      throw new WorkflowError("El video de referencia ya no está en el Radar (los de terceros se borran a los 30 días).", 404);

    const guion = await generarGuionDesdePrompt(
      promptTexto,
      tema,
      duracionDeseadaSegundos,
      proveedor,
      referencia,
    );

    return NextResponse.json({ guion });
  } catch (error) {
    return errorApi(error);
  }
}
