const UPSTREAM = "https://sozluk.gov.tr/gts?ara=";
const MAX_QUERY_LENGTH = 60;

export default async function handler(req, res) {
  const rawQuery = req.query && req.query.q ? String(req.query.q) : "";
  const query = rawQuery.trim().slice(0, MAX_QUERY_LENGTH);
  if (query.length === 0) {
    res.status(400).json({ error: "q parametresi gerekli" });
    return;
  }
  try {
    const upstream = await fetch(UPSTREAM + encodeURIComponent(query));
    const bodyText = await upstream.text();
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "s-maxage=86400, stale-while-revalidate");
    const status = upstream.ok ? 200 : 502;
    res.status(status).send(bodyText);
  } catch (err) {
    res.status(502).json({ error: "TDK'ya ulaşılamadı" });
  }
}
