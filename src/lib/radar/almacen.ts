import { randomUUID } from "node:crypto";
import { ahoraIso, auditar, base, json, transaccion } from "../granjas/db";
import { calcularMetricasEmergentes } from "./emergentes";
import {
  nichoSchema,
  perfilRadarSchema,
  promptFamiliaSchema,
  promptVersionSchema,
  videoRadarSchema,
  type NichoRadar,
  type PerfilRadar,
  type PromptExperimento,
  type PromptFamilia,
  type PromptVersion,
  type VideoRadar,
} from "./modelo";

type Fila = Record<string, unknown>;

function filaANicho(f: Fila): NichoRadar {
  return nichoSchema.parse({
    id: f.id,
    nombre: f.nombre,
    palabrasClave: json(String(f.palabras_clave ?? "[]"), []),
    idioma: f.idioma ?? "es",
    region: f.region ?? "SV",
    ventanaDias: Number(f.ventana_dias ?? 7),
    activo: Boolean(f.activo),
    creado: String(f.creado),
    actualizado: String(f.actualizado),
  });
}

function filaAPerfil(f: Fila): PerfilRadar {
  return perfilRadarSchema.parse({
    id: f.id,
    nichoId: f.nicho_id ? String(f.nicho_id) : null,
    plataforma: f.plataforma,
    handle: f.handle,
    nombre: f.nombre ?? "",
    canalId: f.canal_id ? String(f.canal_id) : null,
    promedioVistas: Number(f.promedio_vistas ?? 0),
    medianaVistas: Number(f.mediana_vistas ?? 0),
    prioridad: Number(f.prioridad ?? 1),
    activo: Boolean(f.activo),
    notas: String(f.notas ?? ""),
    ultimoRastreo: f.ultimo_rastreo ? String(f.ultimo_rastreo) : null,
    creado: String(f.creado),
    actualizado: String(f.actualizado),
  });
}

function filaAVideo(f: Fila): VideoRadar {
  return videoRadarSchema.parse({
    id: f.id,
    nichoId: f.nicho_id ? String(f.nicho_id) : null,
    perfilId: f.perfil_id ? String(f.perfil_id) : null,
    plataforma: f.plataforma,
    externoId: f.externo_id,
    url: f.url,
    autor: f.autor ?? "",
    titulo: f.titulo ?? "",
    miniatura: f.miniatura ?? "",
    duracion: f.duracion !== null && f.duracion !== undefined ? Number(f.duracion) : null,
    publicado: String(f.publicado),
    vistas: Number(f.vistas ?? 0),
    likes: Number(f.likes ?? 0),
    comentarios: Number(f.comentarios ?? 0),
    vistasHora: Number(f.vistas_hora ?? 0),
    vistasDia: Number(f.vistas_dia ?? 0),
    scoreEmergente: Number(f.score_emergente ?? 0),
    ratioDespegue: Number(f.ratio_despegue ?? 1.0),
    clasificacion: f.clasificacion ?? "normal",
    origenCaptura: f.origen_captura ?? "importacion_manual",
    expira: f.expira ? String(f.expira) : null,
    creado: String(f.creado),
    actualizado: String(f.actualizado),
  });
}

function filaAFamilia(f: Fila): PromptFamilia {
  return promptFamiliaSchema.parse({
    id: f.id,
    nichoId: f.nicho_id ? String(f.nicho_id) : null,
    nombre: f.nombre,
    tipo: f.tipo,
    descripcion: f.descripcion ?? "",
    versionVigente: Number(f.version_vigente ?? 1),
    creado: String(f.creado),
    actualizado: String(f.actualizado),
  });
}

function filaAVersion(f: Fila): PromptVersion {
  return promptVersionSchema.parse({
    id: f.id,
    familiaId: String(f.familia_id),
    version: Number(f.version),
    textoPrompt: String(f.texto_prompt),
    cambios: String(f.cambios ?? ""),
    hipotesis: String(f.hipotesis ?? ""),
    modeloOrigen: f.modelo_origen ?? "manual",
    patronesDetectados: json(String(f.patrones_detectados ?? "{}"), {}),
    creado: String(f.creado),
  });
}

