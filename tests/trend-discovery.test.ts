import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
process.env.EZRA_DATA_DIR = path.resolve(`work/trend-discovery-${process.pid}-${Date.now()}`);
process.env.EZRA_GRANJAS_TRABAJADOR = "0";
const now = new Date("2026-11-30T23:00:00Z");
const item = (title: string, date: string, url = "https://news.google.com/example") => `<item><title><![CDATA[${title}]]></title><link>${url}</link><pubDate>${date}</pubDate><ht:approx_traffic>20000+</ht:approx_traffic></item>`;
test("trend discovery: dated evidence is parsed without claiming social virality", async () => {
  const { parseTrendFeed } = await import("../src/lib/radar/trends");
  const cards = parseTrendFeed(`<rss>${item("Cantante &amp; canción", now.toUTCString())}</rss>`, "google_trends", "general", now);
  assert.equal(cards[0].title, "Cantante & canción");
  assert.match(cards[0].evidence, /20000\+/); assert.match(cards[0].evidence, /No acredita/);
  const news = parseTrendFeed(item("Estreno", now.toUTCString()), "google_news", "cine_series", now);
  assert.match(news[0].evidence, /No es un ranking/);
});
test("trend discovery: excludes old, future, undated items and unsafe links", async () => {
  const { parseTrendFeed } = await import("../src/lib/radar/trends");
  const xml = item("Viejo", "1 Nov 2026 00:00:00 GMT") + item("Futuro", "3 Dec 2026 00:00:00 GMT") + item("Sin fecha", "") + item("Enlace inseguro", now.toUTCString(), "javascript:alert(1)");
  assert.deepEqual(parseTrendFeed(xml, "google_news", "general", now), []);
});
test("trend discovery: bounded results, cross-category discovery and cache avoid repeated network calls", async () => {
  const { discoverTrends } = await import("../src/lib/radar/trends");
  const original = globalThis.fetch; let calls = 0;
  globalThis.fetch = async (url) => { calls++; const source = String(url); return new Response(`<rss>${item(source.includes("trending") ? "Tema en búsquedas" : "Noticia actual", new Date().toUTCString(), `https://news.google.com/${encodeURIComponent(source)}`)}</rss>`, { status: 200 }); };
  try {
    const first = await discoverTrends("SV");
    assert.equal(first.cards.length, 7); assert.equal(calls, 7);
    assert.ok(first.warnings.some((w) => w.includes("YouTube")));
    assert.equal(first.cards[0].source, "google_trends");
    assert.ok(first.cards.some((c) => c.category === "cine_series"));
    assert.deepEqual(await discoverTrends("SV"), first); assert.equal(calls, 7);
  } finally { globalThis.fetch = original; }
});
