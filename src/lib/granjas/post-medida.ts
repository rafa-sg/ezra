import { createElement as h } from "react";
import { ImageResponse } from "next/og";
import { z } from "zod";
import { WorkflowError } from "../workflow";
import type { Artefacto } from "./almacen";
import { ALTO_POST, ANCHO_POST, alfa, div, marca, recursos } from "./diseno";
import { paletas, paletasPost, type Paleta } from "./director";
import type { Ejecucion } from "./ejecucion";
import { guardarMedio, leerMedio, rutaMedio } from "./medios";
import type { ResultadoLocal } from "./pasos-eventos";

/**
 * Granja «Post a medida»: tus imágenes + lo que quieres comunicar → texto por red y post 1080×1350.
 * La IA solo escribe (nunca ve ni inventa imágenes); el diseño se arma en local con tus fotos.
 */
export const esGranjaPostMedida = (e: Pick<Ejecucion, "instantanea">) => e.instantanea.ajustes?.purpose === "post_a_medida";

export const tiposPost = ["anuncio", "evento", "marketing"] as const;
export type TipoPost = (typeof tiposPost)[number];
const etiquetaPorTipo: Record<TipoPost, string> = { anuncio: "Promoción", evento: "Evento", marketing: "Novedad" };
const paletaPorTipo: Record<TipoPost, (typeof paletasPost)[number]> = { anuncio: "volcan", evento: "noche", marketing: "atardecer" };

export const BRIEF_EJEMPLO = `Tipo: anuncio
Qué quiero comunicar: (producto, servicio o evento)
Datos: (precio, fecha, hora, lugar, enlace o WhatsApp; deja vacío lo que no aplique)
Público: (a quién va dirigido)
Tono: cercano`;

/** Lee «Tipo: …» del brief; si no está o no es válido, la IA lo decide. */
export function tipoDelBrief(brief: string): TipoPost | null {
  const m = brief.match(/^\s*tipo\s*:\s*([a-záéíóú]+)/im);
  const t = m?.[1].toLowerCase();
  return t && (tiposPost as readonly string[]).includes(t) ? (t as TipoPost) : null;
}

export const postMedidaSchema = z.object({
  tipo: z.enum(tiposPost),
  etiqueta: z.string().trim().max(18).default(""),
  titular: z.string().trim().min(1).max(80),
  variantesTitular: z.array(z.string().trim().max(80)).max(3).default([]),
  datoClave: z.string().trim().max(60).default(""),
  texto: z.string().trim().min(1).max(2000),
  hashtags: z.array(z.string().trim().max(40)).max(12).default([]),
  paleta: z.enum(paletasPost).optional(),
  faltantes: z.array(z.string().trim().max(120)).max(10).default([]),
});
export type PostMedida = z.infer<typeof postMedidaSchema>;

export function promptPostMedida(brief: string, imagenes: string[], canales: string[]) {
  const tipo = tipoDelBrief(brief);
  return `Eres redactor de redes sociales para Spotmi (El Salvador). Escribe UNA publicación a partir de este encargo.

ENCARGO DEL PROPIETARIO:
"""
${brief.trim().slice(0, 3000)}
"""

Imágenes que subió (solo sus nombres; no las ves): ${imagenes.length ? imagenes.join(", ") : "ninguna"}.
Redes: ${canales.join(", ") || "instagram"}.
Tipo: ${tipo ?? "decídelo tú (anuncio = vender/promocionar; evento = informar un evento; marketing = marca e interacción)"}.

Según el tipo:
- anuncio: gancho, beneficio principal y llamada a la acción clara (comprar, escribir, reservar).
- evento: qué, cuándo, dónde y cómo asistir o comprar entradas.
- marketing: mensaje de valor, tono cercano y una pregunta o invitación a comentar.

Reglas:
- Usa solo datos del encargo. NO inventes precios, fechas, horas, lugares, promociones ni contactos. Si falta un dato necesario, escribe [FALTA: dato] en el texto y agrégalo a "faltantes".
- Español de El Salvador, cercano y profesional, sin exagerar. Emojis con moderación.
- "titular": máximo 8 palabras, va encima de la foto. "datoClave": precio, fecha o dato principal en pocas palabras (o "").
- "texto": la descripción para Instagram (máx. 1,800 caracteres), sin hashtags.
- "hashtags": de 5 a 10, relevantes, en español, con #.
- "paleta": una de ${paletasPost.join(", ")} según el tono.

Responde SOLO con JSON:
{"tipo":"anuncio|evento|marketing","etiqueta":"","titular":"","variantesTitular":["",""],"datoClave":"","texto":"","hashtags":["#..."],"paleta":"","faltantes":[]}`;
}

