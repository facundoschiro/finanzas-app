import type { InvestmentAsset } from "@/types/investments";

export interface ParsedCedearRatio {
  value: number;
  normalizedLabel: string;
}

export interface PdfPositionedToken {
  x: number;
  s: string;
}

export interface ParsedRatiosResult {
  ratios: Record<string, number>;
  rawLabels: Record<string, string>;
}

export interface PortfolioRatioMismatch {
  assetId: string;
  ticker: string;
  nombre: string;
  currentRatio: number | null;
  officialRatio: number;
  officialLabel: string;
}

const BYMA_TICKER_RE = /^[A-Z0-9]{1,8}(?:[.-][A-Z0-9]{1,3})?$/;
const RATIO_TOKEN_RE = /^\s*(\d+(?:[.,]\d+)?)\s*:\s*(\d+(?:[.,]\d+)?)\s*$/;
const IGNORED_TICKER_TOKENS = new Set([
  "BYMA",
  "NYSE",
  "NASDAQ",
  "B3",
  "OTC",
  "RATIO",
  "ARCA",
  "GS",
  "AMEX",
  "BATS",
  "LSE",
  "TSX",
  "CEDEAR",
  "CEDEARS",
  "SIMBOLO",
  "TICKER",
]);

function roundRatioValue(val: number): number {
  return Math.round(val * 10000) / 10000;
}

/**
 * Parsea un string de ratio tipo "60:1" o "1:3" a valor numérico (CEDEARs por 1 subyacente).
 */
export function parseCedearRatioString(raw: string): ParsedCedearRatio | null {
  const match = RATIO_TOKEN_RE.exec(String(raw ?? ""));
  if (!match) return null;

  const num = Number(match[1].replace(",", "."));
  const den = Number(match[2].replace(",", "."));
  if (!Number.isFinite(num) || !Number.isFinite(den) || num <= 0 || den <= 0) {
    return null;
  }

  const value = roundRatioValue(num / den);
  if (!Number.isFinite(value) || value <= 0 || value > 10000) {
    return null;
  }

  return {
    value,
    normalizedLabel: `${num}:${den}`,
  };
}

/**
 * Formatea un ratio numérico a etiqueta legible "N:1" o "1:M".
 */
export function formatCedearRatioLabel(
  ratio: number | null | undefined,
  rawLabel?: string | null
): string {
  if (rawLabel) {
    const parsed = parseCedearRatioString(rawLabel);
    if (parsed) return parsed.normalizedLabel;
  }
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio) || ratio <= 0) {
    return "—";
  }
  if (ratio >= 1) {
    const clean = Number.isInteger(ratio)
      ? ratio
      : Math.round(ratio * 100) / 100;
    return `${clean}:1`;
  }
  const inverse = Math.round(1 / ratio);
  if (inverse > 0 && Math.abs(1 / inverse - ratio) < 0.002) {
    return `1:${inverse}`;
  }
  return `${roundRatioValue(ratio)}:1`;
}

/**
 * Extrae el link al PDF oficial de CEDEARs desde la página de productos de BYMA.
 */
