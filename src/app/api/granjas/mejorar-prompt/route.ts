import { NextResponse } from "next/server";
import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import { mejorarPrompt } from "@/lib/granjas/mejorar-prompt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const mejorarSchema = z.object({
  texto: z.string().trim().min(5).max(4000),
  nombre: z.string().trim().max(120).optional(),
  formato: z.enum(["publicacion", "carrusel", "video"]).optional(),
  proveedor: z.enum(["claude", "astra"]).default("claude"),
});

export async function POST(request: Request) {
  try {
    await administrador("granjas", "escribir");
    const { texto, nombre, formato, proveedor } = await cuerpo(request, mejorarSchema);
    return NextResponse.json({ prompt: await mejorarPrompt(texto, { nombre, formato, proveedor }) });
  } catch (error) {
    return errorApi(error);
  }
}