export function leerPostMedida(texto: string): PostMedida {
  const bloque = texto.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1] ?? texto;
  const inicio = bloque.indexOf("{");
  const fin = bloque.lastIndexOf("}");
  let datos: unknown = null;
  if (inicio !== -1 && fin > inicio)
    try {
      datos = JSON.parse(bloque.slice(inicio, fin + 1));
    } catch {
      datos = null;
    }
  const r = postMedidaSchema.safeParse(datos);
  if (!r.success) throw new WorkflowError("La IA no devolvió la publicación en el formato esperado. Reintenta el paso.", 502);
  const hashtags = [...new Set(r.data.hashtags.map((x) => `#${x.replace(/^#+/, "").replace(/\s+/g, "")}`).filter((x) => x.length > 1))];
  return { ...r.data, hashtags };
}

/** El texto que se publica: descripción + hashtags. */
export const textoPublicacion = (p: PostMedida) => [p.texto.trim(), p.hashtags.join(" ")].filter(Boolean).join("\n\n");

const imagenesDe = (entradas: Artefacto[]) =>
  entradas.filter((a) => a.tipo === "imagen" && a.medioId).map((a) => leerMedio(a.medioId!));

/** Paso «Redactor»: escribe la publicación con la IA elegida a partir del brief del paso. */
export async function redactarPostMedida(
  brief: string,
  entradas: Artefacto[],
  canales: string[],
  generar: (prompt: string) => Promise<string>,
): Promise<ResultadoLocal> {
  if (!brief.trim()) return { artefactos: [], detalle: "Escribe en este paso qué quieres comunicar (tipo y datos).", bloqueado: true };
  const imagenes = imagenesDe(entradas);
  const post = leerPostMedida(await generar(promptPostMedida(brief, imagenes.map((m) => m.nombre), canales)));
  return {
    artefactos: [{ tipo: "texto", contenido: JSON.stringify({ postMedida: post }, null, 2) }],
    detalle: [`${post.tipo} · «${post.titular}»`, post.faltantes.length ? `Faltan datos: ${post.faltantes.join(", ")}` : ""].filter(Boolean).join(" · "),
  };
}

/** Portada 1080×1350: tu foto de fondo, degradado, etiqueta, titular, dato clave y marca. */
export function plantillaPostMedida(post: PostMedida, foto: string | null, logo: string | null) {
  const p: Paleta = paletas[post.paleta ?? paletaPorTipo[post.tipo]];
  const etiqueta = (post.etiqueta || etiquetaPorTipo[post.tipo]).toUpperCase();
  const tamano = post.titular.length <= 24 ? 96 : post.titular.length <= 44 ? 80 : 64;
  return div(
    { width: ANCHO_POST, height: ALTO_POST, position: "relative", background: p.fondo, color: p.texto, fontFamily: "Spotmi" },
    foto ? h("img", { src: foto, width: ANCHO_POST, height: ALTO_POST, style: { position: "absolute", top: 0, left: 0, width: ANCHO_POST, height: ALTO_POST, objectFit: "cover" } }) : null,
    div({
      position: "absolute", top: 0, left: 0, width: ANCHO_POST, height: ALTO_POST,
      backgroundImage: foto
        ? `linear-gradient(180deg, ${alfa(p.fondo, 0.35)} 0%, ${alfa(p.fondo, 0)} 30%, ${alfa(p.fondo, 0.15)} 50%, ${alfa(p.fondo, 0.92)} 82%, ${p.fondo} 100%)`
        : `radial-gradient(circle at 85% 12%, ${alfa(p.acento, 0.22)} 0%, ${alfa(p.fondo, 0)} 50%)`,
    }),
    div(
      { position: "relative", flexDirection: "column", width: ANCHO_POST, height: ALTO_POST, padding: "70px 80px" },
      div({ alignItems: "center", justifyContent: "space-between" },
        marca(logo, p),
        div({ padding: "12px 26px", borderRadius: 999, background: p.acento, color: p.fondo, fontSize: 28, fontWeight: 700, letterSpacing: 4 }, etiqueta),
      ),
      div(
        { flexDirection: "column", marginTop: "auto" },
        div({ fontSize: tamano, fontWeight: 700, lineHeight: 1.05, letterSpacing: -1.5 }, post.titular),
        post.datoClave ? div({ marginTop: 28, fontSize: 44, fontWeight: 700, color: p.acento }, post.datoClave) : null,
      ),
    ),
  );
}

