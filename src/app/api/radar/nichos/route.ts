import { NextResponse } from "next/server";
import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import {
  actualizarNicho,
  crearNicho,
  eliminarNicho,
  listarNichos,
} from "@/lib/radar/almacen";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const crearSchema = z.object({
  nombre: z.string().trim().min(2).max(100),
  palabrasClave: z.array(z.string().trim().min(1).max(50)).default([]),
  idioma: z.string().max(10).default("es"),
  region: z.string().max(10).default("SV"),
  ventanaDias: z.number().int().min(1).max(90).default(7),
  activo: z.boolean().default(true),
});

const actualizarSchema = z.object({
  id: z.string().uuid(),
  nombre: z.string().trim().min(2).max(100).optional(),
  palabrasClave: z.array(z.string().trim().min(1).max(50)).optional(),
  idioma: z.string().max(10).optional(),
  region: z.string().max(10).optional(),
  ventanaDias: z.number().int().min(1).max(90).optional(),
  activo: z.boolean().optional(),
});

const eliminarSchema = z.object({
  id: z.string().uuid(),
});

export async function GET() {
  try {
    await administrador("radar");
    const nichos = listarNichos();
    return NextResponse.json({ nichos });
  } catch (error) {
    return errorApi(error);
  }
}

export async function POST(request: Request) {
  try {
    await administrador("radar", "escribir");
    const datos = await cuerpo(request, crearSchema);
    const nicho = crearNicho(datos);
    return NextResponse.json({ nicho }, { status: 201 });
  } catch (error) {
    return errorApi(error);
  }
}

export async function PATCH(request: Request) {
  try {
    await administrador("radar", "escribir");
    const { id, ...datos } = await cuerpo(request, actualizarSchema);
    const nicho = actualizarNicho(id, datos);
    return NextResponse.json({ nicho });
  } catch (error) {
    return errorApi(error);
  }
}

export async function DELETE(request: Request) {
  try {
    await administrador("radar", "escribir");
    const { id } = await cuerpo(request, eliminarSchema);
    eliminarNicho(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorApi(error);
  }
}
