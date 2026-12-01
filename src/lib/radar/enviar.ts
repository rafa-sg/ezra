import { WorkflowError } from "../workflow";
import { actualizarGranja, crearDesdeReceta, leerGranja, listarGranjas } from "../granjas/almacen";
import { iniciarEjecucion } from "../granjas/ejecucion";
import { leerMedio } from "../granjas/medios";

export const canalesVersionPropia = ["tiktok", "instagram", "youtube", "facebook"] as const;
export type CanalVersionPropia = (typeof canalesVersionPropia)[number];

/** La granja «Versiones propias» activa; si no existe, se crea desde su receta. */
export function granjaVersionesPropias() {
  const existente = listarGranjas().find((g) => g.receta === "version_propia" && g.estado === "activa");
  return existente ?? crearDesdeReceta("version_propia");
}

/**
 * Manda un video del Laboratorio a revisión: pone el video, el texto y los destinos en la granja
 * «Versiones propias» y la ejecuta. Se detiene en «Tu revisión»: nada se publica sin tu aprobación.
 */
export function enviarVersionPropia(datos: {
  medioId: string;
  texto: string;
  canales: CanalVersionPropia[];
  usuario: string;
}) {
  const medio = leerMedio(datos.medioId);
  if (!medio.mime.startsWith("video/")) throw new WorkflowError("Solo se puede enviar un video.", 422);
  const texto = datos.texto.trim();
  if (!texto) throw new WorkflowError("Escribe el texto de la publicación.", 422);
  if (!datos.canales.length) throw new WorkflowError("Elige al menos una red.", 422);

  const granja = granjaVersionesPropias();
  const nodos = granja.grafo.nodos.map((n) => {
    if (n.tipo === "medios") return { ...n, medios: [medio.id] };
    if (n.tipo === "agente" && n.agente === "descripcion") return { ...n, instrucciones: texto };
    if (n.tipo === "publicacion") return { ...n, canales: [...datos.canales] };
    return n;
  });
  const actualizada = actualizarGranja(granja.id, granja.revision, { grafo: { ...granja.grafo, nodos } });
  const ejecucion = iniciarEjecucion(actualizada.id, {
    confirmarIA: false,
    usuario: datos.usuario,
    encargos: new Map(),
    origen: "manual",
  });
  return { granja: leerGranja(actualizada.id), ejecucion };
}
