import { NextResponse } from "next/server";
import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import { canalesVersionPropia, enviarVersionPropia } from "@/lib/radar/enviar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const enviarSchema = z.object({
  medioId: z.string().uuid(),
  texto: z.string().trim().min(1).max(2200),
  canales: z.array(z.enum(canalesVersionPropia)).min(1).max(4),
});

export async function POST(request: Request) {
  try {
    const { usuario } = await administrador("granjas", "escribir");
    const datos = await cuerpo(request, enviarSchema);
    const { granja, ejecucion } = enviarVersionPropia({ ...datos, usuario });
    return NextResponse.json({ granjaId: granja.id, ejecucionId: ejecucion.id }, { status: 201 });
  } catch (error) {
    return errorApi(error);
  }
}
