import { z } from "zod";
export const trendRegions = ["SV", "MX", "US"] as const;
export const trendCategories = ["todos", "musica", "cine_series", "creadores", "videojuegos", "deportes", "ciencia_tecnologia", "general"] as const;
export type TrendCategory = typeof trendCategories[number];
export const trendLabels: Record<TrendCategory, string> = { todos: "Todo", musica: "Música y artistas", cine_series: "Cine, series y personajes", creadores: "Creadores y cultura de internet", videojuegos: "Videojuegos", deportes: "Deportes", ciencia_tecnologia: "Ciencia y tecnología", general: "Temas generales" };
export const trendCardSchema = z.object({ id: z.string(), title: z.string().max(240), category: z.enum(trendCategories), source: z.enum(["google_trends", "google_news", "youtube"]), url: z.url(), published: z.string().nullable(), evidence: z.string().max(300), keywords: z.array(z.string().max(50)).max(10) });
export const trendSnapshotSchema = z.object({ region: z.enum(trendRegions), fetched: z.string(), cards: z.array(trendCardSchema).max(120), warnings: z.array(z.string()), });
export type TrendCard = z.infer<typeof trendCardSchema>;
export type TrendSnapshot = z.infer<typeof trendSnapshotSchema>;
