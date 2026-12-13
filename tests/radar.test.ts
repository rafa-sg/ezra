import test, { before } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { calcularMetricasEmergentes, resumirTopGanadores } from "../src/lib/radar/emergentes";

process.env.EZRA_DATA_DIR = path.resolve(`work/radar-${process.pid}-${Date.now()}`);
process.env.EZRA_TOKEN_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.EZRA_GRANJAS_TRABAJADOR = "0";
let almacen: typeof import("../src/lib/radar/almacen");
let diario: typeof import("../src/lib/radar/diario");
before(async () => {
  await mkdir(process.env.EZRA_DATA_DIR!, { recursive: true });
  almacen = await import("../src/lib/radar/almacen");
  diario = await import("../src/lib/radar/diario");
});

const ahora = new Date("2026-11-29T12:00:00Z");
const haceHoras = (h: number) => new Date(ahora.getTime() - h * 3_600_000).toISOString();

test("radar: un video reciente que supera 2.5× la mediana del perfil es emergente", () => {
  const m = calcularMetricasEmergentes({ publicado: haceHoras(10), vistas: 30_000, likes: 900, comentarios: 100 }, { medianaVistas: 5_000 }, ahora);
  assert.equal(m.horasDesdePublicacion, 10);
  assert.equal(m.vistasHora, 3_000);
  assert.equal(m.ratioDespegue, 6);
  assert.equal(m.clasificacion, "emergente");
  assert.ok(m.scoreEmergente > 0);
});

test("radar: volumen alto y viejo es viral; poco movimiento es normal; fechas raras no rompen", () => {
  assert.equal(calcularMetricasEmergentes({ publicado: haceHoras(24 * 20), vistas: 2_000_000 }, null, ahora).clasificacion, "viral");
  assert.equal(calcularMetricasEmergentes({ publicado: haceHoras(24 * 5), vistas: 800 }, { medianaVistas: 1_000 }, ahora).clasificacion, "normal");
  const raro = calcularMetricasEmergentes({ publicado: "no es fecha", vistas: 0 }, null, ahora);
  assert.equal(raro.horasDesdePublicacion, 1);
  assert.equal(raro.interaccion, 0);
});

test("radar: CRUD de nichos y perfiles, videos con métricas, top ganadores y purga a 30 días", () => {
  const nicho = almacen.crearNicho({ nombre: "Novelas coreanas", palabrasClave: ["kdrama", "doramas"] });
  assert.deepEqual(almacen.leerNicho(nicho.id)?.palabrasClave, ["kdrama", "doramas"]);
  const perfil = almacen.guardarPerfil({ nichoId: nicho.id, plataforma: "tiktok", handle: "@doramas", medianaVistas: 5_000 });
  assert.equal(almacen.listarPerfiles(nicho.id).length, 1);
  assert.equal(perfil.handle, "@doramas");

  const base = { nichoId: nicho.id, perfilId: perfil.id, plataforma: "tiktok" as const, url: "https://www.tiktok.com/@doramas/video/" };
  almacen.guardarVideoRadar({ ...base, externoId: "a", url: base.url + "a", titulo: "Despega", publicado: haceHoras(6), vistas: 40_000, expira: "2099-01-01T00:00:00Z" }, { medianaVistas: 5_000 }, ahora);
  almacen.guardarVideoRadar({ ...base, externoId: "b", url: base.url + "b", titulo: "Clásico", publicado: haceHoras(24 * 25), vistas: 900_000, expira: "2099-01-01T00:00:00Z" }, null, ahora);
  almacen.guardarVideoRadar({ ...base, externoId: "c", url: base.url + "c", titulo: "Caducado", publicado: haceHoras(24 * 40), vistas: 100, expira: "2026-11-01T00:00:00Z" }, null, ahora);

  const top = resumirTopGanadores(almacen.listarVideos({ nichoId: nicho.id }));
  assert.equal(top.totalAnalizados, 3);
  assert.deepEqual(top.emergentes.map((v) => v.titulo), ["Despega"]);
  assert.deepEqual(top.virales.map((v) => v.titulo), ["Clásico"]);

  assert.equal(almacen.purgarVideosCaducados(ahora), 1);
  assert.deepEqual(almacen.listarVideos({ nichoId: nicho.id }).map((v) => v.titulo).sort(), ["Clásico", "Despega"]);
});

