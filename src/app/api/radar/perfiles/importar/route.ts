import { NextResponse } from "next/server";
import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import { importarVideosManual } from "@/lib/radar/almacen";
import { plataformasRadar } from "@/lib/radar/modelo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const importarSchema = z.object({
  nichoId: z.string().uuid().nullable().optional(),
  items: z
    .array(
      z.object({
        url: z.string().trim().url(),
        titulo: z.string().trim().optional(),
        autor: z.string().trim().optional(),
        plataforma: z.enum(plataformasRadar).optional(),
        vistas: z.number().nonnegative().optional(),
        likes: z.number().nonnegative().optional(),
        comentarios: z.number().nonnegative().optional(),
        publicado: z.string().optional(),
      }),
    )
    .optional(),
  texto: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    await administrador("radar", "escribir");
    const datos = await cuerpo(request, importarSchema);

    const itemsAImportar = datos.items ? [...datos.items] : [];

    if (datos.texto && datos.texto.trim()) {
      const lineas = datos.texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      for (const linea of lineas) {
        // Soporta enlace solo o formato CSV: url, vistas, autor, titulo
        const partes = linea.split(",").map((p) => p.trim());
        const url = partes[0];
        if (url && (url.startsWith("http://") || url.startsWith("https://"))) {
          const vistas = partes[1] && !isNaN(Number(partes[1])) ? Number(partes[1]) : undefined;
          const autor = partes[2] || undefined;
          const titulo = partes[3] || undefined;
          itemsAImportar.push({
            url,
            vistas,
            autor,
            titulo,
          });
        }
      }
    }

    if (!itemsAImportar.length) {
      return NextResponse.json(
        { error: "No se proporcionaron enlaces o datos válidos para importar." },
        { status: 400 },
      );
    }

    const guardados = importarVideosManual(
      itemsAImportar.map((item) => ({
        ...item,
        nichoId: datos.nichoId,
      })),
    );

    return NextResponse.json({ importados: guardados.length, videos: guardados });
  } catch (error) {
    return errorApi(error);
  }
}
