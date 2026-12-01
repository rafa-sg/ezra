import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { WorkflowError } from "../workflow";
import { recursos } from "../granjas/diseno";
import { ALTO_CLIP, ANCHO_CLIP, CAJA_GANCHO, CAJA_SUBTITULOS, SEGUNDOS_GANCHO, pngCapa, type Capa } from "../granjas/clips-render";
import { ejecutar, guardarMedio, herramientasVideo, leerMedio, rutaMedio, sondear, type Medio } from "../granjas/medios";
import type { GuionVertical } from "./modelo";

/** Duración de cada escena en el video (entre 1 y 60 s) y el total (máximo 180 s). */
export function tiemposEscenas(guion: Pick<GuionVertical, "escenas">) {
  let t = 0;
  const tramos = guion.escenas.map((e) => {
    const segundos = Math.max(1, Math.min(60, Math.round(e.segundos)));
    const tramo = { inicio: t, fin: t + segundos, segundos };
    t += segundos;
    return tramo;
  });
  const total = Math.min(180, t);
  return { tramos: tramos.filter((x) => x.inicio < total).map((x) => ({ ...x, fin: Math.min(x.fin, total), segundos: Math.min(x.fin, total) - x.inicio })), total };
}

/** Capas de texto: el gancho (0–3 s, arriba) y el texto en pantalla de cada escena (abajo). */
export function capasGuion(guion: GuionVertical): Capa[] {
  const { tramos, total } = tiemposEscenas(guion);
  const capas: Capa[] = [];
  const gancho = (guion.gancho0a3s || guion.titulo).trim();
  if (gancho) capas.push({ tipo: "gancho", texto: gancho.slice(0, 120), inicio: 0, fin: Math.min(SEGUNDOS_GANCHO, total), caja: CAJA_GANCHO });
  tramos.forEach((tramo, i) => {
    const texto = guion.escenas[i].textoPantalla.trim();
    if (texto) capas.push({ tipo: "subtitulo", texto: texto.slice(0, 120), inicio: tramo.inicio, fin: tramo.fin, caja: CAJA_SUBTITULOS });
  });
  return capas;
}

/** Argumentos de ffmpeg (separado para probarlo sin ejecutar nada). */
export function argumentosPrototipo(
  escenas: { segundos: number; medio: Pick<Medio, "mime"> | null; archivo: string | null }[],
  capas: { capa: Capa; archivo: string }[],
  total: number,
  salida: string,
) {
  const args = ["-y", "-v", "error"];
  const filtros: string[] = [];
  escenas.forEach(({ segundos, medio, archivo }, i) => {
    if (medio?.mime.startsWith("image/") && archivo) args.push("-loop", "1", "-t", String(segundos), "-i", archivo);
    else if (medio?.mime.startsWith("video/") && archivo) args.push("-stream_loop", "-1", "-t", String(segundos), "-i", archivo);
    else args.push("-f", "lavfi", "-t", String(segundos), "-i", `color=c=0x0f172a:s=${ANCHO_CLIP}x${ALTO_CLIP}:r=30`);
    filtros.push(
      `[${i}:v]scale=${ANCHO_CLIP}:${ALTO_CLIP}:force_original_aspect_ratio=increase,crop=${ANCHO_CLIP}:${ALTO_CLIP},setsar=1,fps=30,format=yuv420p,trim=duration=${segundos},setpts=PTS-STARTPTS[e${i}]`,
    );
  });
  filtros.push(`${escenas.map((_, i) => `[e${i}]`).join("")}concat=n=${escenas.length}:v=1:a=0[v0]`);
  const base = escenas.length;
  for (const { archivo } of capas) args.push("-i", archivo);
  capas.forEach(({ capa }, i) => {
    filtros.push(
      `[v${i}][${base + i}:v]overlay=${capa.caja.x}:${capa.caja.y}:enable='between(t,${capa.inicio.toFixed(2)},${capa.fin.toFixed(2)})'[v${i + 1}]`,
    );
  });
  filtros.push(`[v${capas.length}]format=yuv420p[v]`);
  args.push("-f", "lavfi", "-t", String(total), "-i", "anullsrc=channel_layout=stereo:sample_rate=44100");
  args.push(
    "-filter_complex", filtros.join(";"),
    "-map", "[v]",
    "-map", `${base + capas.length}:a`,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "128k",
    "-movflags", "+faststart", "-t", String(total),
    salida,
  );
  return args;
}

/**
 * Renderiza un video vertical 1080×1920 escena por escena: cada escena dura lo que dice el guion y usa
 * su imagen o video (`mediosPorEscena[i]`, recortado para llenar la pantalla) o un fondo liso si no tiene.
 * El gancho y los textos son PNG superpuestos dentro de las zonas seguras (no necesita drawtext, que el
 * ffmpeg de Homebrew no trae). Costo: $0, local con ffmpeg.
 */
export async function renderizarPrototipoVertical(guion: GuionVertical, mediosPorEscena: (string | null)[] = []): Promise<Medio> {
  const { ffmpeg } = await herramientasVideo();
  if (!ffmpeg)
    throw new WorkflowError("FFmpeg no está instalado en este equipo. Instálalo o configura EZRA_FFMPEG_BIN para renderizar.", 503);
  const { tramos, total } = tiemposEscenas(guion);
  const escenas = tramos.map((tramo, i) => {
    const id = mediosPorEscena[i];
    const medio = id ? leerMedio(id) : null;
    return { segundos: tramo.segundos, medio, archivo: medio ? rutaMedio(medio) : null };
  });

  const carpeta = await mkdtemp(path.join(tmpdir(), "ezra-radar-render-"));
  try {
    const { fuentes } = await recursos();
    const capas = [];
    for (const [i, capa] of capasGuion(guion).entries()) {
      const archivo = path.join(carpeta, `capa-${i}.png`);
      await writeFile(archivo, await pngCapa(capa, fuentes));
      capas.push({ capa, archivo });
    }
    const salida = path.join(carpeta, "prototipo-vertical.mp4");
    await ejecutar(ffmpeg, argumentosPrototipo(escenas, capas, total, salida), 5 * 60_000);
    const sonda = await sondear(salida);
    if (!sonda.video || sonda.ancho !== ANCHO_CLIP || sonda.alto !== ALTO_CLIP || !sonda.duracion || Math.abs(sonda.duracion - total) > 1.5)
      throw new WorkflowError("El render no produjo un video vertical reproducible.", 502);
    const usados = escenas.flatMap((e) => (e.medio ? [e.medio] : []));
    return await guardarMedio(await readFile(salida), {
      nombre: `${guion.titulo.slice(0, 60).replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "video"}.mp4`,
      procedencia: {
        origen: "render",
        nota: `Video vertical 1080×1920 del guion «${guion.titulo}» (${guion.escenas.length} escenas, ${usados.length} con imagen o video).`,
        fuentes: usados.map((m) => m.sha256),
        herramienta: "ffmpeg",
      },
      licencia: [...new Set(usados.map((m) => m.licencia).filter(Boolean))].join(" · ").slice(0, 500) || "Video original creado en el Laboratorio",
      generado: usados.some((m) => m.generado) || !usados.length,
    });
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
}
