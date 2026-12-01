import { NextResponse } from "next/server";
import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import { sugerirPalabrasClave } from "@/lib/radar/palabras-clave";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const sugerirSchema = z.object({
  nombre: z.string().trim().min(2).max(100),
  idioma: z.string().max(10).default("es"),
  proveedor: z.enum(["claude", "astra"]).default("claude"),
});

export async function POST(request: Request) {
  try {
    await administrador("radar", "escribir");
    const { nombre, idioma, proveedor } = await cuerpo(request, sugerirSchema);
    const palabrasClave = await sugerirPalabrasClave(nombre, { idioma, proveedor });
    return NextResponse.json({ palabrasClave });
  } catch (error) {
    return errorApi(error);
  }
}
