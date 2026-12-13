import { z } from "zod";
import { leerJson, type Secreto, type Solicitar, youtubeApi } from "../granjas/adaptadores";
import { guardarPerfil, guardarVideoRadar, listarVideos } from "./almacen";
import type { PerfilRadar, VideoRadar } from "./modelo";

const respuestaPlaylist = z.object({
  items: z
    .array(
      z.object({
        snippet: z.object({
          resourceId: z.object({ videoId: z.string().optional() }).optional(),
        }),
      }),
    )
    .default([]),
});

const respuestaCanales = z.object({
  items: z
    .array(
      z.object({
        id: z.string(),
        contentDetails: z
          .object({
            relatedPlaylists: z.object({ uploads: z.string().optional() }).optional(),
          })
          .optional(),
      }),
    )
    .default([]),
});

const miniaturaSchema = z.object({ url: z.string() });
const respuestaVideos = z.object({
  items: z
    .array(
      z.object({
        id: z.string(),
        snippet: z.object({
          title: z.string().default(""),
          channelTitle: z.string().default(""),
          channelId: z.string().default(""),
          publishedAt: z.string(),
          liveBroadcastContent: z.string().optional(),
          thumbnails: z.record(z.string(), miniaturaSchema).optional(),
        }),
        statistics: z.record(z.string(), z.unknown()).default({}),
        contentDetails: z.object({ duration: z.string().optional() }).optional(),
      }),
    )
    .default([]),
});

const respuestaEstadisticasCanal = z.object({
  items: z
    .array(z.object({ id: z.string(), statistics: z.record(z.string(), z.unknown()).default({}) }))
    .default([]),
});

/** Promedio de vistas por video de cada canal (1 unidad de cuota por hasta 50 canales). */
export async function promediosDeCanales(
  canales: string[],
  leer: (url: string) => Promise<unknown>,
  avisar?: (mensaje: string) => void,
): Promise<Map<string, number>> {
  const ids = [...new Set(canales.filter((c) => /^UC[\w-]{22}$/.test(c)))].slice(0, 50);
  const promedios = new Map<string, number>();
  if (!ids.length) return promedios;
  try {
    const r = respuestaEstadisticasCanal.parse(
      await leer(`${youtubeApi}/channels?${new URLSearchParams({ part: "statistics", id: ids.join(",") })}`),
    );
    for (const c of r.items) {
      const vistas = numero(c.statistics.viewCount);
      const videos = numero(c.statistics.videoCount);
      if (vistas && videos) promedios.set(c.id, Math.round(vistas / videos));
    }
    if (promedios.size < ids.length) {
      avisar?.(
        `YouTube dio el promedio de ${promedios.size} de ${ids.length} canales; el resto queda sin despegue.`,
      );
    }
  } catch (e) {
    // Sin estadísticas del canal el despegue queda «sin dato» (no se inventa), pero se dice por qué:
    // un catch mudo dejó «—» en todos los videos sin pista de la causa (30 nov).
    avisar?.(`No se pudo leer el promedio de los canales: ${e instanceof Error ? e.message : String(e)}`);
  }
  return promedios;
}

const respuestaBusqueda = z.object({
  items: z.array(z.object({ id: z.object({ videoId: z.string().optional() }).optional() })).default([]),
});

const numero = (v: unknown) => {
  const n = typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v;
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
};

export function segundosDuracion(iso: string | undefined): number | null {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso ?? "");
  if (!m) return null;
  const [, d, h, mi, s] = m.map((x) => Number(x ?? 0));
  return ((d * 24 + h) * 60 + mi) * 60 + s;
}

/**
 * Consulta los videos de YouTube por ID de video y los procesa respetando la política de 30 días.
 */
