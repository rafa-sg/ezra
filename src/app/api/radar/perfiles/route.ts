import { NextResponse } from "next/server";
import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import {
  eliminarPerfil,
  guardarPerfil,
  listarPerfiles,
} from "@/lib/radar/almacen";
import { plataformasRadar } from "@/lib/radar/modelo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const guardarSchema = z.object({
  id: z.string().uuid().optional(),
  nichoId: z.string().uuid().nullable().optional(),
  plataforma: z.enum(plataformasRadar),
  handle: z.string().trim().min(1).max(100),
  nombre: z.string().trim().max(100).optional(),
  canalId: z.string().trim().max(100).nullable().optional(),
  promedioVistas: z.number().nonnegative().optional(),
  medianaVistas: z.number().nonnegative().optional(),
  prioridad: z.number().int().min(1).max(5).default(1),
  activo: z.boolean().default(true),
  notas: z.string().max(1000).default(""),
});

const eliminarSchema = z.object({
  id: z.string().uuid(),
});

export async function GET(request: Request) {
  try {
    await administrador("radar");
    const { searchParams } = new URL(request.url);
    const nichoId = searchParams.get("nichoId") || undefined;
    const perfiles = listarPerfiles(nichoId);
    return NextResponse.json({ perfiles });
  } catch (error) {
    return errorApi(error);
  }
}

export async function POST(request: Request) {
  try {
    await administrador("radar", "escribir");
    const datos = await cuerpo(request, guardarSchema);
    const perfil = guardarPerfil(datos);
    return NextResponse.json({ perfil }, { status: 201 });
  } catch (error) {
    return errorApi(error);
  }
}

export async function DELETE(request: Request) {
  try {
    await administrador("radar", "escribir");
    const { id } = await cuerpo(request, eliminarSchema);
    eliminarPerfil(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorApi(error);
  }
}
