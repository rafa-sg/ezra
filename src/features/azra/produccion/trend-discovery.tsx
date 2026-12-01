"use client";
import { useEffect, useState } from "react";
import { ArrowUpRight, Compass, RefreshCw, Plus } from "lucide-react";
import { pedir } from "../granjas/cliente";
import { trendCategories, trendLabels, trendRegions, type TrendCategory, type TrendCard, type TrendSnapshot } from "@/lib/radar/trend-model";
import "./trend-discovery.css";
const regions = { SV: "El Salvador", MX: "México", US: "Estados Unidos" };
const sources = { google_trends: "Google Trends · búsquedas", google_news: "Google News · actualidad", youtube: "YouTube · popular" };
export function TrendDiscovery({ onChoose }: { onChoose: (card: TrendCard, region: typeof trendRegions[number]) => void }) {
  const [region, setRegion] = useState<typeof trendRegions[number]>("SV");
  const [category, setCategory] = useState<TrendCategory>("todos");
  const [source, setSource] = useState("todos");
  const [snapshot, setSnapshot] = useState<TrendSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [limit, setLimit] = useState(9);
  useEffect(() => { const controller = new AbortController(); pedir<{ snapshot: TrendSnapshot | null }>(`/api/radar/tendencias?region=${region}`, undefined, { signal: controller.signal }).then((r) => { if (!controller.signal.aborted) { setSnapshot(r.snapshot); setMessage(""); } }).catch((e) => { if (!controller.signal.aborted) setMessage((e as Error).message); }); return () => controller.abort(); }, [region]);
  async function discover() {
    setBusy(true); setMessage("");
    try { const r = await pedir<{ snapshot: TrendSnapshot }>("/api/radar/tendencias", { region }); setSnapshot(r.snapshot); setLimit(9); if (!r.snapshot.cards.length) setMessage("Las fuentes no entregaron referencias recientes. Revisa los avisos o prueba otra región."); }
    catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  const current = snapshot?.region === region ? snapshot : null;
  const cards = current?.cards.filter((c) => (category === "todos" || c.category === category) && (source === "todos" || c.source === source)) ?? [];
  return <section className="trend-discovery" aria-label="Descubrir tendencias actuales"><header><div><span className="td-eyebrow"><Compass size={14} /> DESCUBRIR ANTES DE ELEGIR UN NICHO</span><h2>¿De qué se está hablando?</h2><p>Explora música, cine, series, creadores y otros temas sin partir de tus nichos guardados.</p></div><button type="button" className="ep-boton ep-primario" disabled={busy} onClick={() => void discover()}><RefreshCw size={15} className={busy ? "animate-spin" : ""} />{busy ? "Consultando fuentes…" : "Buscar temas actuales"}</button></header>
    <div className="td-controls"><label>Región<select value={region} disabled={busy} onChange={(e) => { setRegion(e.target.value as typeof region); setLimit(9); }}>{trendRegions.map((r) => <option key={r} value={r}>{regions[r]}</option>)}</select></label><label>Señal<select value={source} onChange={(e) => { setSource(e.target.value); setLimit(9); }}><option value="todos">Todas las fuentes</option>{Object.entries(sources).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><span>{current ? `Consultado: ${new Date(current.fetched).toLocaleString("es-SV", { timeZone: "America/El_Salvador" })}` : "Consulta las fuentes para empezar"}</span></div>
    <div className="td-categories" aria-label="Categorías de descubrimiento">{trendCategories.map((c) => <button type="button" aria-pressed={category === c} key={c} onClick={() => { setCategory(c); setLimit(9); }}>{trendLabels[c]}</button>)}</div>
    <p className="td-explanation">Búsquedas en tendencia, noticias recientes y videos populares son señales distintas. No representan un ranking universal de viralidad ni acreditan crecimiento en Instagram o TikTok. La consulta se reutiliza durante 15 minutos y solo se actualiza al pulsar el botón.</p>
    {message && <p role="status">{message}</p>}
    {current && cards.length === 0 && <p>No hay referencias en este filtro. Cambia la categoría o la fuente.</p>}
    <div className="td-cards">{cards.slice(0, limit).map((card) => <article key={card.id}><div className={`td-source td-${card.source}`}>{sources[card.source]}</div><h3>{card.title}</h3><p>{card.evidence}</p><small>{trendLabels[card.category]} · {card.published ? new Date(card.published).toLocaleDateString("es-SV", { timeZone: "America/El_Salvador" }) : "Fecha no indicada"}</small><div className="td-card-actions"><a href={card.url} target="_blank" rel="noreferrer">Ver referencia <ArrowUpRight size={13} /></a><button type="button" className="ep-boton" onClick={() => onChoose(card, region)}><Plus size={13} /> Convertir en nicho</button></div></article>)}</div>
    {cards.length > limit && <button type="button" className="ep-boton" onClick={() => setLimit((n) => n + 9)}>Ver más temas ({cards.length - limit})</button>}
    {!!current?.warnings.length && <details className="td-warnings"><summary>Disponibilidad de las fuentes ({current.warnings.length})</summary><ul>{current.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></details>}
  </section>;
}