export async function procesarVideosDetalle(
  videoIds: string[],
  secreto: Secreto,
  solicitar: Solicitar,
  contexto: {
    nichoId?: string | null;
    perfilId?: string | null;
    baseline?: { promedioVistas?: number; medianaVistas?: number } | null;
    avisar?: (mensaje: string) => void;
  },
  ahora = new Date(),
): Promise<VideoRadar[]> {
  if (!videoIds.length) return [];
  const leer = (url: string) => leerJson(solicitar, url, { headers: { Authorization: `Bearer ${secreto.acceso}` } });
  const idsLimpios = [...new Set(videoIds.filter((id) => /^[\w-]{11}$/.test(id)))].slice(0, 50);
  if (!idsLimpios.length) return [];

  const detalleParams = new URLSearchParams({ part: "snippet,statistics,contentDetails", id: idsLimpios.join(",") });
  const r = respuestaVideos.parse(await leer(`${youtubeApi}/videos?${detalleParams}`));

  const expira = new Date(ahora.getTime() + 30 * 86_400_000).toISOString();
  const guardados: VideoRadar[] = [];
  // Despegue = vistas del video ÷ promedio de vistas por video del canal. Un perfil con su propia
  // mediana/promedio la usa; si no, se consulta el promedio del canal en YouTube.
  const conBaseline = Boolean(contexto.baseline?.medianaVistas || contexto.baseline?.promedioVistas);
  const promedios = conBaseline
    ? new Map<string, number>()
    : await promediosDeCanales(r.items.map((v) => v.snippet.channelId), leer, contexto.avisar);

  for (const v of r.items) {
    if (v.snippet.liveBroadcastContent && v.snippet.liveBroadcastContent !== "none") continue;
    const vistas = numero(v.statistics.viewCount);
    const publicado = Date.parse(v.snippet.publishedAt);
    if (vistas === null || !Number.isFinite(publicado) || !/^[\w-]{11}$/.test(v.id)) continue;
    const likes = numero(v.statistics.likeCount);
    const comentarios = numero(v.statistics.commentCount);

    const t = v.snippet.thumbnails;
    const foto = t?.high?.url ?? t?.medium?.url ?? t?.default?.url ?? "";
    const url = `https://www.youtube.com/watch?v=${v.id}`;

    const guardado = guardarVideoRadar(
      {
        nichoId: contexto.nichoId ?? null,
        perfilId: contexto.perfilId ?? null,
        plataforma: "youtube",
        externoId: v.id,
        url,
        autor: v.snippet.channelTitle.slice(0, 200),
        titulo: v.snippet.title.slice(0, 300) || v.id,
        miniatura: foto.startsWith("https://") ? foto : "",
        duracion: segundosDuracion(v.contentDetails?.duration),
        publicado: new Date(publicado).toISOString(),
        vistas,
        likes: likes ?? 0,
        comentarios: comentarios ?? 0,
        origenCaptura: "api_youtube",
        expira,
      },
      conBaseline ? contexto.baseline : { promedioVistas: promedios.get(v.snippet.channelId) ?? 0 },
      ahora,
    );
    guardados.push(guardado);
  }

  return guardados;
}

/**
 * Consulta un canal personalizado de YouTube con mínimo uso de cuota (uploads playlist: 1 unidad + videos: 1 unidad).
 */
export async function rastrearCanalYoutube(
  perfil: PerfilRadar,
  secreto: Secreto,
  solicitar: Solicitar,
  ahora = new Date(),
  avisar?: (mensaje: string) => void,
): Promise<VideoRadar[]> {
  const leer = (url: string) => leerJson(solicitar, url, { headers: { Authorization: `Bearer ${secreto.acceso}` } });

  let uploadsPlaylistId = "";
  if (perfil.canalId && /^UU[\w-]{22}$/.test(perfil.canalId)) {
    uploadsPlaylistId = perfil.canalId;
  } else if (perfil.canalId && /^UC[\w-]{22}$/.test(perfil.canalId)) {
    uploadsPlaylistId = perfil.canalId.replace(/^UC/, "UU");
  } else {
    // Resolver canalId desde el handle o username
    const handleLimpio = perfil.handle.replace(/^@/, "").trim();
    const query = new URLSearchParams({ part: "contentDetails,snippet" });
    if (/^UC[\w-]{22}$/.test(handleLimpio)) {
      query.set("id", handleLimpio);
    } else {
      query.set("forHandle", `@${handleLimpio}`);
    }

    try {
      const resp = respuestaCanales.parse(await leer(`${youtubeApi}/channels?${query}`));
      const canal = resp.items[0];
      if (canal) {
        uploadsPlaylistId = canal.contentDetails?.relatedPlaylists?.uploads || canal.id.replace(/^UC/, "UU");
        // Actualizar canal_id en perfil para las próximas veces
        guardarPerfil({
          ...perfil,
          canalId: uploadsPlaylistId,
        });
      }
    } catch {
      // Si forHandle falla, intentar con búsqueda directa
    }
  }

  let videoIds: string[] = [];
  if (uploadsPlaylistId) {
    const plParams = new URLSearchParams({
      part: "snippet",
      playlistId: uploadsPlaylistId,
      maxResults: "15",
    });
    try {
      const resp = respuestaPlaylist.parse(await leer(`${youtubeApi}/playlistItems?${plParams}`));
      videoIds = resp.items.flatMap((i) => (i.snippet.resourceId?.videoId ? [i.snippet.resourceId.videoId] : []));
    } catch {
      // Playlist no accesible
    }
  }

  if (!videoIds.length) {
    // Fallback: búsqueda por canal
    const searchParams = new URLSearchParams({
      part: "id",
      type: "video",
      q: perfil.handle,
      order: "date",
      maxResults: "10",
    });
    const sResp = respuestaBusqueda.parse(await leer(`${youtubeApi}/search?${searchParams}`));
    videoIds = sResp.items.flatMap((i) => (i.id?.videoId ? [i.id.videoId] : []));
  }

  return procesarVideosDetalle(
    videoIds,
    secreto,
    solicitar,
    {
      nichoId: perfil.nichoId,
      perfilId: perfil.id,
      baseline: { promedioVistas: perfil.promedioVistas, medianaVistas: perfil.medianaVistas },
      avisar,
    },
    ahora,
  );
}