function filaAExperimento(f: Fila): PromptExperimento {
  return {
    id: String(f.id),
    versionId: String(f.version_id),
    videoUrl: String(f.video_url ?? ""),
    medioId: f.medio_id ? String(f.medio_id) : null,
    calificacion: (f.calificacion as PromptExperimento["calificacion"]) ?? "pendiente",
    vistas: f.vistas !== null && f.vistas !== undefined ? Number(f.vistas) : null,
    retencionPorcentaje:
      f.retencion_porcentaje !== null && f.retencion_porcentaje !== undefined
        ? Number(f.retencion_porcentaje)
        : null,
    likes: f.likes !== null && f.likes !== undefined ? Number(f.likes) : null,
    comentarios: f.comentarios !== null && f.comentarios !== undefined ? Number(f.comentarios) : null,
    aprendizajes: String(f.aprendizajes ?? ""),
    creado: String(f.creado),
    actualizado: String(f.actualizado),
  };
}

/* ── Nichos ── */
export function listarNichos(): NichoRadar[] {
  const filas = base().prepare("select * from radar_nichos order by creado desc").all() as Fila[];
  return filas.map(filaANicho);
}

export function leerNicho(id: string): NichoRadar | null {
  const f = base().prepare("select * from radar_nichos where id = ?").get(id) as Fila | undefined;
  return f ? filaANicho(f) : null;
}

