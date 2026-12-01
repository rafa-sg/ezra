import { NextResponse } from "next/server";
import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import {
  crearFamilia,
  crearNuevaVersion,
  listarFamilias,
  listarVersiones,
} from "@/lib/radar/almacen";
import { modelosOrigen, tiposPrompt } from "@/lib/radar/modelo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const crearFamiliaSchema = z.object({
  accion: z.literal("crear_familia"),
  nombre: z.string().trim().min(2).max(100),
  tipo: z.enum(tiposPrompt),
  nichoId: z.string().uuid().nullable().optional(),
  descripcion: z.string().max(500).default(""),
  promptInicial: z.string().trim().min(10).max(24000).optional(),
});

const crearVersionSchema = z.object({
  accion: z.literal("crear_version"),
  familiaId: z.string().uuid(),
  textoPrompt: z.string().trim().min(10).max(24000),
  cambios: z.string().max(2000).default(""),
  hipotesis: z.string().max(2000).default(""),
  modeloOrigen: z.enum(modelosOrigen).default("manual"),
  patronesDetectados: z.record(z.string(), z.unknown()).optional(),
});

const accionSchema = z.discriminatedUnion("accion", [
  crearFamiliaSchema,
  crearVersionSchema,
]);

export async function GET(request: Request) {
  try {
    await administrador("laboratorio");
    const { searchParams } = new URL(request.url);
    const nichoId = searchParams.get("nichoId") || undefined;
    const familiaId = searchParams.get("familiaId") || undefined;

    if (familiaId) {
      const versiones = listarVersiones(familiaId);
      return NextResponse.json({ versiones });
    }

    const familias = listarFamilias(nichoId);
    // Incluir la versión vigente o última de cada familia
    const familiasConVersiones = familias.map((f) => {
      const versiones = listarVersiones(f.id);
      return {
        ...f,
        versiones,
        ultimaVersion: versiones[0] ?? null,
      };
    });

    return NextResponse.json({ familias: familiasConVersiones });
  } catch (error) {
    return errorApi(error);
  }
}

export async function POST(request: Request) {
  try {
    await administrador("laboratorio", "escribir");
    const datos = await cuerpo(request, accionSchema);

    if (datos.accion === "crear_familia") {
      const resultado = crearFamilia(datos);
      return NextResponse.json(resultado, { status: 201 });
    }

    if (datos.accion === "crear_version") {
      const version = crearNuevaVersion(datos);
      return NextResponse.json({ version }, { status: 201 });
    }

    return NextResponse.json({ error: "Acción no reconocida" }, { status: 400 });
  } catch (error) {
    return errorApi(error);
  }
}
