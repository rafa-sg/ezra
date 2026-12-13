import type { Equipo } from "../equipo/modelo";
import { listarNichos, listarPerfiles, purgarVideosCaducados } from "./almacen";
import { YoutubeRadarUnavailable, rastrearNichoMultired, rastrearPerfilMultired } from "./multired";

export type ErrorRadar = { origen: string; mensaje: string };

export type ResultadoCicloRadar = {
  purgados: number;
  nichos: number;
  perfiles: number;
  recolectados: number;
  errores: ErrorRadar[];
};

/**
 * Ciclo del Radar Viral: purga los videos ajenos caducados y rastrea los nichos activos
 * (o uno solo) con sus perfiles activos. Un perfil que falla no detiene a los demás:
 * su error queda en `errores`. Costo: solo cuota de las APIs de cada red, sin IA.
 */
export async function cicloRadar(
  opciones: { nichoId?: string; equipo?: Equipo | null; purgar?: boolean; ahora?: Date } = {},
): Promise<ResultadoCicloRadar> {
  const { nichoId, equipo, purgar = true, ahora = new Date() } = opciones;
  const purgados = purgar ? purgarVideosCaducados(ahora) : 0;
  const nichos = listarNichos().filter((n) => (nichoId ? n.id === nichoId : n.activo));
  const errores: ErrorRadar[] = [];
  let recolectados = 0;
  let perfiles = 0;
  let youtubeUnavailable = false;

  for (const nicho of nichos) {
    try {
      const avisar = (mensaje: string) => errores.push({ origen: `despegue en «${nicho.nombre}»`, mensaje });
      if (!youtubeUnavailable) recolectados += (await rastrearNichoMultired(nicho, equipo, ahora, avisar)).length;
    } catch (e) {
      if (e instanceof YoutubeRadarUnavailable) youtubeUnavailable = true;
      errores.push({ origen: `nicho «${nicho.nombre}»`, mensaje: e instanceof Error ? e.message : String(e) });
    }
    for (const perfil of listarPerfiles(nicho.id).filter((p) => p.activo)) {
      perfiles++;
      if (youtubeUnavailable && perfil.plataforma === "youtube") continue;
      try {
        const avisar = (mensaje: string) =>
          errores.push({ origen: `despegue de ${perfil.plataforma} «${perfil.nombre || perfil.handle}»`, mensaje });
        recolectados += (await rastrearPerfilMultired(perfil, equipo, ahora, avisar)).length;
      } catch (e) {
        if (e instanceof YoutubeRadarUnavailable) youtubeUnavailable = true;
        errores.push({
          origen: `perfil ${perfil.plataforma} «${perfil.nombre || perfil.handle}»`,
          mensaje: e instanceof Error ? e.message : String(e),
        });
      }
    }
  }

  return { purgados, nichos: nichos.length, perfiles, recolectados, errores };
}