export function crearNicho(datos: {
  nombre: string;
  palabrasClave?: string[];
  idioma?: string;
  region?: string;
  ventanaDias?: number;
  activo?: boolean;
}): NichoRadar {
  const id = randomUUID();
  const ahora = ahoraIso();
  const palabras = JSON.stringify(datos.palabrasClave ?? []);
  base()
    .prepare(
      `insert into radar_nichos (id, nombre, palabras_clave, idioma, region, ventana_dias, activo, creado, actualizado)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      datos.nombre.trim(),
      palabras,
      datos.idioma ?? "es",
      datos.region ?? "SV",
      datos.ventanaDias ?? 7,
      datos.activo ?? true ? 1 : 0,
      ahora,
      ahora,
    );
  auditar("radar.nicho.crear", id, { nombre: datos.nombre });
  return leerNicho(id)!;
}

export function actualizarNicho(
  id: string,
  cambios: {
    nombre?: string;
    palabrasClave?: string[];
    idioma?: string;
    region?: string;
    ventanaDias?: number;
    activo?: boolean;
  },
): NichoRadar {
  const actual = leerNicho(id);
  if (!actual) throw new Error("Nicho no encontrado.");
  const ahora = ahoraIso();
  const nombre = cambios.nombre !== undefined ? cambios.nombre.trim() : actual.nombre;
  const palabras =
    cambios.palabrasClave !== undefined ? JSON.stringify(cambios.palabrasClave) : JSON.stringify(actual.palabrasClave);
  const idioma = cambios.idioma !== undefined ? cambios.idioma : actual.idioma;
  const region = cambios.region !== undefined ? cambios.region : actual.region;
  const ventanaDias = cambios.ventanaDias !== undefined ? cambios.ventanaDias : actual.ventanaDias;
  const activo = cambios.activo !== undefined ? (cambios.activo ? 1 : 0) : actual.activo ? 1 : 0;

  base()
    .prepare(
      `update radar_nichos
       set nombre = ?, palabras_clave = ?, idioma = ?, region = ?, ventana_dias = ?, activo = ?, actualizado = ?
       where id = ?`,
    )
    .run(nombre, palabras, idioma, region, ventanaDias, activo, ahora, id);
  auditar("radar.nicho.actualizar", id);
  return leerNicho(id)!;
}

export function eliminarNicho(id: string): void {
  transaccion((db) => {
    db.prepare("delete from radar_nichos where id = ?").run(id);
  });
  auditar("radar.nicho.eliminar", id);
}

/* ── Perfiles ── */
export function listarPerfiles(nichoId?: string): PerfilRadar[] {
  let consulta = "select * from radar_perfiles";
  const params: (string | number | null)[] = [];
  if (nichoId) {
    consulta += " where nicho_id = ?";
    params.push(nichoId);
  }
  consulta += " order by prioridad desc, creado desc";
  const filas = base().prepare(consulta).all(...params) as Fila[];
  return filas.map(filaAPerfil);
}

export function leerPerfil(id: string): PerfilRadar | null {
  const f = base().prepare("select * from radar_perfiles where id = ?").get(id) as Fila | undefined;
  return f ? filaAPerfil(f) : null;
}

export function guardarPerfil(datos: {
  id?: string;
  nichoId?: string | null;
  plataforma: "youtube" | "tiktok" | "instagram" | "facebook";
  handle: string;
  nombre?: string;
  canalId?: string | null;
  promedioVistas?: number;
  medianaVistas?: number;
  prioridad?: number;
  activo?: boolean;
  notas?: string;
}): PerfilRadar {
  const id = datos.id ?? randomUUID();
  const ahora = ahoraIso();
  const existente = base()
    .prepare("select id from radar_perfiles where plataforma = ? and handle = ?")
    .get(datos.plataforma, datos.handle) as { id: string } | undefined;

  const perfilId = existente?.id ?? id;

  base()
    .prepare(
      `insert into radar_perfiles (id, nicho_id, plataforma, handle, nombre, canal_id, promedio_vistas, mediana_vistas, prioridad, activo, notas, creado, actualizado)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict (plataforma, handle) do update set
         nicho_id = coalesce(excluded.nicho_id, radar_perfiles.nicho_id),
         nombre = case when excluded.nombre <> '' then excluded.nombre else radar_perfiles.nombre end,
         canal_id = coalesce(excluded.canal_id, radar_perfiles.canal_id),
         promedio_vistas = case when excluded.promedio_vistas > 0 then excluded.promedio_vistas else radar_perfiles.promedio_vistas end,
         mediana_vistas = case when excluded.mediana_vistas > 0 then excluded.mediana_vistas else radar_perfiles.mediana_vistas end,
         prioridad = excluded.prioridad,
         activo = excluded.activo,
         notas = case when excluded.notas <> '' then excluded.notas else radar_perfiles.notas end,
         actualizado = excluded.actualizado`,
    )
    .run(
      perfilId,
      datos.nichoId ?? null,
      datos.plataforma,
      datos.handle.trim(),
      datos.nombre?.trim() ?? "",
      datos.canalId ?? null,
      datos.promedioVistas ?? 0,
      datos.medianaVistas ?? 0,
      datos.prioridad ?? 1,
      datos.activo ?? true ? 1 : 0,
      datos.notas ?? "",
      ahora,
      ahora,
    );
  auditar("radar.perfil.guardar", perfilId, { plataforma: datos.plataforma, handle: datos.handle });
  return leerPerfil(perfilId)!;
}

export function eliminarPerfil(id: string): void {
  base().prepare("delete from radar_perfiles where id = ?").run(id);
  auditar("radar.perfil.eliminar", id);
}

/* ── Videos ── */
export function listarVideos(filtros: {
  nichoId?: string | null;
  plataforma?: string | null;
  clasificacion?: string | null;
  limite?: number;
} = {}): VideoRadar[] {
  let sql = "select * from radar_videos where 1=1";
  const params: (string | number | null)[] = [];
  if (filtros.nichoId) {
    sql += " and nicho_id = ?";
    params.push(filtros.nichoId);
  }
  if (filtros.plataforma && filtros.plataforma !== "todas") {
    sql += " and plataforma = ?";
    params.push(filtros.plataforma);
  }
  if (filtros.clasificacion && filtros.clasificacion !== "todas") {
    sql += " and clasificacion = ?";
    params.push(filtros.clasificacion);
  }
  sql += " order by score_emergente desc, vistas desc limit ?";
  params.push(filtros.limite ?? 100);

  const filas = base().prepare(sql).all(...params) as Fila[];
  return filas.map(filaAVideo);
}

export function leerVideoRadar(id: string): VideoRadar | null {
  const f = base().prepare("select * from radar_videos where id = ?").get(id) as Fila | undefined;
  return f ? filaAVideo(f) : null;
}

export function guardarVideoRadar(
  datos: {
    id?: string;
    nichoId?: string | null;
    perfilId?: string | null;
    plataforma: "youtube" | "tiktok" | "instagram" | "facebook";
    externoId: string;
    url: string;
    autor?: string;
    titulo?: string;
    miniatura?: string;
    duracion?: number | null;
    publicado: string;
    vistas: number;
    likes?: number;
    comentarios?: number;
    origenCaptura?: "api_youtube" | "instagram_discovery" | "importacion_manual" | "n8n_webhook" | "otro";
    expira?: string | null;
  },
  baseline?: { promedioVistas?: number; medianaVistas?: number } | null,
  ahora = new Date(),
): VideoRadar {
  const metricas = calcularMetricasEmergentes(
    {
      publicado: datos.publicado,
      vistas: datos.vistas,
      likes: datos.likes,
      comentarios: datos.comentarios,
    },
    baseline,
    ahora,
  );

  const id = datos.id ?? randomUUID();
  const ahoraStr = ahora.toISOString();

  base()
    .prepare(
      `insert into radar_videos (
        id, nicho_id, perfil_id, plataforma, externo_id, url, autor, titulo, miniatura, duracion,
        publicado, vistas, likes, comentarios, vistas_hora, vistas_dia, score_emergente, ratio_despegue,
        clasificacion, origen_captura, expira, creado, actualizado
      ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      on conflict (plataforma, externo_id) do update set
        nicho_id = coalesce(excluded.nicho_id, radar_videos.nicho_id),
        perfil_id = coalesce(excluded.perfil_id, radar_videos.perfil_id),
        url = excluded.url,
        autor = case when excluded.autor <> '' then excluded.autor else radar_videos.autor end,
        titulo = case when excluded.titulo <> '' then excluded.titulo else radar_videos.titulo end,
        miniatura = case when excluded.miniatura <> '' then excluded.miniatura else radar_videos.miniatura end,
        duracion = coalesce(excluded.duracion, radar_videos.duracion),
        vistas = excluded.vistas,
        likes = excluded.likes,
        comentarios = excluded.comentarios,
        vistas_hora = excluded.vistas_hora,
        vistas_dia = excluded.vistas_dia,
        score_emergente = excluded.score_emergente,
        ratio_despegue = excluded.ratio_despegue,
        clasificacion = excluded.clasificacion,
        expira = coalesce(excluded.expira, radar_videos.expira),
        actualizado = excluded.actualizado`,
    )
    .run(
      id,
      datos.nichoId ?? null,
      datos.perfilId ?? null,
      datos.plataforma,
      datos.externoId,
      datos.url,
      datos.autor ?? "",
      datos.titulo ?? "",
      datos.miniatura ?? "",
      datos.duracion ?? null,
      datos.publicado,
      datos.vistas,
      datos.likes ?? 0,
      datos.comentarios ?? 0,
      metricas.vistasHora,
      metricas.vistasDia,
      metricas.scoreEmergente,
      metricas.ratioDespegue,
      metricas.clasificacion,
      datos.origenCaptura ?? "importacion_manual",
      datos.expira ?? null,
      ahoraStr,
      ahoraStr,
    );

  const f = base()
    .prepare("select * from radar_videos where plataforma = ? and externo_id = ?")
    .get(datos.plataforma, datos.externoId) as Fila;
  return filaAVideo(f);
}

/** Purgar videos ajenos con política de 30 días (como en YouTube Data API) */
export function purgarVideosCaducados(ahora = new Date()): number {
  const limite = ahora.toISOString();
  const res = base().prepare("delete from radar_videos where expira is not null and expira < ?").run(limite);
  if (res.changes > 0) {
    auditar("radar.videos.purgar", "radar_videos", { eliminados: res.changes });
  }
  return Number(res.changes);
}

/**
 * Importación manual rápida: URLs, CSV o JSON.
 */
export function importarVideosManual(
  items: {
    url: string;
    titulo?: string;
    autor?: string;
    plataforma?: "youtube" | "tiktok" | "instagram" | "facebook";
    vistas?: number;
    likes?: number;
    comentarios?: number;
    publicado?: string;
    nichoId?: string | null;
  }[],
  ahora = new Date(),
): VideoRadar[] {
  const guardados: VideoRadar[] = [];
  transaccion(() => {
    for (const item of items) {
      if (!item.url || !item.url.startsWith("http")) continue;
      // Deducir plataforma y externoId de la URL si no viene dada
      let plataforma = item.plataforma;
      let externoId = "";

      if (/youtube\.com\/watch\?v=([\w-]{11})|youtu\.be\/([\w-]{11})|youtube\.com\/shorts\/([\w-]{11})/i.test(item.url)) {
        plataforma = "youtube";
        const m = item.url.match(/watch\?v=([\w-]{11})|youtu\.be\/([\w-]{11})|shorts\/([\w-]{11})/i);
        externoId = m?.[1] || m?.[2] || m?.[3] || "";
      } else if (/tiktok\.com\/@([^/]+)\/video\/(\d+)/i.test(item.url)) {
        plataforma = "tiktok";
        const m = item.url.match(/video\/(\d+)/i);
        externoId = m?.[1] || "";
      } else if (/instagram\.com\/(?:p|reel)\/([^/?#&]+)/i.test(item.url)) {
        plataforma = "instagram";
        const m = item.url.match(/(?:p|reel)\/([^/?#&]+)/i);
        externoId = m?.[1] || "";
      } else if (/facebook\.com/i.test(item.url)) {
        plataforma = "facebook";
        externoId = encodeURIComponent(item.url.slice(-40));
      } else {
        plataforma = plataforma ?? "tiktok";
        externoId = encodeURIComponent(item.url.slice(-40));
      }

      if (!externoId) externoId = randomUUID().slice(0, 12);

      const v = guardarVideoRadar(
        {
          plataforma,
          externoId,
          url: item.url,
          autor: item.autor ?? "",
          titulo: item.titulo ?? item.url,
          vistas: item.vistas ?? 1000,
          likes: item.likes ?? 0,
          comentarios: item.comentarios ?? 0,
          publicado: item.publicado ?? ahora.toISOString(),
          nichoId: item.nichoId ?? null,
          origenCaptura: "importacion_manual",
        },
        null,
        ahora,
      );
      guardados.push(v);
    }
  });
  return guardados;
}

/* ── Laboratorio de Prompts: Familias, Versiones, Experimentos ── */
export function listarFamilias(nichoId?: string): PromptFamilia[] {
  let sql = "select * from prompt_familias";
  const params: (string | number | null)[] = [];
  if (nichoId) {
    sql += " where nicho_id = ?";
    params.push(nichoId);
  }
  sql += " order by creado desc";
  const filas = base().prepare(sql).all(...params) as Fila[];
  return filas.map(filaAFamilia);
}

export function leerFamilia(id: string): PromptFamilia | null {
  const f = base().prepare("select * from prompt_familias where id = ?").get(id) as Fila | undefined;
  return f ? filaAFamilia(f) : null;
}

export function crearFamilia(datos: {
  nombre: string;
  tipo: PromptFamilia["tipo"];
  nichoId?: string | null;
  descripcion?: string;
  promptInicial?: string;
}): { familia: PromptFamilia; version: PromptVersion } {
  const familiaId = randomUUID();
  const versionId = randomUUID();
  const ahora = ahoraIso();

  return transaccion(() => {
    base()
      .prepare(
        `insert into prompt_familias (id, nicho_id, nombre, tipo, descripcion, version_vigente, creado, actualizado)
         values (?, ?, ?, ?, ?, 1, ?, ?)`,
      )
      .run(familiaId, datos.nichoId ?? null, datos.nombre.trim(), datos.tipo, datos.descripcion ?? "", ahora, ahora);

    const textoPrompt =
      datos.promptInicial && datos.promptInicial.trim().length >= 10
        ? datos.promptInicial.trim()
        : `# Prompt base: ${datos.nombre}\nCrea contenido vertical con un gancho en los primeros 3 segundos.`;

    base()
      .prepare(
        `insert into prompt_versiones (id, familia_id, version, texto_prompt, cambios, hipotesis, modelo_origen, creado)
         values (?, ?, 1, ?, 'Versión inicial', 'Base inicial', 'manual', ?)`,
      )
      .run(versionId, familiaId, textoPrompt, ahora);

    auditar("radar.prompt.crear", familiaId, { nombre: datos.nombre, tipo: datos.tipo });

    return {
      familia: leerFamilia(familiaId)!,
      version: leerVersion(versionId)!,
    };
  });
}

