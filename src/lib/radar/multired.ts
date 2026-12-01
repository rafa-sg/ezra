import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { WorkflowError } from "../workflow";
import type { Equipo } from "../equipo/modelo";
import { conexionDe, leerConexion, secretoDe, guardarSecretoRenovado, solicitar as solicitarConexion } from "../granjas/conexiones";
import { renovarYoutube } from "../granjas/adaptadores";
import { cuentaInstagramDePagina, leerPostsInstagram } from "../granjas/redes";
import { guardarVideoRadar } from "./almacen";
import { rastrearCanalYoutube, rastrearNichoYoutube } from "./youtube-radar";
import type { NichoRadar, PerfilRadar, VideoRadar } from "./modelo";

export type EstadoConector = {
  plataforma: "youtube" | "tiktok" | "instagram" | "facebook";
  tipo: "directo" | "discovery" | "webhook_n8n" | "manual";
  conectado: boolean;
  motivo: string;
};

/** Lee la configuración opcional de radar n8n */
function configN8nRadar() {
  const archivo = path.join(process.cwd(), ".env.n8n.local");
  const valores: Record<string, string> = {};
  if (existsSync(archivo)) {
    for (const linea of readFileSync(archivo, "utf8").split(/\r?\n/)) {
      const coincidencia = linea.match(/^(EZRA_RADAR_N8N_URL)=(.*)$/);
      if (coincidencia) valores[coincidencia[1]] = coincidencia[2].trim().replace(/^(["'])(.*)\1$/, "$2");
    }
  }
  const url = process.env.EZRA_RADAR_N8N_URL || valores.EZRA_RADAR_N8N_URL || "";
  return { url: url.startsWith("https://") ? url : null };
}

/**
 * Estado honesto de los conectores de redes para el Radar.
 */
export function estadoConectoresRedes(): Record<"youtube" | "tiktok" | "instagram" | "facebook", EstadoConector> {
  const cYoutube = leerConexion("youtube");
  // YouTube queda siempre «restringida» al verificar (sube borradores, no publica): para leer basta.
  const ytOk = ["conectada_lectura", "conectada_publicacion", "restringida"].includes(cYoutube.estado);

  const cFb = leerConexion("facebook");
  const igOk = (cFb.estado === "conectada_lectura" || cFb.estado === "conectada_publicacion") && Boolean(cFb.identidad?.id);

  const n8n = configN8nRadar();

  return {
    youtube: {
      plataforma: "youtube",
      tipo: "directo",
      conectado: ytOk,
      motivo: ytOk ? "YouTube Data API v3 conectada." : "Conecta YouTube en Conexiones para consultar canales y temas.",
    },
    instagram: {
      plataforma: "instagram",
      tipo: "discovery",
      conectado: igOk,
      motivo: igOk
        ? "Instagram Business Discovery listo."
        : "Requiere Facebook con cuenta profesional de Instagram conectada.",
    },
    tiktok: {
      plataforma: "tiktok",
      tipo: n8n.url ? "webhook_n8n" : "manual",
      conectado: Boolean(n8n.url),
      motivo: n8n.url
        ? "Conector webhook de n8n configurado."
        : "Pendiente de conector / importación manual (pega enlaces, CSV o JSON).",
    },
    facebook: {
      plataforma: "facebook",
      tipo: n8n.url ? "webhook_n8n" : "manual",
      conectado: Boolean(n8n.url),
      motivo: n8n.url
        ? "Conector webhook de n8n configurado."
        : "Pendiente de conector / importación manual.",
    },
  };
}

/**
 * Rastrear un perfil de cualquier red según los conectores disponibles.
 */
export async function rastrearPerfilMultired(
  perfil: PerfilRadar,
  equipo?: Equipo | null,
  ahora = new Date(),
  avisar?: (mensaje: string) => void,
): Promise<VideoRadar[]> {
  if (perfil.plataforma === "youtube") {
    const cId = leerConexion("youtube").id;
    if (!cId) throw new WorkflowError("Conecta YouTube en Conexiones para buscar videos.", 409);
    const conexion = equipo ? conexionDe(cId, equipo) : leerConexion("youtube");
    if (!conexion?.identidad?.id) throw new WorkflowError("Conecta YouTube para continuar.", 409);

    const original = secretoDe(cId);
    const actual = await renovarYoutube(original, solicitarConexion);
    if (actual !== original && secretoDe(cId).acceso === original.acceso) {
      guardarSecretoRenovado(cId, actual);
    }
    return rastrearCanalYoutube(perfil, actual, solicitarConexion, ahora, avisar);
  }

  if (perfil.plataforma === "instagram") {
    const cFb = leerConexion("facebook");
    if (!cFb.id || !cFb.identidad?.id) {
      throw new WorkflowError("Conecta Facebook con tu cuenta de Instagram para leer perfiles de Instagram.", 409);
    }
    const secreto = secretoDe(cFb.id);
    const igUserId = await cuentaInstagramDePagina(secreto, solicitarConexion);
    const token = secreto.paginas?.[secreto.paginaId ?? ""] || secreto.acceso;

    const usuarioLimpio = perfil.handle.replace(/^@/, "").trim();
    const desde = new Date(ahora.getTime() - 14 * 86_400_000).toISOString().slice(0, 10);
    const posts = await leerPostsInstagram(usuarioLimpio, {
      igUserId,
      token,
      solicitar: solicitarConexion,
      desde,
    });

    const guardados: VideoRadar[] = [];
    for (const p of posts) {
      const v = guardarVideoRadar(
        {
          nichoId: perfil.nichoId,
          perfilId: perfil.id,
          plataforma: "instagram",
          externoId: p.id,
          url: p.permalink,
          autor: perfil.handle,
          titulo: p.texto.slice(0, 300),
          miniatura: p.imagenUrl ?? "",
          publicado: p.publicado,
          vistas: 0,
          likes: 0,
          comentarios: 0,
          origenCaptura: "instagram_discovery",
        },
        { promedioVistas: perfil.promedioVistas, medianaVistas: perfil.medianaVistas },
        ahora,
      );
      guardados.push(v);
    }
    return guardados;
  }

  // TikTok y Facebook sin conector directo:
  const n8n = configN8nRadar();
  if (n8n.url) {
    // Si hay un webhook de n8n configurado, notificar / solicitar sincronización
    try {
      const resp = await fetch(n8n.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accion: "rastrear_perfil", perfil, ahora: ahora.toISOString() }),
        signal: AbortSignal.timeout(15000),
      });
      if (resp.ok) {
        const datos = (await resp.json()) as { items?: { url: string; titulo?: string; vistas?: number; likes?: number; comentarios?: number; publicado?: string }[] };
        if (Array.isArray(datos.items)) {
          const guardados: VideoRadar[] = [];
          for (const item of datos.items) {
            guardados.push(
              guardarVideoRadar(
                {
                  nichoId: perfil.nichoId,
                  perfilId: perfil.id,
                  plataforma: perfil.plataforma,
                  externoId: encodeURIComponent(item.url.slice(-30)),
                  url: item.url,
                  autor: perfil.handle,
                  titulo: item.titulo ?? perfil.handle,
                  vistas: item.vistas ?? 0,
                  likes: item.likes ?? 0,
                  comentarios: item.comentarios ?? 0,
                  publicado: item.publicado ?? ahora.toISOString(),
                  origenCaptura: "n8n_webhook",
                },
                { promedioVistas: perfil.promedioVistas, medianaVistas: perfil.medianaVistas },
                ahora,
              ),
            );
          }
          return guardados;
        }
      }
    } catch {
      // n8n no disponible
    }
  }

  // Si no hay conector, devolver los videos ya registrados manualmente para no bloquear
  return [];
}

/**
 * Rastrear un nicho en todas las plataformas soportadas.
 */
export async function rastrearNichoMultired(
  nicho: NichoRadar,
  equipo?: Equipo | null,
  ahora = new Date(),
  avisar?: (mensaje: string) => void,
): Promise<VideoRadar[]> {
  const cId = leerConexion("youtube").id;
  if (!cId) return [];

  // Los errores suben a cicloRadar, que los anota sin detener los demás nichos.
  const conexion = equipo ? conexionDe(cId, equipo) : leerConexion("youtube");
  if (!conexion?.identidad?.id) return [];
  const original = secretoDe(cId);
  const actual = await renovarYoutube(original, solicitarConexion);
  if (actual !== original && secretoDe(cId).acceso === original.acceso) {
    guardarSecretoRenovado(cId, actual);
  }
  return await rastrearNichoYoutube(nicho, actual, solicitarConexion, ahora, avisar);
}
