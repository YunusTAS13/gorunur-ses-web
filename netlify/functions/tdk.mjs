const UPSTREAM = "https://sozluk.gov.tr/gts?ara=";
const MAX_QUERY_LENGTH = 60;
const CACHE_HEADER = "public, max-age=86400";

function jsonHeaders() {
  const headers = {};
  headers["Content-Type"] = "application/json; charset=utf-8";
  return headers;
}

function errorResponse(message, statusCode) {
  const body = JSON.stringify({ error: message });
  return new Response(body, { status: statusCode, headers: jsonHeaders() });
}

export default async function handler(req) {
  const requestUrl = new URL(req.url);
  const rawQuery = requestUrl.searchParams.get("q") || "";
  const query = rawQuery.trim().slice(0, MAX_QUERY_LENGTH);
  if (query.length === 0) {
    return errorResponse("q parametresi gerekli", 400);
  }
  try {
    const upstream = await fetch(UPSTREAM + encodeURIComponent(query));
    const bodyText = await upstream.text();
    const status = upstream.ok ? 200 : 502;
    const headers = jsonHeaders();
    headers["Cache-Control"] = CACHE_HEADER;
    return new Response(bodyText, { status: status, headers: headers });
  } catch (err) {
    return errorResponse("TDK'ya ulaşılamadı", 502);
  }
}