/**
 * Consulta YouTube para un tema/nicho tanto por recencia (order=date) como por vistas (order=viewCount).
 */
export async function rastrearNichoYoutube(
  nicho: { id: string; nombre: string; palabrasClave: string[]; ventanaDias: number; idioma?: string },
  secreto: Secreto,
  solicitar: Solicitar,
  ahora = new Date(),
  avisar?: (mensaje: string) => void,
): Promise<VideoRadar[]> {
  const leer = (url: string) => leerJson(solicitar, url, { headers: { Authorization: `Bearer ${secreto.acceso}` } });
  const consultas = nicho.palabrasClave.length > 0 ? nicho.palabrasClave : [nicho.nombre];
  // «|» es OR en la búsqueda de YouTube: una sola consulta (100 unidades) cubre hasta 6 términos.
  const query = consultas.slice(0, 6).join(" | ");
  const idioma = nicho.idioma?.slice(0, 2).toLowerCase();
  const extra: Record<string, string> = idioma ? { relevanceLanguage: idioma } : {};
  const fallos: string[] = [];
  const fallo = (e: unknown) => {
    fallos.push(e instanceof Error ? e.message : String(e));
    return { items: [] };
  };

  const publishedAfter = new Date(ahora.getTime() - nicho.ventanaDias * 86_400_000)
    .toISOString()
    .replace(/\.\d+Z$/, "Z");

  const [resVistas, resRecientes] = await Promise.all([
    leer(
      `${youtubeApi}/search?${new URLSearchParams({
        part: "id",
        type: "video",
        q: query,
        order: "viewCount",
        publishedAfter,
        maxResults: "25",
        ...extra,
      })}`,
    ).then(respuestaBusqueda.parse).catch(fallo),
    leer(
      `${youtubeApi}/search?${new URLSearchParams({
        part: "id",
        type: "video",
        q: query,
        order: "date",
        publishedAfter,
        maxResults: "25",
        ...extra,
      })}`,
    ).then(respuestaBusqueda.parse).catch(fallo),
  ]);

  const ids = [
    ...new Set([
      ...resVistas.items.flatMap((i) => (i.id?.videoId ? [i.id.videoId] : [])),
      ...resRecientes.items.flatMap((i) => (i.id?.videoId ? [i.id.videoId] : [])),
    ]),
  ];

  // Si las dos búsquedas fallaron (cuota, permiso, red) se avisa en vez de decir «0 videos».
  if (fallos.length === 2) throw new Error(`YouTube no respondió: ${fallos[0]}`);

  if (fallos.length) avisar?.(fallos[0]);

  // Los videos ya guardados del nicho que la búsqueda de hoy no trajo también se refrescan: vistas y
  // despegue al día por 1 unidad de cuota cada 50 (la búsqueda cuesta 100). Sin esto, los videos
  // recolectados antes del cálculo del despegue se quedaban en «—» (1 dic).
  const nuevos = new Set(ids);
  const guardados = listarVideos({ nichoId: nicho.id, plataforma: "youtube", limite: maxRefrescar })
    .map((v) => v.externoId)
    .filter((id) => !nuevos.has(id));
  const todos = [...ids, ...guardados];
  const resultado: VideoRadar[] = [];
  for (let i = 0; i < todos.length; i += 50) {
    resultado.push(
      ...(await procesarVideosDetalle(todos.slice(i, i + 50), secreto, solicitar, { nichoId: nicho.id, avisar }, ahora)),
    );
  }
  return resultado;
}

/** Tope de videos guardados que se refrescan por nicho en cada rastreo (3 lecturas de 50). */
const maxRefrescar = 150;
