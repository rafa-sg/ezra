import test, { before } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Dependencias } from "../src/lib/granjas/pasos";

process.env.EZRA_DATA_DIR = path.resolve(`work/post-medida-${process.pid}-${Date.now()}`);
process.env.EZRA_TOKEN_KEY = Buffer.alloc(32, 5).toString("base64");
process.env.EZRA_GRANJAS_TRABAJADOR = "0";
const hayFfmpeg = process.env.PATH?.split(":").some((d) => existsSync(path.join(d, "ffmpeg"))) ?? false;

let pm: typeof import("../src/lib/granjas/post-medida");
before(async () => {
  await mkdir(process.env.EZRA_DATA_DIR!, { recursive: true });
  pm = await import("../src/lib/granjas/post-medida");
});

const respuestaIA = JSON.stringify({
  tipo: "anuncio",
  etiqueta: "",
  titular: "Pupusas 2×1 este viernes",
  variantesTitular: ["El viernes es de pupusas", "Trae a alguien: 2×1"],
  datoClave: "Solo viernes",
  texto: "Este viernes las pupusas van 2×1 🫓 Precio: [FALTA: precio]. Escríbenos para reservar.",
  hashtags: ["pupusas", "#ElSalvador", "#ElSalvador", "comida sv"],
  paleta: "volcan",
  faltantes: ["precio"],
});

test("post a medida: tipo del brief, prompt sin inventar datos y lectura de la respuesta", () => {
  assert.equal(pm.tipoDelBrief("Tipo: Evento\nDatos: sábado"), "evento");
  assert.equal(pm.tipoDelBrief("Datos: sábado"), null);
  const prompt = pm.promptPostMedida("Tipo: anuncio\nQué: pupusas 2x1", ["foto.jpg"], ["instagram"]);
  assert.match(prompt, /NO inventes precios/);
  assert.match(prompt, /\[FALTA: dato\]/);
  assert.match(prompt, /foto\.jpg/);
  const post = pm.leerPostMedida("```json\n" + respuestaIA + "\n```");
  assert.deepEqual(post.hashtags, ["#pupusas", "#ElSalvador", "#comidasv"]);
  assert.match(pm.textoPublicacion(post), /reservar\.\n\n#pupusas #ElSalvador #comidasv$/);
  assert.throws(() => pm.leerPostMedida("no es json"), /formato esperado/);
});

test("post a medida: de tus imágenes a la vista previa con texto y carrusel 1080×1350", { skip: !hayFfmpeg }, async () => {
  const almacen = await import("../src/lib/granjas/almacen");
  const medios = await import("../src/lib/granjas/medios");
  const ejecucion = await import("../src/lib/granjas/ejecucion");
  const publicacion = await import("../src/lib/granjas/publicacion");
  const { procesarUno } = await import("../src/lib/granjas/trabajador");

  const subir = async (nombre: string, color: string, tam: string) => {
    const archivo = path.join(process.env.EZRA_DATA_DIR!, nombre);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${color}:s=${tam}`, "-frames:v", "1", archivo]);
    return medios.guardarMedio(await readFile(archivo), { nombre, procedencia: { origen: "subida", nota: "Prueba" }, licencia: "Foto propia", generado: false });
  };
  const foto1 = await subir("pupusas.png", "orange", "1200x900");
  const foto2 = await subir("local.jpg", "green", "800x800");

  const granja = almacen.crearDesdeReceta("post_a_medida");
  const nodos = granja.grafo.nodos.map((n) =>
    n.tipo === "medios" ? { ...n, medios: [foto1.id, foto2.id] } : n.agente === "descripcion" ? { ...n, instrucciones: "Tipo: anuncio\nQué quiero comunicar: pupusas 2x1 el viernes" } : n,
  );
  const lista = almacen.actualizarGranja(granja.id, granja.revision, { grafo: { ...granja.grafo, nodos } });
  const e = ejecucion.iniciarEjecucion(lista.id, { confirmarIA: true, usuario: "u1", encargos: new Map() });

  const prompts: string[] = [];
  const deps = {
    generar: async (_encargo: unknown, prompt: string) => {
      prompts.push(prompt);
      return { texto: respuestaIA, busquedaHtml: "" };
    },
    recolectar: async () => [],
    renderizar: async () => { throw new Error("no se usa"); },
    usosLegado: async () => 0,
  } as unknown as Dependencias;
  const correr = async () => {
    for (let i = 0; i < 30; i++) if (!(await procesarUno("prueba-post", { dependencias: deps }))) return;
  };
  await correr();
  const nodo = (pred: (n: (typeof lista.grafo.nodos)[number]) => boolean) => lista.grafo.nodos.find(pred)!;
  const paso = (pred: (n: (typeof lista.grafo.nodos)[number]) => boolean) => ejecucion.pasosDe(e.id).find((p) => p.nodoId === nodo(pred).id)!;
  assert.equal(prompts.length, 1);
  assert.match(prompts[0], /pupusas\.png, local\.jpg/);
  const diseno = paso((n) => n.agente === "disenador_post");
  assert.equal(diseno.estado, "completado", diseno.detalle);
  assert.match(diseno.detalle, /Carrusel de 2/);

  ejecucion.aprobarRevision(paso((n) => n.tipo === "revision").id, { hechos: true, derechos: true, marca: true });
  await correr();
  const destinos = paso((n) => n.tipo === "publicacion");
  assert.equal(destinos.estado, "esperando_autorizacion", destinos.detalle);
  const pieza = publicacion.leerPieza(destinos.piezaId!);
  assert.match(pieza.contenido.textos.instagram, /\[FALTA: precio\]/);
  assert.match(pieza.contenido.textos.instagram, /#pupusas/);
  assert.equal(pieza.contenido.medios.length, 2);
  for (const m of pieza.contenido.medios) {
    const medio = medios.leerMedio(m.id);
    assert.equal(medio.ancho, 1080);
    assert.equal(medio.alto, 1350);
  }
});