test("laboratorio: las versiones se numeran solas y los experimentos quedan ligados a su versión", () => {
  const { familia, version } = almacen.crearFamilia({ nombre: "Historias de frutas", tipo: "guion", promptInicial: "Escribe una historia corta de una fresa." });
  assert.equal(version.version, 1);
  const v2 = almacen.crearNuevaVersion({ familiaId: familia.id, textoPrompt: "Abre con un giro en los primeros 3 s.", cambios: "gancho" });
  assert.equal(v2.version, 2);
  assert.deepEqual(almacen.listarVersiones(familia.id).map((v) => v.version).sort(), [1, 2]);
  almacen.guardarExperimento({ versionId: v2.id, calificacion: "funciono", vistas: 12_000, retencionPorcentaje: 61 });
  const exps = almacen.listarExperimentos(v2.id);
  assert.equal(exps.length, 1);
  assert.equal(exps[0].calificacion, "funciono");
  assert.throws(() => almacen.crearNuevaVersion({ familiaId: "00000000-0000-4000-8000-000000000000", textoPrompt: "x" }));
});

test("ciclo diario: sin YouTube conectado no se cae; anota el perfil que falló y sigue", async () => {
  const nicho = almacen.crearNicho({ nombre: "Drama y morbo" });
  almacen.guardarPerfil({ nichoId: nicho.id, plataforma: "youtube", handle: "@canal", canalId: "UC123" });
  const r = await diario.cicloRadar({ nichoId: nicho.id, purgar: false, ahora });
  assert.equal(r.nichos, 1);
  assert.equal(r.perfiles, 1);
  assert.equal(r.recolectados, 0);
  assert.equal(r.errores.length, 1);
  assert.match(r.errores[0].mensaje, /YouTube/);
});

