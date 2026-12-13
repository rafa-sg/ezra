import assert from "node:assert/strict";
import { test } from "node:test";
import path from "node:path";
import type { Equipo } from "../src/lib/equipo/modelo";
process.env.EZRA_DATA_DIR = path.resolve("work", `youtube-manual-${process.pid}-${Date.now()}`);
process.env.EZRA_TOKEN_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.EZRA_GRANJAS_TRABAJADOR = "0";
const team: Equipo = {
  rol: "propietario",
  miembroId: "tester",
  espacioId: "spotmi",
  secciones: ["apps", "granjas", "encargos"],
  soloLectura: false,
};

test("subida manual verificada por canal y video, incluso fuera de los recientes", async (t) => {
  const { base } = await import("../src/lib/granjas/db");
  const { cifrar } = await import("../src/lib/granjas/cripto");
  const { usarRedDePrueba } = await import("../src/lib/granjas/conexiones");
  const { youtubeVideoId, linkManualVideo, manualLibrary, measureManualLink, unlinkManualVideo } =
    await import("../src/lib/granjas/youtube-manual");
  const { recordVideoExport, recordAssignmentExport, approvedVersions } =
    await import("../src/lib/granjas/approved-exports");
  const { crearEncargo } = await import("../src/lib/produccion/modelo");
  const { crearDesdeReceta } = await import("../src/lib/granjas/almacen");
  const { guardarPiezaNueva, aprobarPieza, editarPieza } =
    await import("../src/lib/granjas/publicacion");
  const { contenidoPiezaSchema } = await import("../src/lib/granjas/pieza");
  const db = base();
  const ids = [crypto.randomUUID(), crypto.randomUUID()];
  for (const [i, id] of ids.entries())
    db.prepare(
      `insert into conexiones (id,canal,cuenta_id,alcance,estado,identidad,token_cifrado,creado,actualizado)
      values (?,'youtube',?,'compartida','restringida',?,?,'now','now')`,
    ).run(
      id,
      `UC${i}`,
      JSON.stringify({ id: `UC${i}`, nombre: "Canal" }),
      cifrar({ acceso: "fixture" + i }),
    );
  const videoId = "Abcde1234-x";
  for (const link of [
    `https://youtu.be/${videoId}?si=demo`,
    `https://www.youtube.com/shorts/${videoId}`,
    `https://studio.youtube.com/video/${videoId}/edit`,
  ])
    assert.equal(youtubeVideoId(link), videoId);
  for (const link of [
    "https://youtube.com.example/watch?v=" + videoId,
    "https://youtu.be/a",
    "https://example.com",
    "https://youtube.com/watch?v=" + videoId + "&v=x",
  ])
    assert.throws(() => youtubeVideoId(link));
  const calls: string[] = [];
  let returnedChannel = "UC0";
  let likes: string | undefined = undefined;
  usarRedDePrueba(async (url, init) => {
    const u = new URL(url);
    calls.push(u.pathname);
    assert.equal(init?.method ?? "GET", "GET");
    assert.equal(u.origin, "https://www.googleapis.com");
    const channel =
      new Headers(init?.headers).get("Authorization") === "Bearer fixture0" ? "UC0" : "UC1";
    if (u.pathname.endsWith("/channels")) {
      assert.equal(u.searchParams.get("mine"), "true");
      return Response.json({ items: [{ id: channel }] });
    }
    assert.equal(u.pathname, "/youtube/v3/videos");
    assert.equal(u.searchParams.get("id"), videoId);
    return Response.json({
      items: [
        {
          id: videoId,
          snippet: { channelId: returnedChannel, title: "Mi video" },
          status: { privacyStatus: "unlisted" },
          statistics: { viewCount: "0", likeCount: likes },
        },
      ],
    });
  });
  t.after(() => usarRedDePrueba(undefined));
  const farm = crearDesdeReceta("clips");
  const content = contenidoPiezaSchema.parse({
    titulo: "Mi pieza",
    textos: { youtube: "", instagram: "Texto" },
    canales: ["youtube"],
    medios: [
      {
        id: crypto.randomUUID(),
        mime: "video/mp4",
        sha256: "d".repeat(64),
        generado: false,
        licencia: "propia",
      },
    ],
    enlaces: [],
    programacion: { tipo: "ahora" },
    divulgaciones: { creditos: "", imagenGenerada: false },
    spotmi: { titulo: "", fecha: "", lugar: "", departamento: "", fuente: "" },
    fuentes: [],
  });
  const piece = guardarPiezaNueva(farm.id, null, null, content);
  const media = content.medios[0];
  assert.throws(() => recordVideoExport(piece.id, 1, media.id, media.sha256), /cambió/);
  assert.equal((await approvedVersions(["piece"])).length, 0);
  aprobarPieza(piece.id, piece.hash, { hechos: true, derechos: true, marca: true });
  const legacy = await manualLibrary(ids[0], team);
  assert.equal(legacy.options[0].exportedAt, null);
  assert.throws(() => recordVideoExport(piece.id, 2, media.id, media.sha256));
  recordVideoExport(piece.id, 1, media.id, media.sha256);
  const link = "https://www.youtube.com/watch?v=" + videoId;
  const key = (await manualLibrary(ids[0], team)).options[0].key;
  assert.equal(key, legacy.options[0].key);
  const read = await linkManualVideo(ids[0], team, link, key);
  assert.deepEqual([read.views, read.likes, read.visibility], [0, null, "unlisted"]);
  await Promise.all([
    linkManualVideo(ids[0], team, link, key),
    linkManualVideo(ids[0], team, link, key),
  ]);
  const edit = editarPieza(piece.id, 1, { ...content, medios: [], titulo: "Versión modificada" });
  assert.equal(edit.version, 2);
  assert.equal((await manualLibrary(ids[0], team)).links[0].version, 1);
  assert.equal((await manualLibrary(ids[0], team)).links.length, 1);
  assert.equal((await manualLibrary(ids[1], team)).links.length, 0);
  await assert.rejects(linkManualVideo(ids[1], team, link, key), /no encontró/);
  await assert.rejects(
    linkManualVideo(ids[0], { ...team, soloLectura: true }, link, key),
    /solo lectura/,
  );
  await assert.rejects(linkManualVideo(ids[0], team, link, "piece/bogus"), /versión aprobada/);
  const brief = crearEncargo({
    titulo: "Guion de prueba",
    agente: "redactor_ig",
    proveedor: "claude",
    canales: ["youtube"],
    encargo: "Prueba",
    resultado: "Texto",
    fuentes: [],
    fechaPrevista: "",
  });
  recordAssignmentExport({ ...brief, estado: "aprobado" });
  const secondKey = (await manualLibrary(ids[0], team)).options.find(
    (v) => v.source === "assignment",
  )!.key;
  await assert.rejects(linkManualVideo(ids[0], team, link, secondKey), /otra versión/);
  const limited = { ...team, secciones: ["apps" as const] };
  assert.deepEqual((await manualLibrary(ids[0], limited)).links, []);
  await assert.rejects(measureManualLink(ids[0], limited, videoId), /no disponible/);
  likes = "3";
  assert.equal((await measureManualLink(ids[0], team, videoId)).likes, 3);
  returnedChannel = "other";
  await assert.rejects(measureManualLink(ids[0], team, videoId), /no encontró/);
  assert.equal(db.prepare("select count(*) as n from trabajos").get()!.n, 0);
  assert.equal(db.prepare("select count(*) as n from recibos").get()!.n, 0);
  unlinkManualVideo(ids[0], team, videoId);
  assert.deepEqual((await manualLibrary(ids[0], team)).links, []);
  assert.ok(calls.length > 0);
});
