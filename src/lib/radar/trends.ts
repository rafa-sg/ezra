import { createHash } from "node:crypto";
import { leerAjuste, guardarAjuste } from "../granjas/ajustes";
import { leerConexion, secretoDe, guardarSecretoRenovado, solicitar } from "../granjas/conexiones";
import { leerJson, renovarYoutube, youtubeApi } from "../granjas/adaptadores";
import { trendSnapshotSchema, type TrendCard, type TrendCategory, type TrendSnapshot } from "./trend-model";
const queries: [TrendCategory, string][] = [["musica", "cantante OR canción OR música when:2d"], ["cine_series", "película OR serie OR personaje when:2d"], ["creadores", "creador OR influencer OR meme when:2d"], ["videojuegos", "videojuego OR gaming when:2d"], ["deportes", "deporte OR fútbol when:2d"], ["ciencia_tecnologia", "ciencia OR inteligencia artificial OR tecnología when:2d"]];
const clean = (value: string) => value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
const tag = (item: string, name: string) => clean(item.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, "i"))?.[1] ?? "");
const httpUrl = (value: string) => { try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? url.href : null; } catch { return null; } };
export function parseTrendFeed(xml: string, source: "google_trends" | "google_news", category: TrendCategory, now = new Date()): TrendCard[] {
  const cards: TrendCard[] = [];
  for (const match of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
    const item = match[1]; const title = tag(item, "title").slice(0, 240);
    const date = Date.parse(tag(item, "pubDate"));
    if (!title || !Number.isFinite(date) || now.getTime() - date > 48 * 3600000 || date > now.getTime() + 3600000) continue;
    const url = httpUrl(tag(item, "link")) ?? (source === "google_trends" ? `https://trends.google.com/trends/explore?q=${encodeURIComponent(title)}` : null);
    if (!url) continue;
    const traffic = tag(item, "ht:approx_traffic");
    cards.push({ id: createHash("sha256").update(`${source}:${title}:${url}`).digest("hex").slice(0, 20), title, category, source, url, published: new Date(date).toISOString(), evidence: source === "google_trends" ? `Búsqueda en tendencia${traffic ? ` · volumen indicado por Google: ${traffic}` : ""}. No acredita viralidad en redes.` : "Tema en noticias recientes. No es un ranking de viralidad.", keywords: [title.slice(0, 50)] });
    if (cards.length >= 10) break;
  }
  return cards;
}
async function feed(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000), redirect: "error", headers: { Accept: "application/rss+xml, application/xml, text/xml" } });
  if (!response.ok) throw new Error("Fuente no disponible");
  if (Number(response.headers.get("content-length")) > 1000000) throw new Error("Fuente demasiado grande");
  const reader = response.body?.getReader(); if (!reader) throw new Error("Fuente vacía");
  const chunks: Uint8Array[] = []; let size = 0;
  try { while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > 1000000) throw new Error("Fuente demasiado grande"); chunks.push(value); } } finally { await reader.cancel().catch(() => {}); }
  return Buffer.concat(chunks).toString("utf8");
}
async function youtube(region: string, now: Date): Promise<TrendCard[]> {
  const connection = leerConexion("youtube");
  if (!connection.id) throw new Error("Sin conexión");
  const old = secretoDe(connection.id); const token = await renovarYoutube(old, solicitar);
  if (token !== old && secretoDe(connection.id).acceso === old.acceso) guardarSecretoRenovado(connection.id, token);
  const raw = await leerJson(solicitar, `${youtubeApi}/videos?${new URLSearchParams({ part: "snippet,statistics", chart: "mostPopular", regionCode: region, maxResults: "30" })}`, { headers: { Authorization: `Bearer ${token.acceso}` } }, 12000);
  const categories: Record<string, TrendCategory> = { "10": "musica", "1": "cine_series", "20": "videojuegos", "17": "deportes", "28": "ciencia_tecnologia", "24": "creadores" };
  const items = (raw as { items?: { id?: string; snippet?: { title?: string; publishedAt?: string; categoryId?: string }; statistics?: { viewCount?: string } }[] }).items ?? [];
  return items.flatMap((v) => {
    const published = Date.parse(v.snippet?.publishedAt ?? "");
    if (!/^[\w-]{11}$/.test(v.id ?? "") || !v.snippet?.title || !Number.isFinite(published) || now.getTime() - published > 7 * 86400000) return [];
    return [{ id: `yt:${v.id}`, title: v.snippet.title.slice(0, 240), category: categories[v.snippet.categoryId ?? ""] ?? "general", source: "youtube" as const, url: `https://www.youtube.com/watch?v=${v.id}`, published: new Date(published).toISOString(), evidence: `Ranking popular de YouTube en ${region}${/^\d+$/.test(v.statistics?.viewCount ?? "") ? ` · ${v.statistics!.viewCount} vistas acumuladas` : ""}. No mide crecimiento entre consultas.`, keywords: [v.snippet.title.slice(0, 50)] }];
  });
}
const cacheKey = (region: string) => `radar:discovery:${region}`;
export function readTrends(region: "SV" | "MX" | "US") { const value = leerAjuste(cacheKey(region), trendSnapshotSchema.nullable(), null); return value && Date.now() - Date.parse(value.fetched) < 86400000 ? value : null; }
const running = new Map<string, Promise<TrendSnapshot>>();
export async function discoverTrends(region: "SV" | "MX" | "US"): Promise<TrendSnapshot> {
  const cached = readTrends(region); if (cached && Date.now() - Date.parse(cached.fetched) < 15 * 60000) return cached;
  const pending = running.get(region); if (pending) return pending;
  const work = (async () => {
    const now = new Date();
    const sources = [
      { label: "Google Trends", run: async () => parseTrendFeed(await feed(`https://trends.google.com/trending/rss?geo=${region}`), "google_trends", "general", now) },
      ...queries.map(([category, query]) => ({ label: `Noticias: ${category}`, run: async () => parseTrendFeed(await feed(`https://news.google.com/rss/search?${new URLSearchParams({ q: query, hl: "es-419", gl: region, ceid: `${region}:es-419` })}`), "google_news", category, now) })),
      { label: "YouTube (revisa la conexión y la disponibilidad regional)", run: () => youtube(region, now) },
    ];
    const results = await Promise.allSettled(sources.map((source) => source.run()));
    const cards: TrendCard[] = []; const warnings: string[] = [];
    results.forEach((result, i) => { if (result.status === "fulfilled") { if (!result.value.length) warnings.push(`${sources[i].label}: no devolvió referencias recientes.`); } else warnings.push(`${sources[i].label}: fuente no disponible; no se inventaron resultados.`); });
    // Alterna categorías y fuentes para que la primera página no sea solo música.
    for (let rank = 0; rank < 30; rank++) for (const result of results) if (result.status === "fulfilled" && result.value[rank]) cards.push(result.value[rank]);
    if (!cards.length && cached) return { ...cached, warnings: [...warnings, "Se conservan los resultados anteriores: no se pudo actualizar."] };
    const unique = [...new Map(cards.map((card) => [card.url, card])).values()].slice(0, 120);
    const snapshot = { region, fetched: now.toISOString(), cards: unique, warnings };
    if (cards.length) guardarAjuste(cacheKey(region), trendSnapshotSchema, snapshot);
    return snapshot;
  })();
  running.set(region, work);
  try { return await work; } finally { running.delete(region); }
}
