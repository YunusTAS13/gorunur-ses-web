import { getStore } from "@netlify/blobs";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_PATTERN = /^[A-Z2-9]{6}$/;
const PID_PATTERN = /^[a-z0-9]{4,16}$/;
const ROOM_LIFETIME_MS = 12 * 60 * 60 * 1000;
const LIVE_TTL_MS = 20000;
const TEXT_LIMIT = 400;
const STORE_NAME = "gorunur-ses-rooms";
const PULL_LIMIT = 100;

function jsonResponse(payload, statusCode) {
  const headers = {};
  headers["Content-Type"] = "application/json; charset=utf-8";
  headers["Cache-Control"] = "no-store";
  const status = statusCode || 200;
  return new Response(JSON.stringify(payload), { status: status, headers: headers });
}

function makeCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let code = "";
  for (let i = 0; i < bytes.length; i++) {
    const index = bytes[i] % CODE_ALPHABET.length;
    code += CODE_ALPHABET.charAt(index);
  }
  return code;
}

function isExpired(meta) {
  const age = Date.now() - meta.createdAt;
  return age > ROOM_LIFETIME_MS;
}

function timestampFromKey(key) {
  const afterSlash = key.split("/m/")[1];
  const head = afterSlash.split("-")[0];
  return Number(head);
}

function cleanText(raw) {
  const collapsed = String(raw || "").replace(/\s+/g, " ");
  const trimmed = collapsed.trim();
  return trimmed.slice(0, TEXT_LIMIT);
}

export default async function handler(req) {
  const url = new URL(req.url);
  const action = url.searchParams.get("action");
  const store = getStore(STORE_NAME);

  if (action === "new") {
    if (req.method !== "POST") {
      return jsonResponse({ error: "POST gerekli" }, 405);
    }
    const code = makeCode();
    await store.setJSON(code + "/meta", { createdAt: Date.now() });
    return jsonResponse({ code: code });
  }

  const rawCode = url.searchParams.get("code") || "";
  const code = rawCode.toUpperCase();
  if (!CODE_PATTERN.test(code)) {
    return jsonResponse({ error: "Geçersiz oda kodu" }, 400);
  }

  const meta = await store.get(code + "/meta", { type: "json" });
  if (!meta || isExpired(meta)) {
    return jsonResponse({ error: "Oda bulunamadı" }, 404);
  }

  if (action === "check") {
    return jsonResponse({ ok: true });
  }

  if (action === "push") {
    if (req.method !== "POST") {
      return jsonResponse({ error: "POST gerekli" }, 405);
    }
    let body = null;
    try {
      body = await req.json();
    } catch (err) {
      return jsonResponse({ error: "Geçersiz istek" }, 400);
    }
    const text = cleanText(body && body.text);
    if (!text) {
      return jsonResponse({ ok: true });
    }
    const ts = Date.now();
    const padded = String(ts).padStart(15, "0");
    const suffix = crypto.randomUUID().slice(0, 8);
    const key = code + "/m/" + padded + "-" + suffix;
    await store.setJSON(key, { ts: ts, text: text });
    return jsonResponse({ ok: true });
  }

  if (action === "live") {
    if (req.method !== "POST") {
      return jsonResponse({ error: "POST gerekli" }, 405);
    }
    let body = null;
    try {
      body = await req.json();
    } catch (err) {
      return jsonResponse({ error: "Geçersiz istek" }, 400);
    }
    const pid = String((body && body.pid) || "");
    if (!PID_PATTERN.test(pid)) {
      return jsonResponse({ error: "Geçersiz cihaz kimliği" }, 400);
    }
    const text = cleanText(body && body.text);
    await store.setJSON(code + "/l/" + pid, { ts: Date.now(), pid: pid, text: text });
    return jsonResponse({ ok: true });
  }

  if (action === "pull") {
    const after = Number(url.searchParams.get("after") || 0) || 0;

    const listing = await store.list({ prefix: code + "/m/" });
    const allKeys = listing.blobs.map(function (blob) { return blob.key; });
    const newerKeys = allKeys.filter(function (k) { return timestampFromKey(k) > after; });
    newerKeys.sort();
    const keys = newerKeys.slice(0, PULL_LIMIT);
    const fetched = await Promise.all(keys.map(function (k) {
      return store.get(k, { type: "json" });
    }));
    const items = fetched.filter(Boolean);

    const liveListing = await store.list({ prefix: code + "/l/" });
    const liveKeys = liveListing.blobs.map(function (blob) { return blob.key; });
    const liveFetched = await Promise.all(liveKeys.map(function (k) {
      return store.get(k, { type: "json" });
    }));
    const now = Date.now();
    const live = liveFetched
      .filter(function (entry) { return entry && entry.text && now - entry.ts < LIVE_TTL_MS; })
      .map(function (entry) { return { pid: entry.pid, text: entry.text }; });

    return jsonResponse({ items: items, live: live });
  }

  return jsonResponse({ error: "Bilinmeyen işlem" }, 400);
}