export function extractBymaCedearPdfUrl(
  html: string,
  baseUrl = "https://www.byma.com.ar"
): string | null {
  const matches = Array.from(
    html.matchAll(/href\s*=\s*["']([^"']+\.pdf(?:\?[^"']*)?)["']/gi)
  ).map((m) => m[1]);

  if (matches.length === 0) return null;

  const primary = matches.find((href) =>
    /BYMA[-_]?CEDEARs[^"]*\.pdf/i.test(href)
  );
  const fallback =
    primary ??
    matches.find(
      (href) =>
        /cedear/i.test(href) &&
        !/\b(?:CIR|COM)\b|unidad-minima|calendario|comunicado|inicio-de-cotizacion/i.test(
          href
        )
    );

  if (!fallback) return null;
  try {
    return new URL(fallback, baseUrl).toString();
  } catch {
    return null;
  }
}

/**
 * Extrae el link al Excel oficial de CEDEARs desde la web de Caja de Valores.
 */
export function extractCvsaCedearXlsxUrl(
  html: string,
  baseUrl = "https://cajadevalores.com.ar"
): string | null {
  const matches = Array.from(
    html.matchAll(/href\s*=\s*["']([^"']+\.xlsx(?:\?[^"']*)?)["']/gi)
  ).map((m) => m[1]);

  if (matches.length === 0) return null;
  const preferred = matches.find((href) => /cedear/i.test(href)) ?? matches[0];
  try {
    return new URL(preferred, baseUrl).toString();
  } catch {
    return null;
  }
}

/**
 * Parsea filas agrupadas por coordenada Y del PDF oficial de BYMA.
 */
export function parseBymaPdfGroupedRows(
  rows: PdfPositionedToken[][]
): ParsedRatiosResult {
  let minX = 280;
  let maxX = 390;

  for (const cols of rows.slice(0, 15)) {
    const bymaHeader = cols.find(
      (c) => /^byma$/i.test(c.s.trim()) && c.x > 200 && c.x < 420
    );
    if (bymaHeader) {
      minX = Math.max(240, bymaHeader.x - 65);
      maxX = Math.min(390, bymaHeader.x + 48);
      break;
    }
  }

  const ratios: Record<string, number> = {};
  const rawLabels: Record<string, string> = {};

  for (const cols of rows) {
    let parsedRatio: ParsedCedearRatio | null = null;
    for (let i = cols.length - 1; i >= 0; i--) {
      const candidate = parseCedearRatioString(cols[i].s);
      if (candidate) {
        parsedRatio = candidate;
        break;
      }
    }
    if (!parsedRatio) continue;

    const tickerToken = cols.find((c) => {
      if (c.x < minX || c.x > maxX) return false;
      const tk = c.s.trim().toUpperCase();
      return BYMA_TICKER_RE.test(tk) && !IGNORED_TICKER_TOKENS.has(tk);
    });
    if (!tickerToken) continue;

    const ticker = tickerToken.s.trim().toUpperCase();
    ratios[ticker] = parsedRatio.value;
    rawLabels[ticker] = parsedRatio.normalizedLabel;
  }

  return { ratios, rawLabels };
}

/**
 * Parsea filas de una hoja del Excel oficial de CEDEARs de Caja de Valores (CVSA).
 */
export function parseCvsaXlsxRows(sheetRows: unknown[][]): ParsedRatiosResult {
  const ratios: Record<string, number> = {};
  const rawLabels: Record<string, string> = {};

  let headerRowIdx = -1;
  let tickerCol = 1;
  let ratioCol: number | null = null;

  const scanLimit = Math.min(sheetRows.length, 15);
  for (let i = 0; i < scanLimit; i++) {
    const row = sheetRows[i] ?? [];
    const normalizedCells = row.map((c) => String(c ?? "").trim().toLowerCase());
    const bymaIdx = normalizedCells.findIndex(
      (txt) => txt.includes("byma") || txt.includes("símbolo") || txt.includes("simbolo")
    );
    const rIdx = normalizedCells.findIndex((txt) => txt.includes("ratio"));
    if (bymaIdx >= 0 || rIdx >= 0) {
      headerRowIdx = i;
      if (bymaIdx >= 0) tickerCol = bymaIdx;
      if (rIdx >= 0) ratioCol = rIdx;
      break;
    }
  }

  const startRow = headerRowIdx >= 0 ? headerRowIdx + 1 : 0;
  for (let i = startRow; i < sheetRows.length; i++) {
    const row = sheetRows[i] ?? [];
    const rawTicker = String(row[tickerCol] ?? "")
      .trim()
      .toUpperCase();
    if (!BYMA_TICKER_RE.test(rawTicker) || IGNORED_TICKER_TOKENS.has(rawTicker)) {
      continue;
    }

    let parsedRatio: ParsedCedearRatio | null = null;
    if (ratioCol !== null) {
      parsedRatio = parseCedearRatioString(String(row[ratioCol] ?? ""));
    }
    if (!parsedRatio) {
      for (const cell of row) {
        const candidate = parseCedearRatioString(String(cell ?? ""));
        if (candidate) {
          parsedRatio = candidate;
          break;
        }
      }
    }
    if (!parsedRatio) continue;

    ratios[rawTicker] = parsedRatio.value;
    rawLabels[rawTicker] = parsedRatio.normalizedLabel;
  }

  return { ratios, rawLabels };
}

/**
 * Compara los CEDEARs/ETFs guardados en la cartera del usuario contra el mapa oficial
 * y devuelve aquellos cuyo ratio actual difiere del oficial.
 */
export function detectPortfolioRatioMismatches(
  assets: InvestmentAsset[],
  officialRatios: Record<string, number>,
  officialLabels?: Record<string, string>
): PortfolioRatioMismatch[] {
  const mismatches: PortfolioRatioMismatch[] = [];

  for (const asset of assets) {
    if (asset.asset_class !== "CEDEAR" && asset.asset_class !== "ETF") {
      continue;
    }
    const tickerUpper = asset.ticker.trim().toUpperCase();
    const officialRatio = officialRatios[tickerUpper];
    if (!officialRatio || !Number.isFinite(officialRatio) || officialRatio <= 0) {
      continue;
    }

    const currentRatio =
      asset.ratio_cedear !== null && asset.ratio_cedear !== undefined
        ? Number(asset.ratio_cedear)
        : null;

    if (
      currentRatio === null ||
      Math.abs(currentRatio - officialRatio) > 0.001
    ) {
      mismatches.push({
        assetId: asset.id,
        ticker: tickerUpper,
        nombre: asset.nombre,
        currentRatio,
        officialRatio,
        officialLabel: formatCedearRatioLabel(
          officialRatio,
          officialLabels?.[tickerUpper]
        ),
      });
    }
  }

  return mismatches;
}