/** Tu imagen como JPEG 1080×1350 (recorte centrado): admite HEIC, WebP, PNG… y quita la rotación EXIF. */
async function fotoLista(ruta: string) {
  const { default: sharp } = await import("sharp");
  const bytes = await sharp(ruta).rotate().resize(ANCHO_POST, ALTO_POST, { fit: "cover", position: "attention" }).jpeg({ quality: 88 }).toBuffer();
  return bytes;
}

/** Paso «Diseñador»: portada con titular sobre tu primera foto; el resto, recortadas a 4:5 (carrusel). */
export async function disenarPostMedida(entradas: Artefacto[]): Promise<ResultadoLocal> {
  let post: PostMedida | null = null;
  for (const a of [...entradas].reverse())
    if (a.tipo === "texto")
      try {
        const datos = JSON.parse(a.contenido) as { postMedida?: unknown };
        if (datos.postMedida) {
          post = postMedidaSchema.parse(datos.postMedida);
          break;
        }
      } catch {
        /* otra entrada */
      }
  if (!post) return { artefactos: [], detalle: "No llegó la publicación del redactor.", bloqueado: true };
  const imagenes = imagenesDe(entradas).slice(0, 10);
  const { fuentes, logo } = await recursos();
  const artefactos: ResultadoLocal["artefactos"] = [];
  const total = Math.max(1, imagenes.length);
  for (let i = 0; i < total; i++) {
    const medio = imagenes[i];
    const jpeg = medio ? await fotoLista(rutaMedio(medio)) : null;
    const bytes =
      i === 0
        ? Buffer.from(
            await new ImageResponse(plantillaPostMedida(post, jpeg ? `data:image/jpeg;base64,${jpeg.toString("base64")}` : null, logo), {
              width: ANCHO_POST,
              height: ALTO_POST,
              ...(fuentes.length ? { fonts: fuentes } : {}),
            }).arrayBuffer(),
          )
        : jpeg!;
    const guardado = await guardarMedio(bytes, {
      nombre: `${i === 0 ? "post" : `lamina-${i + 1}`}-${post.titular.slice(0, 40).replace(/[^\p{L}\p{N}]+/gu, "-")}.${i === 0 ? "png" : "jpg"}`,
      procedencia: {
        origen: "render",
        nota: i === 0 ? `Portada ${post.tipo} 1080×1350 con titular sobre tu imagen.` : "Tu imagen recortada a 1080×1350 para el carrusel.",
        fuentes: medio ? [medio.sha256] : [],
        herramienta: "next/og",
      },
      licencia: medio?.licencia || "Diseño de Spotmi",
      generado: medio?.generado ?? false,
    });
    artefactos.push({ tipo: "imagen", contenido: guardado.nombre, medioId: guardado.id, medioSha: guardado.sha256 });
  }
  artefactos.push({ tipo: "texto", contenido: textoPublicacion(post) });
  return {
    artefactos,
    detalle: `${total === 1 ? "Post" : `Carrusel de ${total}`} 1080×1350 · titular «${post.titular}»${post.variantesTitular.length ? ` · otras opciones: ${post.variantesTitular.join(" / ")}` : ""}`,
  };
}
