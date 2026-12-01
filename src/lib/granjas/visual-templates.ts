/** Operaciones reales de creación que corresponden a las demostraciones de la galería. */
export const visualTemplates = {
  post: { requirement: "Procedimiento guiado: tus fotos, referencias, recorte, título, revisión y exportación manual para Instagram, Facebook y WhatsApp.", request: { accion: "crear", datos: { nombre: "Posts para redes", objetivo: "Preparar posts con tus imágenes: reunir fuentes, validar fotos, elegir referencias, recortar, titular, revisar mejoras y exportar la versión aprobada.", formato: "publicacion", canales: [], politicaFuentes: { dominios: [], maxFuentesPorPaso: 5 }, ajustes: { zonaHoraria: "America/El_Salvador", purpose: "instagram_post" } }, grafo: { nodos: [], aristas: [] } } },
  clips: { requirement: "Incluye referencias, material, selección de momentos, render y revisión. Requiere video propio o autorizado, referencia aprobada, FFmpeg y Gemini para analizar momentos. No genera movimiento desde texto.", request: { accion: "receta", clave: "clips" } },
  virales: { requirement: "Incluye Radar, análisis, guion y revisión. Configura un nicho y las conexiones de lectura. No genera el video final.", request: { accion: "receta", clave: "radar_viral" } },
  eventos: { requirement: "Incluye búsqueda, verificación e imagen. Revisa las fuentes autorizadas y la disponibilidad de Gemini antes de ejecutar.", request: { accion: "receta", clave: "eventos_el_salvador" } },
} as const;
export type VisualTemplateKind = keyof typeof visualTemplates;