test("palabras clave: limpia la respuesta de la IA (bloque json, #, duplicados, frases largas, tope de 8)", async () => {
  const { leerRespuestaPalabrasClave, sugerirPalabrasClave, promptPalabrasClave } = await import("../src/lib/radar/palabras-clave");
  const texto =
    'Aquí van:\n```json\n{"palabrasClave": ["#historia de frutas IA", "Historia de frutas IA", "fruit drama AI", "\\"novela de frutas\\"", "esta frase es demasiado larga para buscar en youtube", 7, "a", "frutas drama", "fruit love story", "frutas que hablan", "drama de frutas shorts", "AI fruit soap opera", "frutas novela"]}\n```';
  const lista = leerRespuestaPalabrasClave(texto);
  assert.deepEqual(lista.slice(0, 3), ["historia de frutas IA", "fruit drama AI", "novela de frutas"]);
  assert.equal(lista.length, 8);
  assert.ok(lista.every((p) => !/[#"]/.test(p) && p.split(" ").length <= 5));
  assert.throws(() => leerRespuestaPalabrasClave("no sé"), /palabras clave/);
  assert.match(promptPalabrasClave("Novelas de Frutas"), /«Novelas de Frutas»/);
  const sugeridas = await sugerirPalabrasClave("Novelas de Frutas", {
    generar: async () => ({ texto: '{"palabrasClave": ["novela de frutas", "fruit drama"]}', busquedaHtml: "" }),
  });
  assert.deepEqual(sugeridas, ["novela de frutas", "fruit drama"]);
});

test("despegue: sin promedio del canal queda en 0 (sin dato), nunca un 2.5× inventado", async () => {
  const sinBase = calcularMetricasEmergentes({ publicado: haceHoras(5), vistas: 50_000 }, null, ahora);
  assert.equal(sinBase.ratioDespegue, 0);
  const conBase = calcularMetricasEmergentes({ publicado: haceHoras(5), vistas: 50_000 }, { promedioVistas: 10_000 }, ahora);
  assert.equal(conBase.ratioDespegue, 5);
  assert.ok(conBase.scoreEmergente > sinBase.scoreEmergente);
  const { promediosDeCanales } = await import("../src/lib/radar/youtube-radar");
  const canal = "UC" + "a".repeat(22);
  const p = await promediosDeCanales([canal, canal, "malo"], async (url) => {
    assert.match(url, /channels\?part=statistics&id=UCa+$/);
    return { items: [{ id: canal, statistics: { viewCount: "1000000", videoCount: "200" } }] };
  });
  assert.equal(p.get(canal), 5000);
  assert.equal((await promediosDeCanales([canal], async () => { throw new Error("cuota"); })).size, 0);
  // El motivo ya no se pierde: el ciclo lo muestra en la recolección.
  const avisos: string[] = [];
  await promediosDeCanales([canal], async () => { throw new Error("cuota agotada"); }, (m) => avisos.push(m));
  assert.match(avisos[0] ?? "", /promedio de los canales: cuota agotada/);
  const otro = "UC" + "b".repeat(22);
  await promediosDeCanales([canal, otro], async () => ({ items: [{ id: canal, statistics: { viewCount: "10", videoCount: "2" } }] }), (m) => avisos.push(m));
  assert.match(avisos[1] ?? "", /1 de 2 canales/);
});

test("rastreo de nicho: también refresca los videos ya guardados que la búsqueda no trajo (despegue al día)", async () => {
  const { rastrearNichoYoutube } = await import("../src/lib/radar/youtube-radar");
  const nicho = almacen.crearNicho({ nombre: "Refresco", palabrasClave: ["frutas"] });
  const canal = "UC" + "c".repeat(22);
  const viejo = "viejoVideo1";
  // Guardado antes del cálculo del despegue: quedó en 0 («—»).
  almacen.guardarVideoRadar(
    { nichoId: nicho.id, plataforma: "youtube", externoId: viejo, url: `https://www.youtube.com/watch?v=${viejo}`, titulo: "Viejo", publicado: haceHoras(48), vistas: 1_000, expira: "2099-01-01T00:00:00Z", origenCaptura: "api_youtube" },
    null,
    ahora,
  );
  const pedidos: string[] = [];
  const responder = (cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status: 200, headers: { "Content-Type": "application/json" } });
  const video = (id: string, vistas: number) => ({ id, snippet: { title: id, channelTitle: "Canal", channelId: canal, publishedAt: haceHoras(48) }, statistics: { viewCount: String(vistas) } });
  const solicitar = async (url: string) => {
    pedidos.push(url);
    if (url.includes("/search?")) return responder({ items: [{ id: { videoId: "nuevoVideo1" } }] });
    if (url.includes("/videos?")) return responder({ items: [video("nuevoVideo1", 9_000), video(viejo, 6_000)] });
    if (url.includes("/channels?")) return responder({ items: [{ id: canal, statistics: { viewCount: "300000", videoCount: "100" } }] });
    return responder({});
  };
  const r = await rastrearNichoYoutube({ id: nicho.id, nombre: nicho.nombre, palabrasClave: ["frutas"], ventanaDias: 7 }, { acceso: "x" }, solicitar, ahora);
  assert.equal(r.length, 2);
  const detalle = pedidos.find((u) => u.includes("/videos?")) ?? "";
  assert.match(decodeURIComponent(detalle), /nuevoVideo1,viejoVideo1/);
  const guardado = almacen.listarVideos({ nichoId: nicho.id }).find((v) => v.externoId === viejo);
  assert.equal(guardado?.vistas, 6_000);
  assert.equal(guardado?.ratioDespegue, 2); // 6.000 ÷ promedio del canal 3.000
});

test("versión propia: el video del Laboratorio pasa por tu revisión y deja la vista previa lista, sin publicar", { skip: !process.env.PATH?.split(":").some((d) => existsSync(path.join(d, "ffmpeg"))) }, async () => {
  const { execFileSync } = await import("node:child_process");
  const { readFile } = await import("node:fs/promises");
  const medios = await import("../src/lib/granjas/medios");
  const ejecucion = await import("../src/lib/granjas/ejecucion");
  const publicacion = await import("../src/lib/granjas/publicacion");
  const { procesarUno } = await import("../src/lib/granjas/trabajador");
  const { enviarVersionPropia, granjaVersionesPropias } = await import("../src/lib/radar/enviar");

  const archivo = path.join(process.env.EZRA_DATA_DIR!, "prototipo.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=108x192:d=1", "-pix_fmt", "yuv420p", archivo]);
  const video = await medios.guardarMedio(await readFile(archivo), {
    nombre: "prototipo.mp4",
    procedencia: { origen: "render", nota: "Prueba", herramienta: "ffmpeg" },
    licencia: "Prototipo interno de laboratorio",
    generado: true,
  });

  assert.throws(() => enviarVersionPropia({ medioId: video.id, texto: "  ", canales: ["tiktok"], usuario: "u1" }), /texto/);
  const { granja, ejecucion: e } = enviarVersionPropia({ medioId: video.id, texto: "La fresa que lo perdió todo 🍓 #historias", canales: ["tiktok", "instagram"], usuario: "u1" });
  assert.equal(granjaVersionesPropias().id, granja.id, "reutiliza la misma granja");

  const correr = async () => {
    for (let i = 0; i < 20; i++) if (!(await procesarUno("prueba-radar"))) return;
  };
  await correr();
  const nodo = (tipo: string) => granja.grafo.nodos.find((n) => n.tipo === tipo)!;
  const paso = (tipo: string) => ejecucion.pasosDe(e.id).find((p) => p.nodoId === nodo(tipo).id)!;
  assert.equal(paso("revision").estado, "en_revision");
  assert.notEqual(paso("publicacion")?.estado, "esperando_autorizacion", "sin tu revisión no hay vista previa");

  ejecucion.aprobarRevision(paso("revision").id, { hechos: true, derechos: true, marca: true });
  await correr();
  const destinos = paso("publicacion");
  assert.equal(destinos.estado, "esperando_autorizacion");
  const pieza = publicacion.leerPieza(destinos.piezaId!);
  assert.equal(pieza.contenido.textos.tiktok, "La fresa que lo perdió todo 🍓 #historias");
  assert.deepEqual(pieza.contenido.medios.map((m) => m.id), [video.id]);
  assert.deepEqual([...pieza.contenido.canales].sort(), ["instagram", "tiktok"]);
  assert.equal(pieza.contenido.divulgaciones.imagenGenerada, true);
});

const hayFfmpegRadar = process.env.PATH?.split(":").some((d) => existsSync(path.join(d, "ffmpeg"))) ?? false;
const guionPrueba = {
  titulo: "La fresa que lo perdió todo",
  gancho0a3s: "Nadie en el frutero sabía lo que la fresa escondía",
  duracionTotalSegundos: 5,
  escenas: [
    { numero: 1, segundos: 3, textoPantalla: "Todo empezó con un secreto", narracion: "", promptVisual: "Una fresa nerviosa en un frutero" },
    { numero: 2, segundos: 2, textoPantalla: "", narracion: "", promptVisual: "El plátano la mira con sospecha" },
  ],
  llamadaAccion: "Sigue para la parte 2",
};

test("render del Laboratorio: tiempos por escena y capas de texto dentro de las zonas seguras", async () => {
  const { tiemposEscenas, capasGuion, argumentosPrototipo } = await import("../src/lib/radar/render-prototipo");
  const { dentroDeZonaSegura } = await import("../src/lib/granjas/clips-render");
  assert.deepEqual(tiemposEscenas(guionPrueba).tramos.map((t) => [t.inicio, t.fin]), [[0, 3], [3, 5]]);
  const capas = capasGuion(guionPrueba);
  assert.deepEqual(capas.map((c) => [c.tipo, c.inicio, c.fin]), [["gancho", 0, 3], ["subtitulo", 0, 3]]);
  assert.ok(capas.every((c) => dentroDeZonaSegura(c.caja)));
  const args = argumentosPrototipo(
    [{ segundos: 3, medio: { mime: "image/png" }, archivo: "a.png" }, { segundos: 2, medio: null, archivo: null }],
    capas.map((capa, i) => ({ capa, archivo: `c${i}.png` })),
    5,
    "out.mp4",
  );
  assert.ok(!args.join(" ").includes("drawtext"), "sin drawtext: el ffmpeg de Homebrew no lo trae");
  assert.ok(args.includes("-loop") && args.join(" ").includes("color=c=0x0f172a"));
});

test("imágenes por escena: si Gemini no tiene cuota usa Astra y guarda la imagen como IA", { skip: !hayFfmpegRadar }, async () => {
  const { execFileSync } = await import("node:child_process");
  const { readFile } = await import("node:fs/promises");
  const { generarImagenEscena, promptImagenEscena } = await import("../src/lib/radar/escenas");
  const png = path.join(process.env.EZRA_DATA_DIR!, "escena.png");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=90x160", "-frames:v", "1", png]);
  const bytes = await readFile(png);
  assert.match(promptImagenEscena("Una fresa"), /No text/);
  const pedidos: string[] = [];
  const medio = await generarImagenEscena("Una fresa nerviosa", { titulo: guionPrueba.titulo, numero: 1 }, {
    gemini: async () => { throw new Error("429 quota exceeded"); },
    astra: async (p) => { pedidos.push(p); return { bytes, mime: "image/png" }; },
  });
  assert.equal(pedidos.length, 1);
  assert.equal(medio.generado, true);
  assert.equal(medio.procedencia.origen, "ia");
  await assert.rejects(generarImagenEscena("  ", { titulo: "x", numero: 1 }), /descripción visual/);
});

test("render del Laboratorio con ffmpeg: imagen en la escena 1, fondo liso en la 2, 5 s en 1080×1920", { skip: !hayFfmpegRadar }, async () => {
  const { execFileSync } = await import("node:child_process");
  const { readFile } = await import("node:fs/promises");
  const medios = await import("../src/lib/granjas/medios");
  const { renderizarPrototipoVertical } = await import("../src/lib/radar/render-prototipo");
  const png = path.join(process.env.EZRA_DATA_DIR!, "escena-render.png");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=orange:s=400x300", "-frames:v", "1", png]);
  const imagen = await medios.guardarMedio(await readFile(png), {
    nombre: "escena.png",
    procedencia: { origen: "ia", nota: "Prueba" },
    licencia: "Imagen IA de prueba",
    generado: true,
  });
  const video = await renderizarPrototipoVertical(guionPrueba, [imagen.id, null]);
  assert.equal(video.mime, "video/mp4");
  assert.equal(video.ancho, 1080);
  assert.equal(video.alto, 1920);
  assert.ok(Math.abs((video.duracion ?? 0) - 5) < 1);
  assert.equal(video.licencia, "Imagen IA de prueba");
  assert.equal(video.generado, true);
});

test("Radar: invalid_grant marca el canal compartido, evita reintentos y permite rastrear tras reconectar", async () => {
  const connections = await import("../src/lib/granjas/conexiones");
  const { estadoConectoresRedes } = await import("../src/lib/radar/multired");
  process.env.YOUTUBE_CLIENT_ID = "test";
  process.env.YOUTUBE_CLIENT_SECRET = "test";
  const niche = almacen.crearNicho({ nombre: "black clover" });
  const authorize = async () => {
    const url = new URL(connections.iniciarOAuth("youtube", "test-owner"));
    return connections.completarOAuth("youtube", { estado: url.searchParams.get("state"), usuario: "test-owner", error: null, codigo: "test" });
  };
  let rejected = false;
  let requests = 0;
  let searches = 0;
  connections.usarRedDePrueba(async url => {
    if (url.endsWith("/token")) {
      requests++;
      return rejected ? Response.json({ error: "invalid_grant" }, { status: 400 }) :
        Response.json({ access_token: "test", refresh_token: "test-refresh", expires_in: 3600 });
    }
    if (url.includes("/channels?")) return Response.json({ items: [{ id: "UC-test", snippet: { title: "Canal" } }] });
    if (url.includes("/search?")) {
      searches++;
      assert.equal(new URL(url).searchParams.get("q"), "black clover");
      return Response.json({ items: [{ id: { videoId: "AbCdEf01234" } }] });
    }
    assert.ok(url.includes("/videos?"));
    return Response.json({ items: [{ id: "AbCdEf01234", snippet: { title: "Prueba", publishedAt: ahora.toISOString() }, statistics: { viewCount: "10" } }] });
  });
  const scan = () => diario.cicloRadar({ nichoId: niche.id, purgar: false, ahora });
  try {
    const channel = await authorize();
    connections.guardarSecretoRenovado(channel.id!, { acceso: "old", refresco: "test", expiraAcceso: "2000-01-01T00:00:00Z" });
    rejected = true;
    const failed = await scan();
    assert.equal(failed.recolectados, 0);
    assert.match(failed.errores[0].mensaje, /autorizar el canal compartido/);
    assert.equal(estadoConectoresRedes().youtube.conectado, false);
    assert.equal(estadoConectoresRedes().youtube.requiereReconexion, true);
    await scan();
    assert.equal(requests, 2);
    assert.equal(searches, 0);
    rejected = false;
    assert.equal((await authorize()).id, channel.id);
    assert.equal(estadoConectoresRedes().youtube.conectado, true);
    const recovered = await scan();
    assert.deepEqual(recovered.errores, []);
    assert.equal(recovered.recolectados, 1);
    assert.equal(almacen.listarVideos({ nichoId: niche.id })[0].titulo, "Prueba");
  } finally { connections.usarRedDePrueba(undefined); }
});