export function listarVersiones(familiaId: string): PromptVersion[] {
  const filas = base()
    .prepare("select * from prompt_versiones where familia_id = ? order by version desc")
    .all(familiaId) as Fila[];
  return filas.map(filaAVersion);
}

export function leerVersion(id: string): PromptVersion | null {
  const f = base().prepare("select * from prompt_versiones where id = ?").get(id) as Fila | undefined;
  return f ? filaAVersion(f) : null;
}

export function crearNuevaVersion(datos: {
  familiaId: string;
  textoPrompt: string;
  cambios?: string;
  hipotesis?: string;
  modeloOrigen?: PromptVersion["modeloOrigen"];
  patronesDetectados?: Record<string, unknown>;
}): PromptVersion {
  const familia = leerFamilia(datos.familiaId);
  if (!familia) throw new Error("Familia de prompts no encontrada.");

  return transaccion((db) => {
    const ult = db
      .prepare("select max(version) as maxv from prompt_versiones where familia_id = ?")
      .get(datos.familiaId) as { maxv: number | null };
    const siguienteVersion = (ult?.maxv ?? 0) + 1;
    const versionId = randomUUID();
    const ahora = ahoraIso();

    db.prepare(
      `insert into prompt_versiones (id, familia_id, version, texto_prompt, cambios, hipotesis, modelo_origen, patrones_detectados, creado)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      versionId,
      datos.familiaId,
      siguienteVersion,
      datos.textoPrompt.trim(),
      datos.cambios ?? "",
      datos.hipotesis ?? "",
      datos.modeloOrigen ?? "manual",
      JSON.stringify(datos.patronesDetectados ?? {}),
      ahora,
    );

    db.prepare("update prompt_familias set version_vigente = ?, actualizado = ? where id = ?").run(
      siguienteVersion,
      ahora,
      datos.familiaId,
    );

    auditar("radar.prompt_version.crear", versionId, {
      familiaId: datos.familiaId,
      version: siguienteVersion,
    });
    return leerVersion(versionId)!;
  });
}

export function listarExperimentos(versionId?: string): PromptExperimento[] {
  let sql = "select * from prompt_experimentos";
  const params: (string | number | null)[] = [];
  if (versionId) {
    sql += " where version_id = ?";
    params.push(versionId);
  }
  sql += " order by creado desc";
  const filas = base().prepare(sql).all(...params) as Fila[];
  return filas.map(filaAExperimento);
}

export function guardarExperimento(datos: {
  id?: string;
  versionId: string;
  videoUrl?: string;
  medioId?: string | null;
  calificacion: PromptExperimento["calificacion"];
  vistas?: number | null;
  retencionPorcentaje?: number | null;
  likes?: number | null;
  comentarios?: number | null;
  aprendizajes?: string;
}): PromptExperimento {
  const id = datos.id ?? randomUUID();
  const ahora = ahoraIso();

  base()
    .prepare(
      `insert into prompt_experimentos (id, version_id, video_url, medio_id, calificacion, vistas, retencion_porcentaje, likes, comentarios, aprendizajes, creado, actualizado)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict (id) do update set
         calificacion = excluded.calificacion,
         video_url = excluded.video_url,
         medio_id = excluded.medio_id,
         vistas = excluded.vistas,
         retencion_porcentaje = excluded.retencion_porcentaje,
         likes = excluded.likes,
         comentarios = excluded.comentarios,
         aprendizajes = excluded.aprendizajes,
         actualizado = excluded.actualizado`,
    )
    .run(
      id,
      datos.versionId,
      datos.videoUrl ?? "",
      datos.medioId ?? null,
      datos.calificacion,
      datos.vistas ?? null,
      datos.retencionPorcentaje ?? null,
      datos.likes ?? null,
      datos.comentarios ?? null,
      datos.aprendizajes ?? "",
      ahora,
      ahora,
    );

  auditar("radar.experimento.guardar", id, { calificacion: datos.calificacion });
  const f = base().prepare("select * from prompt_experimentos where id = ?").get(id) as Fila;
  return filaAExperimento(f);
}
