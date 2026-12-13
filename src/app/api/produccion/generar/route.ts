import { administrador } from "@/lib/granjas/api";
import { z } from "zod";
import { apiError } from "@/lib/http";
import { WorkflowError } from "@/lib/workflow";
import { leerProduccion } from "@/lib/produccion/almacen";
import { reservarGeneracion, guardarEntrega, registrarFallo } from "@/lib/produccion/generacion";
import { apiReady, generateText } from "@/lib/produccion/text-generation";
import { diagnosticoReciente } from "@/lib/produccion/ia-local";

import { YoutubeConnectionRequired, buscarViralesConectado, entregaVirales, leerPedidoViral } from "@/lib/produccion/virales-youtube";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;
const peticionSchema = z.object({
  id: z.string().uuid(),
  revision: z.number().int(),
  confirmar: z.literal(true),
  /** «Videos virales»: la cuenta de YouTube elegida (si no, la compartida principal). */
  conexionId: z.string().uuid().optional(),
});
const globales = globalThis as typeof globalThis & { produccionEnCurso?: boolean };
export async function POST(request: Request) {
  let adquirido = false;
  try {
    const { equipo } = await administrador("encargos", "escribir");
    const texto = await request.text();
    if (Buffer.byteLength(texto) > 1000) throw new WorkflowError("Petición demasiado grande.", 413);
    const leido = peticionSchema.safeParse(JSON.parse(texto));
    if (!leido.success)
      throw new WorkflowError("Confirma el envío del encargo a la IA asignada.", 422);
    if (globales.produccionEnCurso)
      throw new WorkflowError("Ya hay una generación en curso. Espera su resultado.", 409);
    globales.produccionEnCurso = true;
    adquirido = true;
    const encargo = (await leerProduccion()).encargos.find((e) => e.id === leido.data.id);
    if (!encargo) throw new WorkflowError("Encargo no encontrado.", 404);
    // «Videos virales» no usa IA ni intentos: consulta la API de YouTube con la cuenta conectada.
    if (encargo.agente === "virales") {
      const pedido = leerPedidoViral(encargo.encargo);
      let videos;
      try {
        videos = await buscarViralesConectado(pedido, equipo, leido.data.conexionId);
      } catch (error) {
        if (error instanceof YoutubeConnectionRequired) throw error;
        await registrarFallo(encargo.id, error instanceof WorkflowError ? error.message : "YouTube devolvió una respuesta inesperada.", "youtube").catch(() => undefined);
        throw error instanceof WorkflowError ? error : new WorkflowError("YouTube devolvió una respuesta inesperada.", 502);
      }
      const { texto: resultado, fuentes } = entregaVirales(pedido, videos);
      return Response.json(
        await guardarEntrega(encargo, { texto: resultado, busquedaHtml: "" }, { origen: "youtube", fuentes, videos }),
      );
    }
    if (encargo.proveedor !== "astra" && encargo.proveedor !== "claude") {
      if (!(encargo.proveedor === "auto" ? (["gemini","anthropic","openai"] as const).some(apiReady) : apiReady(encargo.proveedor)))
        throw new WorkflowError(
          "Configura y habilita la API elegida en el servidor de Ezra.",
          503,
        );
    } else {
      // Antes de gastar un intento: programa, opciones de seguridad y sesión comprobados (no solo el ejecutable).
      const diag = await diagnosticoReciente(encargo.proveedor, 60_000);
      if (diag.estado === "no_instalado")
        throw new WorkflowError(
          "No se encontró la herramienta local. Puedes copiar el encargo a tu sesión de IA.",
          503,
        );
      if (diag.estado === "sesion_pendiente" || diag.estado === "incompatible")
        throw new WorkflowError(diag.detalle, 503);
    }
    const reservado = await reservarGeneracion(encargo.id, leido.data.revision);
    let entrega;
    try {
      entrega = await generateText(reservado);
    } catch (error) {
      // El intento ya contó: queda en el historial qué falló; el resultado anterior se conserva.
      await registrarFallo(
        reservado.id,
        error instanceof WorkflowError ? error.message : "La IA no entregó un resultado.",
        reservado.proveedor,
      ).catch(() => undefined);
      throw error instanceof WorkflowError ? error : new WorkflowError("La IA no entregó un resultado.", 502);
    }
    return Response.json(await guardarEntrega(reservado, entrega, {origen: entrega.provider}));
  } catch (error) {
    return apiError(
      error instanceof SyntaxError ? new WorkflowError("JSON inválido.", 400) : error,
    );
  } finally {
    if (adquirido) globales.produccionEnCurso = false;
  }
}
