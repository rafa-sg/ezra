import type { Granja, Grafo, Nodo, TipoNodo } from "@/lib/granjas/modelo";
import type { Ejecucion, Paso } from "@/lib/granjas/ejecucion";
import type { Artefacto } from "@/lib/granjas/almacen";
import type { Conexion } from "@/lib/granjas/conexiones";
import type { ContenidoPieza } from "@/lib/granjas/pieza";
import type { Agente } from "@/lib/produccion/modelo";
import type { EstadoPresupuesto, GastoGranja } from "@/lib/granjas/consumo";
import type { ClipVista } from "./clips-revision";
import { readRequest } from "@/lib/read-request";

export type MedioResumen = {
  id: string;
  mime: string;
  nombre: string;
  ancho: number | null;
  alto: number | null;
  duracion: number | null;
  licencia: string;
  generado: boolean;
  bytes: number;
  origen?: string;
  /** Origen declarado (granja Clips): tuyo o con permiso del autor. */
  permiso?: { tipo: "propio" | "autorizado"; autor: string; constancia: string } | null;
};
export type Resumen = {
  granjas: Granja[];
  recetas: { clave: string; nombre: string; objetivo: string; formato: string; pasos: number }[];
  encargos: { id: string; titulo: string; agente: Agente; version: number; estado: string; origen: string }[];
  medios: MedioResumen[];
  ia: { astra: boolean; claude: boolean; gemini: boolean };
  especialistas: Agente[];
  presupuesto: EstadoPresupuesto;
  /** Gasto de IA por granja (tokens y llamadas de Gemini, Claude y Astra). */
  consumo?: Record<string, GastoGranja>;
};
export type Recibo = {
  id: string;
  canal: "instagram" | "facebook" | "tiktok" | "youtube" | "spotmi";
  cuenta: string;
  estado: string;
  remotoId: string | null;
  enlace: string | null;
  error: string;
  creado: string;
  actualizado: string;
};
export type VistaPieza = {
  pieza: { id: string; version: number; hash: string; contenido: ContenidoPieza; creado: string; actualizado: string };
  aprobada: boolean;
  medios: (MedioResumen & { sha256: string })[];
  recibos: Recibo[];
  versiones: { version: number; hash: string; creado: string }[];
};
export type Detalle = {
  granja: Granja;
  ejecuciones: Omit<Ejecucion, "instantanea">[];
  ultima: (Ejecucion & { pasos: Paso[] }) | null;
  artefactos: Artefacto[];
  aprobaciones: { pasoId: string; vigente: boolean }[];
  faltantes: Record<string, string[]>;
  piezas: VistaPieza[];
  /** Granja Clips: los clips de la última ejecución con su decisión. */
  clips: ClipVista[];
  resumenEventos: {
    verificado: boolean;
    nuevos: number;
    actualizados: number;
    duplicados: number;
    fuentesSumadas: number;
    descartados: number;
    conImagen: number;
    tokens: number;
    llamadas: number;
    errores: number;
    costo: number | null;
  } | null;
  ahora: string;
};
export type ConexionesRespuesta = {
  conexiones: Conexion[];
  canales: ReturnType<typeof import("@/lib/granjas/conexiones").estadoCanales>;
  guias: import("@/lib/granjas/guias-redes").GuiaRed[];
  rol: "propietario" | "socio" | "invitado";
  claveTokens: boolean;
  redireccionBase: string;
  versionGraph: string;
};
export type { Granja, Grafo, Nodo, Paso, Artefacto, Conexion, TipoNodo, ContenidoPieza };

export async function pedir<T>(ruta: string, cuerpo?: object, options?: { signal?: AbortSignal }): Promise<T> {
  if (!cuerpo) return readRequest(ruta, async (respuesta) => {
    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) throw new Error(datos.error || `Error ${respuesta.status}`);
    return datos as T;
  }, options);
  const respuesta = await fetch(ruta, { ...options, ...(cuerpo ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) } : { cache: "no-store" }) });
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new Error(datos.error || `Error ${respuesta.status}`);
  return datos as T;
}
/*
 * Resumen de granjas compartido entre la Oficina y Almacenamiento. Las dos pedían lo mismo al abrir y
 * mostraban «Abriendo…» cada vez. Ahora:
 * - una sola lectura en curso para todos (sin abortarla si un componente se desmonta);
 * - la última respuesta se dibuja al instante y siempre se vuelve a leer al montar (no se confía en ella
 *   para decidir nada: los permisos y cada mutación los vuelve a comprobar el servidor);
 * - el menú lateral la precarga al pasar el cursor o enfocar la sección.
 * Vive solo en la memoria de la pestaña; recargar la página la borra.
 */
let resumenGranjas: { valor: Resumen; en: number } | null = null;
let resumenEnCurso: Promise<Resumen> | null = null;

export function resumenGranjasGuardado(): Resumen | null {
  return resumenGranjas?.valor ?? null;
}

export function leerResumenGranjas(): Promise<Resumen> {
  if (resumenEnCurso) return resumenEnCurso;
  const lectura = pedir<Resumen>("/api/granjas")
    .then((valor) => {
      resumenGranjas = { valor, en: Date.now() };
      return valor;
    })
    .finally(() => {
      if (resumenEnCurso === lectura) resumenEnCurso = null;
    });
  resumenEnCurso = lectura;
  return lectura;
}

/** Precarga sin esperar ni mostrar errores; no repite si la última lectura tiene menos de 5 s. */
export function precargarResumenGranjas() {
  if (resumenGranjas && Date.now() - resumenGranjas.en < 5_000) return;
  void leerResumenGranjas().catch(() => {});
}

export const nodoNuevo = (tipo: TipoNodo, posicion: { x: number; y: number }, agente: Agente | null = null, titulo = ""): Nodo => ({
  id: crypto.randomUUID(),
  tipo,
  agente: tipo === "agente" ? (agente ?? "cazador") : null,
  titulo: titulo || (tipo === "agente" ? "Nuevo agente" : tipo === "medios" ? "Medios autorizados" : tipo === "render" ? "Render vertical" : tipo === "revision" ? "Tu revisión" : "Publicar"),
  instrucciones: "",
  proveedor: "manual",
  fuentes: [],
  encargoId: null,
  medios: [],
  canales: tipo === "publicacion" ? ["spotmi"] : [],
  segundosPorImagen: 4,
  posicion,
});
