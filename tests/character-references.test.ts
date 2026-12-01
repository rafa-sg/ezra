import test, { before } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import sharp from "sharp";
process.env.EZRA_DATA_DIR = path.resolve(`work/character-references-${process.pid}-${Date.now()}`);
let mediaId: string;
let photo: Buffer;
before(async () => {
  await mkdir(process.env.EZRA_DATA_DIR!, { recursive: true });
  photo = await sharp({ create: { width: 320, height: 400, channels: 3, background: "#798ab1" } })
    .png()
    .toBuffer();
  const { guardarMedio } = await import("../src/lib/granjas/medios");
  mediaId = (
    await guardarMedio(photo, {
      nombre: "referencia-fixture.png",
      procedencia: { origen: "subida", nota: "Referencia ficticia de prueba" },
      licencia: "Material de prueba",
      generado: false,
    })
  ).id;
});
test("character references: normalize actual image bytes and apply identity without contradicting the request", async () => {
  const { prepareCharacterImages } = await import("../src/lib/radar/personaje");
  const { promptImagenEscena, generarImagenEscena } = await import("../src/lib/radar/escenas");
  const reference = {
    name: "Rodrigo",
    instructions: "Conservar lentes y cabello",
    mediaIds: [mediaId],
  };
  const images = await prepareCharacterImages(reference);
  assert.equal(images.length, 1);
  assert.equal((await sharp(images[0].bytes).metadata()).format, "jpeg");
  assert.match(
    promptImagenEscena("Rodrigo explica las uvas", reference),
    /CHARACTER IDENTITY REFERENCE: Rodrigo/,
  );
  assert.ok(!promptImagenEscena("Rodrigo", reference).includes("No real or famous people"));
  await assert.rejects(prepareCharacterImages({ ...reference, name: "" }), /nombre/);
  const previous = process.env.EZRA_PRODUCCION_IA;
  process.env.EZRA_PRODUCCION_IA = "0";
  try {
    const generated = await generarImagenEscena(
      "Rodrigo explica las uvas",
      { titulo: "Prueba", numero: 1, characterReference: reference },
      {
        astra: async (prompt, refs) => {
          assert.match(prompt, /Rodrigo/);
          assert.equal(refs?.length, 1);
          assert.ok(refs![0].bytes.length > 0);
          return { bytes: await sharp(photo).flop().modulate({ brightness: 0.8 }).png().toBuffer(), mime: "image/png" };
        },
      },
    );
    assert.deepEqual(generated.procedencia.fuentes, [mediaId]);
  } finally {
    if (previous === undefined) delete process.env.EZRA_PRODUCCION_IA;
    else process.env.EZRA_PRODUCCION_IA = previous;
  }
});
test("Astra image references: attach files, keep 9:16 and clean temporary photos", async () => {
  const { generarImagenAstra } = await import("../src/lib/ia/astra-imagen");
  const folder = path.join(process.env.EZRA_DATA_DIR!, "generated");
  const session = "11111111-1111-4111-8111-111111111111";
  let referencePath = "";
  const result = await generarImagenAstra("Rodrigo", {
    binario: "/fixture/codex",
    carpetaImagenes: folder,
    aspecto: "9:16",
    referencias: [{ bytes: photo, mime: "image/png" }],
    ejecutar: async (_binary, args, input) => {
      if (args[0] === "login") return "Logged in using ChatGPT";
      referencePath = args[args.indexOf("--image") + 1];
      assert.deepEqual(await readFile(referencePath), photo);
      assert.match(input, /proporción 9:16/);
      assert.match(input, /imágenes adjuntas/);
      await mkdir(path.join(folder, session), { recursive: true });
      await writeFile(path.join(folder, session, "output.png"), photo);
      return `session id: ${session}\nLISTO`;
    },
  });
  assert.equal(result.mime, "image/png");
  await assert.rejects(stat(referencePath), /ENOENT/);
});
test("Gemini image references: real bytes are inline parts, alongside the scene prompt", async () => {
  const { usarGeminiDePrueba, generarImagenGemini } = await import("../src/lib/ia/gemini");
  usarGeminiDePrueba(async (request) => {
    const contents = request.contents as {
      parts: { text?: string; inlineData?: { data: string; mimeType: string } }[];
    }[];
    assert.equal(contents[0].parts[0].text, "Escena de Rodrigo");
    assert.deepEqual(Buffer.from(contents[0].parts[1].inlineData!.data, "base64"), photo);
    return {
      candidates: [
        {
          groundingMetadata: {},
          content: {
            parts: [{ inlineData: { data: photo.toString("base64"), mimeType: "image/png" } }],
          },
        },
      ],
    };
  });
  try {
    const generated = await generarImagenGemini(
      { origen: "granja", paso: "Prueba" },
      "Escena de Rodrigo",
      { referencias: [{ bytes: photo, mime: "image/png" }], aspecto: "9:16" },
    );
    assert.deepEqual(generated.bytes, photo);
  } finally {
    usarGeminiDePrueba(undefined);
  }
});
