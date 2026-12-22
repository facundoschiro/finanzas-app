import type { SupabaseClient } from "@supabase/supabase-js";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import * as XLSX from "xlsx";
import {
  extractBymaCedearPdfUrl,
  extractCvsaCedearXlsxUrl,
  parseBymaPdfGroupedRows,
  parseCvsaXlsxRows,
  type PdfPositionedToken,
} from "@/lib/investments/cedear-ratios-parser";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { CedearRatiosSnapshot } from "@/types/investments";

export const CEDEAR_RATIOS_CACHE_KEY = "cedear_ratios:official_v1";
export const CEDEAR_RATIOS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días

const BYMA_CEDEARS_PAGE_URL =
  "https://www.byma.com.ar/productos/productos-financieros/cedears/";
const CVSA_CEDEARS_PAGE_URL = "https://cajadevalores.com.ar/Servicios/Cedears";
const FETCH_TIMEOUT_MS = 12_000;
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

let memorySnapshot: {
  snapshot: CedearRatiosSnapshot;
  fetchedAtMs: number;
} | null = null;

function isValidSnapshot(val: unknown): val is CedearRatiosSnapshot {
  if (!val || typeof val !== "object") return false;
  const candidate = val as Partial<CedearRatiosSnapshot>;
  return (
    Boolean(candidate.ratios) &&
    typeof candidate.ratios === "object" &&
    !Array.isArray(candidate.ratios) &&
    typeof candidate.updatedAt === "string"
  );
}

