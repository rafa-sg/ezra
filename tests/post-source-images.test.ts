import test, { before } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import sharp from "sharp";
import type { Respuesta } from "../src/lib/granjas/fuentes";
process.env.EZRA_DATA_DIR = path.resolve(
  `work/post-source-images-test-${process.pid}-${Date.now()}`,
);
let service: typeof import("../src/lib/granjas/post-source-images");
before(async () => {
  service = await import("../src/lib/granjas/post-source-images");
});
const response = (url: string, text: string, tipo = "text/html", estado = 200): Respuesta => ({
  url,
  tipo,
  estado,
  cuerpo: Buffer.from(text),
});
test("post images: page metadata, explicit permission and verified source membership", async () => {
  const bytes = await sharp({
    create: { width: 640, height: 480, channels: 3, background: "#a1b2c3" },
  })
    .png()
    .toBuffer();
  const calls: string[] = [];
  const download = async (url: URL) => {
    calls.push(url.pathname);
    if (url.pathname === "/robots.txt")
      return response(url.href, "User-agent: *\nDisallow: /private", "text/plain");
    if (url.pathname === "/photo.png")
      return { url: url.href, cuerpo: bytes, tipo: "image/png", estado: 200 };
    return response(url.href, '<meta property="og:image" content="/photo.png"><h1>Una fuente</h1>');
  };
  const source = "https://source.example/article";
  const search = await service.searchPostImages(source, "", { download });
  assert.deepEqual(search.images, ["https://source.example/photo.png"]);
  assert.ok(!calls.includes("/photo.png"), "buscar metadatos no descarga fotos");
  await assert.rejects(
    service.importPostImage(
      { action: "import", source, authorized: true, image: search.images[0], license: "" },
      { download },
    ),
    /permiso/,
  );
  await assert.rejects(
    service.importPostImage(
      {
        action: "import",
        source,
        authorized: true,
        image: "https://other.example/private.png",
        license: "Propia",
      },
      { download },
    ),
    /no pertenece/,
  );
  const imported = await service.importPostImage(
    {
      action: "import",
      source,
      authorized: true,
      image: search.images[0],
      license: "Propia, autorizada para Spotmi",
    },
    { download },
  );
  const media = await import("../src/lib/granjas/medios");
  assert.equal(media.leerMedio(imported.id).licencia, "Propia, autorizada para Spotmi");
  assert.deepEqual(media.leerMedio(imported.id).procedencia.fuentes, [source, search.images[0]]);
});
test("post images: robots denials, unavailable robots and social sources never fall back to scraping", async () => {
  let pageRead = false;
  const download = async (url: URL) => {
    if (url.pathname === "/robots.txt")
      return response(url.href, "User-agent: *\nDisallow: /blocked", "text/plain");
    pageRead = true;
    return response(url.href, "");
  };
  await assert.rejects(
    service.searchPostImages("https://source.example/blocked", "", { download }),
    /robots/,
  );
  assert.equal(pageRead, false);
  await assert.rejects(
    service.searchPostImages("https://source.example/allowed", "", {
      download: async (url) => response(url.href, "", "text/plain", 503),
    }),
    /robots/,
  );
  const social = async () => ({
    accesible: false as const,
    publicacion: {
      plataforma: "instagram" as const,
      url: "https://www.instagram.com/p/ABCDEF/",
      codigo: "ABCDEF",
      cuentaEnUrl: null,
    },
    motivo: "Cuenta sin acceso",
  });
  const result = await service.searchPostImages("https://www.instagram.com/p/ABCDEF/", "", {
    social,
    download: async () => {
      throw new Error("No debe leer HTML");
    },
  });
  assert.equal(result.message, "Cuenta sin acceso");
  assert.deepEqual(result.images, []);
});
