import { NextResponse } from "next/server";
import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import { guionVerticalSchema } from "@/lib/radar/modelo";
import { renderizarPrototipoVertical } from "@/lib/radar/render-prototipo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const renderSchema = z.object({
  guion: guionVerticalSchema,
  mediosPorEscena: z.array(z.string().uuid().nullable()).max(50).default([]),
});

export async function POST(request: Request) {
  try {
    await administrador("laboratorio", "escribir");
    const { guion, mediosPorEscena } = await cuerpo(request, renderSchema);

    const medio = await renderizarPrototipoVertical(guion, mediosPorEscena);

    return NextResponse.json({ medio }, { status: 201 });
  } catch (error) {
    return errorApi(error);
  }
}