async function fetchTextWithTimeout(
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "text/html,application/xhtml+xml,*/*",
      },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBufferWithTimeout(
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<Buffer | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,*/*",
      },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBymaPdfRatios(): Promise<{
  url: string | null;
  ratios: Record<string, number>;
  rawLabels: Record<string, string>;
}> {
  const html = await fetchTextWithTimeout(BYMA_CEDEARS_PAGE_URL);
  if (!html) return { url: null, ratios: {}, rawLabels: {} };

  const pdfUrl = extractBymaCedearPdfUrl(html, BYMA_CEDEARS_PAGE_URL);
  if (!pdfUrl) return { url: null, ratios: {}, rawLabels: {} };

  const buf = await fetchBufferWithTimeout(pdfUrl);
  if (!buf) return { url: pdfUrl, ratios: {}, rawLabels: {} };

  const groupedRows: PdfPositionedToken[][] = [];
  await pdfParse(buf, {
    pagerender: async (pageData: {
      getTextContent: () => Promise<{
        items: Array<{ str?: string; transform?: number[] }>;
      }>;
    }) => {
      const tc = await pageData.getTextContent();
      const byY = new Map<number, PdfPositionedToken[]>();
      for (const it of tc.items) {
        const s = (it.str ?? "").trim();
        if (!s || !Array.isArray(it.transform) || it.transform.length < 6) {
          continue;
        }
        const y = Math.round(it.transform[5] / 2) * 2;
        const x = Math.round(it.transform[4]);
        const arr = byY.get(y);
        if (arr) {
          arr.push({ x, s });
        } else {
          byY.set(y, [{ x, s }]);
        }
      }
      const ys = Array.from(byY.keys()).sort((a, b) => b - a);
      for (const y of ys) {
        const cols = byY.get(y);
        if (cols) {
          groupedRows.push(cols.sort((a, b) => a.x - b.x));
        }
      }
      return "";
    },
  });

  const parsed = parseBymaPdfGroupedRows(groupedRows);
  return { url: pdfUrl, ...parsed };
}

async function fetchCvsaXlsxRatios(): Promise<{
  url: string | null;
  ratios: Record<string, number>;
  rawLabels: Record<string, string>;
}> {
  const html = await fetchTextWithTimeout(CVSA_CEDEARS_PAGE_URL);
  if (!html) return { url: null, ratios: {}, rawLabels: {} };

  const xlsxUrl = extractCvsaCedearXlsxUrl(html, CVSA_CEDEARS_PAGE_URL);
  if (!xlsxUrl) return { url: null, ratios: {}, rawLabels: {} };

  const buf = await fetchBufferWithTimeout(xlsxUrl);
  if (!buf) return { url: xlsxUrl, ratios: {}, rawLabels: {} };

  const workbook = XLSX.read(buf, { type: "buffer" });
  const ratios: Record<string, number> = {};
  const rawLabels: Record<string, string> = {};

  for (const sheetName of workbook.SheetNames) {
    const sheetRows = XLSX.utils.sheet_to_json<unknown[]>(
      workbook.Sheets[sheetName],
      { header: 1, defval: "" }
    );
    const parsed = parseCvsaXlsxRows(sheetRows);
    Object.assign(ratios, parsed.ratios);
    Object.assign(rawLabels, parsed.rawLabels);
  }

  return { url: xlsxUrl, ratios, rawLabels };
}

/**
 * Lee el snapshot cacheado de ratios oficiales (memoria + tabla inv_market_cache).
 */
export async function readCachedCedearRatios(
  supabaseOverride?: SupabaseClient | null
): Promise<{ snapshot: CedearRatiosSnapshot | null; isFresh: boolean }> {
  const now = Date.now();
  if (memorySnapshot && now - memorySnapshot.fetchedAtMs < CEDEAR_RATIOS_TTL_MS) {
    return { snapshot: memorySnapshot.snapshot, isFresh: true };
  }

  try {
    const reader =
      supabaseOverride ??
      createAdminClient() ??
      (await createServerSupabaseClient());

    if (reader) {
      const { data } = await reader
        .from("inv_market_cache")
        .select("payload, fetched_at")
        .eq("cache_key", CEDEAR_RATIOS_CACHE_KEY)
        .maybeSingle();

      if (data?.payload && isValidSnapshot(data.payload) && data.fetched_at) {
        const fetchedAtMs = new Date(String(data.fetched_at)).getTime();
        const isFresh =
          Number.isFinite(fetchedAtMs) &&
          now - fetchedAtMs < CEDEAR_RATIOS_TTL_MS;
        memorySnapshot = {
          snapshot: data.payload,
          fetchedAtMs: Number.isFinite(fetchedAtMs) ? fetchedAtMs : now,
        };
        return { snapshot: data.payload, isFresh };
      }
    }
  } catch {
    // Fallback al caché en memoria
  }

  return {
    snapshot: memorySnapshot?.snapshot ?? null,
    isFresh: false,
  };
}

/**
 * Lectura rápida solo caché para hidratar páginas y endpoints sin peticiones externas.
 */
export async function getCachedCedearRatiosSnapshot(
  supabaseOverride?: SupabaseClient | null
): Promise<CedearRatiosSnapshot | null> {
  const { snapshot } = await readCachedCedearRatios(supabaseOverride);
  return snapshot;
}

/**
 * Sincroniza ratios oficiales desde BYMA (PDF) y Caja de Valores (Excel ETFs),
 * combinando ambas fuentes y guardando el resultado en inv_market_cache.
 */
export async function syncOfficialCedearRatios(options?: {
  forceRefresh?: boolean;
  adminClient?: SupabaseClient | null;
}): Promise<
  | { ok: true; snapshot: CedearRatiosSnapshot; fromCache: boolean }
  | { ok: false; snapshot: CedearRatiosSnapshot | null; error: string }
> {
  const cached = await readCachedCedearRatios(options?.adminClient);
  if (!options?.forceRefresh && cached.isFresh && cached.snapshot) {
    return { ok: true, snapshot: cached.snapshot, fromCache: true };
  }

  const [bymaRes, cvsaRes] = await Promise.allSettled([
    fetchBymaPdfRatios(),
    fetchCvsaXlsxRatios(),
  ]);

  const mergedRatios: Record<string, number> = {};
  const mergedLabels: Record<string, string> = {};
  const sources: CedearRatiosSnapshot["sources"] = [];
  let bymaPdfUrl: string | null = null;
  let cvsaXlsxUrl: string | null = null;

  if (bymaRes.status === "fulfilled") {
    bymaPdfUrl = bymaRes.value.url;
    if (Object.keys(bymaRes.value.ratios).length > 0) {
      Object.assign(mergedRatios, bymaRes.value.ratios);
      Object.assign(mergedLabels, bymaRes.value.rawLabels);
      sources.push("BYMA_PDF");
    }
  }

  if (cvsaRes.status === "fulfilled") {
    cvsaXlsxUrl = cvsaRes.value.url;
    if (Object.keys(cvsaRes.value.ratios).length > 0) {
      Object.assign(mergedRatios, cvsaRes.value.ratios);
      Object.assign(mergedLabels, cvsaRes.value.rawLabels);
      sources.push("CVSA_XLSX");
    }
  }

  const totalTickers = Object.keys(mergedRatios).length;
  if (totalTickers < 20) {
    return {
      ok: false,
      snapshot: cached.snapshot,
      error:
        "No se pudieron obtener suficientes ratios oficiales de BYMA / Caja de Valores.",
    };
  }

  const snapshot: CedearRatiosSnapshot = {
    ratios: mergedRatios,
    rawLabels: mergedLabels,
    sources,
    bymaPdfUrl,
    cvsaXlsxUrl,
    totalTickers,
    updatedAt: new Date().toISOString(),
  };

  memorySnapshot = { snapshot, fetchedAtMs: Date.now() };

  try {
    const admin = options?.adminClient ?? createAdminClient();
    if (admin) {
      await admin.from("inv_market_cache").upsert(
        {
          cache_key: CEDEAR_RATIOS_CACHE_KEY,
          kind: "QUOTE_BATCH",
          payload: snapshot,
          fetched_at: snapshot.updatedAt,
        },
        { onConflict: "cache_key" }
      );
    }
  } catch {
    // No bloquear por fallo de escritura en caché secundaria
  }

  return { ok: true, snapshot, fromCache: false };
}
