import { z } from "zod";

export const plataformasRadar = ["youtube", "tiktok", "instagram", "facebook"] as const;
export type PlataformaRadar = (typeof plataformasRadar)[number];

export const clasificacionesRadar = ["viral", "emergente", "normal"] as const;
export type ClasificacionRadar = (typeof clasificacionesRadar)[number];

export const tiposPrompt = ["guion", "escenas_imagen", "gancho_copy", "video"] as const;
export type TipoPrompt = (typeof tiposPrompt)[number];

export const modelosOrigen = ["claude", "astra", "gemini", "manual"] as const;
export type ModeloOrigen = (typeof modelosOrigen)[number];

export const calificacionesExperimento = ["funciono", "regular", "no_funciono", "pendiente"] as const;
export type CalificacionExperimento = (typeof calificacionesExperimento)[number];

export const origenesCaptura = ["api_youtube", "instagram_discovery", "importacion_manual", "n8n_webhook", "otro"] as const;
export type OrigenCaptura = (typeof origenesCaptura)[number];

export const nichoSchema = z.object({
  id: z.string().uuid(),
  nombre: z.string().trim().min(2, "Escribe el nombre del nicho.").max(120),
  palabrasClave: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
  idioma: z.string().trim().max(10).default("es"),
  region: z.string().trim().max(10).default("SV"),
  ventanaDias: z.number().int().min(1).max(90).default(7),
  activo: z.boolean().default(true),
  creado: z.string(),
  actualizado: z.string(),
});
export type NichoRadar = z.infer<typeof nichoSchema>;

export const perfilRadarSchema = z.object({
  id: z.string().uuid(),
  nichoId: z.string().uuid().nullable().default(null),
  plataforma: z.enum(plataformasRadar),
  handle: z.string().trim().min(1).max(180),
  nombre: z.string().trim().max(180).default(""),
  canalId: z.string().trim().max(100).nullable().default(null),
  promedioVistas: z.number().nonnegative().default(0),
  medianaVistas: z.number().nonnegative().default(0),
  prioridad: z.number().int().min(1).max(5).default(1),
  activo: z.boolean().default(true),
  notas: z.string().max(1000).default(""),
  ultimoRastreo: z.string().nullable().default(null),
  creado: z.string(),
  actualizado: z.string(),
});
export type PerfilRadar = z.infer<typeof perfilRadarSchema>;

export const videoRadarSchema = z.object({
  id: z.string().uuid(),
  nichoId: z.string().uuid().nullable().default(null),
  perfilId: z.string().uuid().nullable().default(null),
  plataforma: z.enum(plataformasRadar),
  externoId: z.string().trim().min(1).max(180),
  url: z.string().trim().url(),
  autor: z.string().trim().max(200).default(""),
  titulo: z.string().trim().max(500).default(""),
  miniatura: z.string().trim().default(""),
  duracion: z.number().nonnegative().nullable().default(null),
  publicado: z.string(),
  vistas: z.number().int().nonnegative().default(0),
  likes: z.number().int().nonnegative().default(0),
  comentarios: z.number().int().nonnegative().default(0),
  vistasHora: z.number().nonnegative().default(0),
  vistasDia: z.number().nonnegative().default(0),
  scoreEmergente: z.number().nonnegative().default(0),
  ratioDespegue: z.number().nonnegative().default(1.0),
  clasificacion: z.enum(clasificacionesRadar).default("normal"),
  origenCaptura: z.enum(origenesCaptura).default("importacion_manual"),
  expira: z.string().nullable().default(null),
  creado: z.string(),
  actualizado: z.string(),
});
export type VideoRadar = z.infer<typeof videoRadarSchema>;

export const promptFamiliaSchema = z.object({
  id: z.string().uuid(),
  nichoId: z.string().uuid().nullable().default(null),
  nombre: z.string().trim().min(2).max(120),
  tipo: z.enum(tiposPrompt),
  descripcion: z.string().max(2000).default(""),
  versionVigente: z.number().int().min(1).default(1),
  creado: z.string(),
  actualizado: z.string(),
});
export type PromptFamilia = z.infer<typeof promptFamiliaSchema>;

export const patronesGanadoresSchema = z.object({
  gancho: z.string().default(""),
  conflicto: z.string().default(""),
  ritmo: z.string().default(""),
  esteticaVisual: z.string().default(""),
  copy: z.string().default(""),
});
export type PatronesGanadores = z.infer<typeof patronesGanadoresSchema>;

export const promptVersionSchema = z.object({
  id: z.string().uuid(),
  familiaId: z.string().uuid(),
  version: z.number().int().min(1),
  textoPrompt: z.string().trim().min(10).max(24000),
  cambios: z.string().max(2000).default(""),
  hipotesis: z.string().max(2000).default(""),
  modeloOrigen: z.enum(modelosOrigen).default("manual"),
  patronesDetectados: patronesGanadoresSchema.default({
    gancho: "",
    conflicto: "",
    ritmo: "",
    esteticaVisual: "",
    copy: "",
  }),
  creado: z.string(),
});
export type PromptVersion = z.infer<typeof promptVersionSchema>;

export const promptExperimentoSchema = z.object({
  id: z.string().uuid(),
  versionId: z.string().uuid(),
  videoUrl: z.string().trim().default(""),
  medioId: z.string().uuid().nullable().default(null),
  calificacion: z.enum(calificacionesExperimento).default("pendiente"),
  vistas: z.number().int().nonnegative().nullable().default(null),
  retencionPorcentaje: z.number().min(0).max(100).nullable().default(null),
  likes: z.number().int().nonnegative().nullable().default(null),
  comentarios: z.number().int().nonnegative().nullable().default(null),
  aprendizajes: z.string().max(3000).default(""),
  creado: z.string(),
  actualizado: z.string(),
});
export type PromptExperimento = z.infer<typeof promptExperimentoSchema>;

export const propuestaMejoraSchema = z.object({
  patronesGanadores: patronesGanadoresSchema,
  queEstaFuncionando: z.array(z.string()).default([]),
  queEstaCayendo: z.array(z.string()).default([]),
  propuestaVersion: z.object({
    textoPrompt: z.string().min(10),
    cambios: z.string().min(5),
    hipotesis: z.string().min(5),
  }),
});
export type PropuestaMejora = z.infer<typeof propuestaMejoraSchema>;

export const escenaGuionSchema = z.object({
  numero: z.number().int().min(1),
  segundos: z.number().int().min(1).max(60),
  textoPantalla: z.string().default(""),
  narracion: z.string().default(""),
  promptVisual: z.string().default(""),
});
export type EscenaGuion = z.infer<typeof escenaGuionSchema>;

export const guionVerticalSchema = z.object({
  titulo: z.string().min(2),
  gancho0a3s: z.string().min(5),
  duracionTotalSegundos: z.number().int().min(5).max(180),
  escenas: z.array(escenaGuionSchema).min(1),
  llamadaAccion: z.string().default(""),
});
export type GuionVertical = z.infer<typeof guionVerticalSchema>;
