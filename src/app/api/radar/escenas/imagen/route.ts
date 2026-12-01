import { NextResponse } from "next/server";
import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import { generarImagenEscena } from "@/lib/radar/escenas";

import { characterReferenceSchema } from "@/lib/radar/personaje-modelo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const imagenSchema = z.object({
  promptVisual: z.string().trim().min(3).max(1500),
  titulo: z.string().trim().min(1).max(200),
  characterReference: characterReferenceSchema.optional(),
  numero: z.number().int().min(1).max(50),
});

export async function POST(request: Request) {
  try {
    await administrador("laboratorio", "escribir");
    const { promptVisual, titulo, numero, characterReference } = await cuerpo(request, imagenSchema);
    const medio = await generarImagenEscena(promptVisual, { titulo, numero, characterReference });
    return NextResponse.json({ medio: { id: medio.id, mime: medio.mime, nombre: medio.nombre } }, { status: 201 });
  } catch (error) {
    return errorApi(error);
  }
}
