/**
 * Ciclo diario del Radar Viral: purga los videos ajenos con más de 30 días y rastrea los
 * nichos y perfiles activos. No usa IA. Lo lanza el LaunchAgent com.spotmi.ezra.radar a las
 * 04:30 (America/El_Salvador); si la Mac estaba dormida, launchd lo corre al despertar.
 * Uso: npm run radar:diario
 */
import { cicloRadar } from "../src/lib/radar/diario";

const inicio = new Date();
console.log(`[radar] ${inicio.toISOString()} · inicio`);
try {
  const r = await cicloRadar({ ahora: inicio });
  console.log(
    `[radar] purgados ${r.purgados} · nichos ${r.nichos} · perfiles ${r.perfiles} · videos ${r.recolectados} · ${Math.round((Date.now() - inicio.getTime()) / 1000)} s`,
  );
  for (const e of r.errores) console.warn(`[radar] falló ${e.origen}: ${e.mensaje}`);
  process.exitCode = r.errores.length && !r.recolectados ? 1 : 0;
} catch (e) {
  console.error(`[radar] error: ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
}
