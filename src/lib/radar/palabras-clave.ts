import { z } from "zod";
import { WorkflowError } from "../workflow";
import { crearEncargo } from "../produccion/modelo";
import { generarLocal, type EntregaIA } from "../produccion/proveedores";

export const MAX_PALABRAS_CLAVE = 8;

/** Lo que la búsqueda de YouTube usa tal cual: frases cortas, sin #, comillas ni signos. */
export function limpiarPalabrasClave(lista: unknown[]): string[] {
  const vistas = new Set<string>();
  const salida: string[] = [];
  for (const crudo of lista) {
    if (typeof crudo !== "string") continue;
    const p = crudo
      .replace(/[#"“”«»|]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 50)
      .trim();
    const clave = p.toLocaleLowerCase("es");
    if (p.length < 2 || p.split(" ").length > 5 || vistas.has(clave)) continue;
    vistas.add(clave);
    salida.push(p);
    if (salida.length === MAX_PALABRAS_CLAVE) break;
  }
  return salida;
}

export function promptPalabrasClave(nombre: string, idioma = "es") {
  return `Eres especialista en tendencias de video corto (YouTube Shorts, TikTok, Reels).
Nicho: «${nombre}». Idioma principal del público: ${idioma}.

Propón ${MAX_PALABRAS_CLAVE} palabras clave para encontrar en YouTube los videos de este nicho que más se ven ahora.
Reglas:
- Lo que la gente escribe de verdad en el buscador: de 1 a 4 palabras cada una.
- Mezcla: unas 5 en español y 3 en inglés (muchos nichos virales se mueven en inglés).
- Incluye el término genérico del formato o género (p. ej. «drama», «historia», «shorts», «IA») cuando aplique.
- Nada de hashtags, comillas, frases largas ni nombres de canales inventados.
- La primera debe ser la más amplia y la última la más específica.

Responde solo con JSON: {"palabrasClave": ["...", "..."]}`;
}

const respuestaSchema = z.object({ palabrasClave: z.array(z.unknown()).min(1) });

/** Extrae {"palabrasClave": [...]} aunque la IA lo envuelva en texto o en un bloque ```json. */
export function leerRespuestaPalabrasClave(texto: string): string[] {
  const bloque = texto.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1] ?? texto;
  const inicio = bloque.indexOf("{");
  const fin = bloque.lastIndexOf("}");
  let datos: unknown = null;
  if (inicio !== -1 && fin > inicio) {
    try {
      datos = JSON.parse(bloque.slice(inicio, fin + 1));
    } catch {
      datos = null;
    }
  }
  const r = respuestaSchema.safeParse(datos);
  const lista = r.success ? limpiarPalabrasClave(r.data.palabrasClave) : [];
  if (!lista.length) throw new WorkflowError("La IA no devolvió palabras clave útiles. Inténtalo otra vez.", 502);
  return lista;
}

/** Sugiere palabras clave para un nicho con la IA local de esta Mac (Claude o Astra). */
export async function sugerirPalabrasClave(
  nombre: string,
  opciones: { idioma?: string; proveedor?: "claude" | "astra"; generar?: (prompt: string) => Promise<EntregaIA> } = {},
): Promise<string[]> {
  const { idioma = "es", proveedor = "claude" } = opciones;
  const prompt = promptPalabrasClave(nombre.trim(), idioma);
  const generar =
    opciones.generar ??
    ((p: string) =>
      generarLocal(
        crearEncargo({
          titulo: `Palabras clave · ${nombre}`,
          agente: "virales",
          proveedor,
          canales: ["youtube"],
          encargo: "Sugerir palabras clave de búsqueda para un nicho del Radar viral.",
          resultado: "",
          fuentes: [],
          fechaPrevista: "",
        }),
        { prompt: p, contexto: { origen: "granja", paso: "Radar · Palabras clave" } },
      ));
  return leerRespuestaPalabrasClave((await generar(prompt)).texto);
}
