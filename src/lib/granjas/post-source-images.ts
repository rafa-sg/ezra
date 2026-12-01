import { z } from "zod";
import sharp from "sharp";
import { WorkflowError } from "../workflow";
import { buscarMediosPublicacion } from "./imagen-original";
import { candidatasImagen, hostProhibido, MAX_BYTES_IMAGEN } from "./imagenes";
import { descargarSegura, permitidoPorRobots, type Respuesta } from "./fuentes";
import { guardarMedio } from "./medios";
const sourceUrl = z
  .url()
  .max(2000)
  .refine((v) => {
    const url = new URL(v);
    return url.protocol === "https:" && !url.username && !url.password;
  }, "Usa un enlace https sin credenciales.");
export const sourceImageRequestSchema = z.object({
  action: z.enum(["search", "import"]),
  source: sourceUrl,
  account: z.string().trim().max(30).default(""),
  authorized: z.literal(true),
  image: sourceUrl.optional(),
  license: z.string().trim().max(500).default(""),
});
export type SourceImageRequest = z.infer<typeof sourceImageRequestSchema>;
type Download = (url: URL, limit: number, time: number) => Promise<Respuesta>;
export type ImageSearch = { source: string; images: string[]; message: string };
type Dependencies = { download?: Download; social?: typeof buscarMediosPublicacion };
async function readAllowed(url: string, limit: number, download?: Download) {
  const address = new URL(url);
  const domains = [address.hostname];
  const robots = await descargarSegura(`${address.origin}/robots.txt`, domains, {
    limite: 100000,
    descargar: download,
  });
  if (
    robots.estado !== 404 &&
    (robots.estado >= 400 || !permitidoPorRobots(robots.cuerpo.toString("utf8"), address.pathname))
  )
    throw new WorkflowError(
      "No se puede consultar esta ruta según robots.txt o su estado de acceso.",
      403,
    );
  const result = await descargarSegura(url, domains, { limite: limit, descargar: download });
  if (
    new URL(result.url).pathname !== address.pathname &&
    robots.estado !== 404 &&
    !permitidoPorRobots(robots.cuerpo.toString("utf8"), new URL(result.url).pathname)
  )
    throw new WorkflowError("robots.txt no permite la ruta final.", 403);
  if (result.estado >= 400) throw new WorkflowError("La fuente no permitió leer el material.", 502);
  return result;
}
export async function searchPostImages(
  source: string,
  account = "",
  deps: Dependencies = {},
): Promise<ImageSearch> {
  sourceUrl.parse(source);
  const url = new URL(source);
  if (/^(www\.|m\.|web\.)?(instagram\.com|facebook\.com|fb\.watch)$/.test(url.hostname)) {
    const result = await (deps.social ?? buscarMediosPublicacion)(source, { cuenta: account });
    if (!result.accesible) return { source, images: [], message: result.motivo };
    return {
      source: result.publicacion.url,
      images: [
        ...new Set(result.medios.filter((m) => m.tipo === "imagen" && m.url).map((m) => m.url!)),
      ].slice(0, 12),
      message:
        "Imágenes recuperadas mediante el conector. El permiso de reutilización se confirma aparte.",
    };
  }
  if (hostProhibido(url.hostname))
    throw new WorkflowError(
      "Esta fuente necesita un conector autorizado o una subida manual.",
      422,
    );
  const page = await readAllowed(source, 1500000, deps.download);
  if (!/text\/html|application\/xhtml\+xml/i.test(page.tipo))
    throw new WorkflowError("Usa el enlace de una página web, no el archivo directamente.", 422);
  const images = candidatasImagen(page.cuerpo.toString("utf8"), page.url)
    .filter((candidate) => !hostProhibido(new URL(candidate).hostname))
    .slice(0, 12);
  return {
    source,
    images,
    message: images.length
      ? "Elige una imagen para incorporarla a tus candidatas."
      : "No se encontraron imágenes en los metadatos de esta página. Puedes subir el archivo autorizado.",
  };
}
export async function importPostImage(input: unknown, deps: Dependencies = {}) {
  const request = sourceImageRequestSchema.parse(input);
  if (!request.image || !request.license)
    throw new WorkflowError("Elige una imagen e indica autor y permiso de uso.", 422);
  const search = await searchPostImages(request.source, request.account, deps);
  if (!search.images.includes(request.image))
    throw new WorkflowError(
      "La imagen ya no pertenece al resultado de esta fuente. Busca de nuevo.",
      409,
    );
  // La URL siempre se vuelve a comprobar contra la fuente, nunca se acepta un destino arbitrario.
  const social = /(^|\.)(instagram\.com|facebook\.com|fb\.watch)$/.test(
    new URL(request.source).hostname,
  );
  const response = social
    ? await descargarSegura(request.image, [new URL(request.image).hostname], {
        limite: MAX_BYTES_IMAGEN,
        descargar: deps.download,
      })
    : await readAllowed(request.image, MAX_BYTES_IMAGEN, deps.download);
  if (response.estado >= 400) throw new WorkflowError("La imagen no está disponible.", 502);
  const metadata = await sharp(response.cuerpo, { limitInputPixels: 40000000 })
    .metadata()
    .catch(() => null);
  if (
    !metadata ||
    !["jpeg", "png", "webp"].includes(metadata.format ?? "") ||
    (metadata.pages ?? 1) > 1
  )
    throw new WorkflowError("Solo fotografías JPEG, PNG y WebP estáticas.", 422);
  if (Math.min(metadata.width ?? 0, metadata.height ?? 0) < 300)
    throw new WorkflowError(
      "La imagen es muy pequeña: se requieren al menos 300 px por lado.",
      422,
    );
  // Normalizar quita metadatos y limita tamaño, manteniendo la procedencia en el registro.
  const bytes = await sharp(response.cuerpo)
    .rotate()
    .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 92 })
    .toBuffer();
  const medio = await guardarMedio(bytes, {
    nombre: "foto-desde-fuente.jpg",
    procedencia: {
      origen: "fuente",
      nota: request.source,
      fuentes: [request.source, request.image],
    },
    licencia: request.license,
    generado: false,
  });
  return { id: medio.id, source: request.source };
}
