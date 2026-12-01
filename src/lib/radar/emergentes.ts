import type { ClasificacionRadar, VideoRadar } from "./modelo";

export type MetricasCalculadas = {
  horasDesdePublicacion: number;
  vistasHora: number;
  vistasDia: number;
  interaccion: number;
  ratioDespegue: number;
  scoreEmergente: number;
  clasificacion: ClasificacionRadar;
};

export type BaselinePerfil = {
  promedioVistas?: number;
  medianaVistas?: number;
};

/**
 * Cálculo matemático local ($0, sin IA) de aceleración y detección de emergentes.
 */
export function calcularMetricasEmergentes(
  datos: {
    publicado: string | Date;
    vistas: number;
    likes?: number | null;
    comentarios?: number | null;
  },
  baseline?: BaselinePerfil | null,
  ahora = new Date(),
): MetricasCalculadas {
  const pubTime = typeof datos.publicado === "string" ? Date.parse(datos.publicado) : datos.publicado.getTime();
  const diffMs = Math.max(0, ahora.getTime() - (Number.isFinite(pubTime) ? pubTime : ahora.getTime()));
  const horasDesdePublicacion = Math.max(1, Math.round((diffMs / 3_600_000) * 10) / 10);
  const dias = Math.max(1, diffMs / 86_400_000);

  const vistas = Math.max(0, datos.vistas || 0);
  const likes = Math.max(0, datos.likes || 0);
  const comentarios = Math.max(0, datos.comentarios || 0);

  const vistasHora = Math.round((vistas / horasDesdePublicacion) * 10) / 10;
  const vistasDia = Math.round(vistas / dias);
  const interaccion = vistas > 0 ? (likes + comentarios) / vistas : 0;

  // Mediana o promedio de la cuenta para detectar anomalías
  const baseVistas = baseline?.medianaVistas && baseline.medianaVistas > 0
    ? baseline.medianaVistas
    : baseline?.promedioVistas && baseline.promedioVistas > 0
    ? baseline.promedioVistas
    : 0;

  // 0 = sin dato: no hay promedio del canal o perfil con qué comparar. No se inventa un valor.
  const ratioDespegue = baseVistas > 0 ? Math.round((vistas / baseVistas) * 100) / 100 : 0;
  const multiplicadorDespegue = ratioDespegue > 0 ? Math.min(5, Math.max(0.5, ratioDespegue)) : 1;

  // Factor de recencia (más peso si despegó en las últimas 24-72h)
  let factorRecencia = 1.0;
  if (horasDesdePublicacion <= 24) {
    factorRecencia = 2.5;
  } else if (horasDesdePublicacion <= 72) {
    factorRecencia = 1.8;
  } else if (horasDesdePublicacion <= 168) {
    factorRecencia = 1.2;
  } else if (horasDesdePublicacion <= 720) {
    factorRecencia = 0.8;
  } else {
    factorRecencia = 0.5;
  }

  const scoreRaw =
    (vistasHora * 1.5 + vistasDia * 0.05 + interaccion * 1000) *
    factorRecencia *
    multiplicadorDespegue;

  const scoreEmergente = Math.round(scoreRaw * 10) / 10;

  // Clasificación honesta:
  // - emergente: publicado hace 72 h o menos y con aceleración fuerte o despegue anómalo
  // - viral: volumen muy alto acumulado (>= 50,000 vistas o >= 10,000 vistas/día)
  // - normal: desempeño esperado
  let clasificacion: ClasificacionRadar = "normal";
  if (
    horasDesdePublicacion <= 72 &&
    (ratioDespegue >= 2.5 || (vistasHora >= 150 && horasDesdePublicacion <= 24) || (scoreEmergente >= 300 && horasDesdePublicacion <= 48))
  ) {
    clasificacion = "emergente";
  } else if (vistas >= 50000 || vistasDia >= 10000) {
    clasificacion = "viral";
  }

  return {
    horasDesdePublicacion,
    vistasHora,
    vistasDia,
    interaccion: Math.round(interaccion * 10000) / 10000,
    ratioDespegue,
    scoreEmergente,
    clasificacion,
  };
}

export type ResumenTopGanadores = {
  totalAnalizados: number;
  emergentes: {
    id: string;
    titulo: string;
    autor: string;
    plataforma: string;
    url: string;
    vistasHora: number;
    vistasDia: number;
    ratioDespegue: number;
    scoreEmergente: number;
    duracion: number | null;
  }[];
  virales: {
    id: string;
    titulo: string;
    autor: string;
    plataforma: string;
    url: string;
    vistas: number;
    vistasDia: number;
    interaccion: number;
    duracion: number | null;
  }[];
};

/**
 * Selecciona el Top N (por defecto 5 emergentes + 5 virales) para construir un
 * resumen estructurado conciso y no gastar tokens excesivos en la IA.
 */
export function resumirTopGanadores(
  videos: VideoRadar[],
  limitePorTipo = 5,
): ResumenTopGanadores {
  const emergentes = videos
    .filter((v) => v.clasificacion === "emergente")
    .sort((a, b) => b.scoreEmergente - a.scoreEmergente)
    .slice(0, limitePorTipo)
    .map((v) => ({
      id: v.id,
      titulo: v.titulo,
      autor: v.autor,
      plataforma: v.plataforma,
      url: v.url,
      vistasHora: v.vistasHora,
      vistasDia: v.vistasDia,
      ratioDespegue: v.ratioDespegue,
      scoreEmergente: v.scoreEmergente,
      duracion: v.duracion,
    }));

  const virales = videos
    .filter((v) => v.clasificacion === "viral")
    .sort((a, b) => b.vistas - a.vistas)
    .slice(0, limitePorTipo)
    .map((v) => ({
      id: v.id,
      titulo: v.titulo,
      autor: v.autor,
      plataforma: v.plataforma,
      url: v.url,
      vistas: v.vistas,
      vistasDia: v.vistasDia,
      interaccion: (v.vistas > 0 ? (v.likes + v.comentarios) / v.vistas : 0),
      duracion: v.duracion,
    }));

  return {
    totalAnalizados: videos.length,
    emergentes,
    virales,
  };
}
