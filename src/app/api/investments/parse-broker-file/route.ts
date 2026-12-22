import { NextResponse } from "next/server";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import * as XLSX from "xlsx";
import {
  DEFAULT_FALLBACK_RATES,
  fetchDolarApiRates,
  getLatestRatesMap,
} from "@/lib/finance/exchange-rate";
import { parseCsvTextToRows } from "@/lib/finance/spreadsheet-statement-parser";
import {
  markBrokerImportDuplicates,
  parseBrokerPdfTextDeterministic,
  parseBrokerPdfWithGeminiFallback,
  parseBrokerSpreadsheetRows,
} from "@/lib/investments/broker-import-parser";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ExchangeRate, ExchangeRateType } from "@/types/finance";
import type {
  BrokerId,
  BrokerImportParseResult,
  InvestmentAsset,
  InvestmentFxType,
  InvestmentTransaction,
  ParsedBrokerRow,
} from "@/types/investments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BROKER_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

const TYPE_TO_ARGENTINADATOS: Partial<Record<ExchangeRateType, string>> = {
  CCL: "contadoconliqui",
  MEP: "bolsa",
  OFICIAL: "oficial",
  CRIPTO: "cripto",
  BLUE: "blue",
};

function extractSpreadsheetRows(buffer: Buffer): string[][] {
  const workbook = XLSX.read(buffer, {
    type: "buffer",
    raw: false,
    dateNF: "dd/mm/yyyy",
  });

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
      raw: false,
    });
    const rows = rawRows.map((r) =>
      Array.isArray(r)
        ? r.map((c) => (c === null || c === undefined ? "" : String(c)))
        : []
    );
    if (rows.some((r) => r.some((c) => c.trim() !== ""))) {
      return rows;
    }
  }
  return [];
}

async function fetchArgentinaDatosDateRate(
  dateStr: string,
  fxTipo: InvestmentFxType
): Promise<number | null> {
  const lookupTipo: ExchangeRateType =
    fxTipo === "USD_DIRECTO" || fxTipo === "MANUAL" ? "CCL" : fxTipo;
  const casa = TYPE_TO_ARGENTINADATOS[lookupTipo];
  if (!casa || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;

  const [yyyy, mm, dd] = dateStr.split("-");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(
      `https://api.argentinadatos.com/v1/cotizaciones/dolares/${casa}/${yyyy}/${mm}/${dd}`,
      { signal: controller.signal, cache: "no-store" }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { venta?: number; compra?: number };
    const rate = Number(json.venta || json.compra || 0);
    return Number.isFinite(rate) && rate > 0 ? rate : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveHistoricalFxSnapshots(params: {
  rows: ParsedBrokerRow[];
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>;
}): Promise<ParsedBrokerRow[]> {
  if (params.rows.length === 0) return params.rows;

  const fallbackRates = { ...DEFAULT_FALLBACK_RATES };
  const dbRatesByDateTipo = new Map<string, number>();

  if (params.supabase) {
    const dates = params.rows.map((r) => r.fecha).sort();
    const minDate = dates[0];
    const maxDate = dates[dates.length - 1];
    const { data } = await params.supabase
      .from("exchange_rates")
      .select("fecha, tipo, venta, compra")
      .gte("fecha", minDate)
      .lte("fecha", maxDate);

    for (const r of data ?? []) {
      const val = Number(r.venta || r.compra || 0);
      if (val > 0) {
        dbRatesByDateTipo.set(`${String(r.fecha)}::${String(r.tipo)}`, val);
      }
    }

    const { data: latestData } = await params.supabase
      .from("exchange_rates")
      .select("fecha, tipo, compra, venta")
      .order("fecha", { ascending: false })
      .limit(30);
    if (latestData && latestData.length > 0) {
      const normalized: ExchangeRate[] = latestData.map((r) => ({
        fecha: String(r.fecha),
        tipo: r.tipo as ExchangeRateType,
        compra: Number(r.compra) || 0,
        venta: Number(r.venta) || 0,
      }));
      Object.assign(fallbackRates, getLatestRatesMap(normalized));
    }
  } else {
    try {
      const live = await fetchDolarApiRates();
      if (live.length > 0) {
        Object.assign(fallbackRates, getLatestRatesMap(live));
      }
    } catch {
      // Mantiene fallback por defecto
    }
  }

  // Resolver pares únicos (fecha, tipo) faltantes en lotes acotados
  const uniquePairs = Array.from(
    new Set(params.rows.map((r) => `${r.fecha}::${r.fx_rate_tipo}`))
  ).slice(0, 25);

  const resolvedMap = new Map<string, number>();
  await Promise.all(
    uniquePairs.map(async (pairKey) => {
      const [dateStr, fxTipoRaw] = pairKey.split("::");
      const fxTipo = fxTipoRaw as InvestmentFxType;
      const mappedTipo: ExchangeRateType =
        fxTipo === "USD_DIRECTO" || fxTipo === "MANUAL" ? "CCL" : fxTipo;

      const dbHit = dbRatesByDateTipo.get(`${dateStr}::${mappedTipo}`);
      if (dbHit && dbHit > 0) {
        resolvedMap.set(pairKey, dbHit);
        return;
      }

      const apiHit = await fetchArgentinaDatosDateRate(dateStr, fxTipo);
      if (apiHit && apiHit > 0) {
        resolvedMap.set(pairKey, apiHit);
        return;
      }

      resolvedMap.set(pairKey, fallbackRates[mappedTipo] || fallbackRates.CCL);
    })
  );

  return params.rows.map((r) => {
    const key = `${r.fecha}::${r.fx_rate_tipo}`;
    const mappedTipo: ExchangeRateType =
      r.fx_rate_tipo === "USD_DIRECTO" || r.fx_rate_tipo === "MANUAL"
        ? "CCL"
        : r.fx_rate_tipo;
    const fx =
      r.fx_rate_snapshot && r.fx_rate_snapshot > 0
        ? r.fx_rate_snapshot
        : resolvedMap.get(key) ?? fallbackRates[mappedTipo] ?? fallbackRates.CCL;
    return {
      ...r,
      fx_rate_snapshot: Math.round(fx * 100) / 100,
    };
  });
}

export async function POST(req: Request) {
  try {
    let existingAssets: InvestmentAsset[] = [];
    let existingTransactions: InvestmentTransaction[] = [];
    const supabase = isSupabaseConfigured()
      ? await createServerSupabaseClient()
      : null;

    if (isSupabaseConfigured()) {
      const {
        data: { user },
      } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
      if (!user) {
        return NextResponse.json(
          { error: "Iniciá sesión para importar operaciones." },
          { status: 401 }
        );
      }
      if (supabase) {
        const [{ data: aData }, { data: tData }] = await Promise.all([
          supabase.from("inv_assets").select("*").eq("user_id", user.id),
          supabase.from("inv_transactions").select("*").eq("user_id", user.id),
        ]);
        existingAssets = (aData ?? []) as InvestmentAsset[];
        existingTransactions = (tData ?? []) as InvestmentTransaction[];
      }
    }

    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { error: "Enviá un archivo .xlsx, .xls, .csv o .pdf válido." },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const brokerHintRaw = formData.get("brokerHint");
    const demoAssetsRaw = formData.get("existingAssetsJson");
    const demoTxsRaw = formData.get("existingTransactionsJson");

    if (!isSupabaseConfigured()) {
      try {
        if (typeof demoAssetsRaw === "string" && demoAssetsRaw.trim()) {
          existingAssets = JSON.parse(demoAssetsRaw) as InvestmentAsset[];
        }
        if (typeof demoTxsRaw === "string" && demoTxsRaw.trim()) {
          existingTransactions = JSON.parse(demoTxsRaw) as InvestmentTransaction[];
        }
      } catch {
        // Ignorar JSON demo malformado
      }
    }

    const brokerHint: BrokerId | "AUTO" =
      typeof brokerHintRaw === "string" &&
      [
        "AUTO",
        "IOL",
        "BALANZ",
        "PPI",
        "BULL_MARKET",
        "COCOS",
        "BINANCE",
        "GENERICO",
      ].includes(brokerHintRaw)
        ? (brokerHintRaw as BrokerId | "AUTO")
        : "AUTO";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "No se recibió ningún archivo." },
        { status: 400 }
      );
    }

    if (file.size > MAX_BROKER_FILE_BYTES) {
      return NextResponse.json(
        { error: "El archivo supera el límite de 15 MB." },
        { status: 413 }
      );
    }

    const fileName = file.name;
    const lowerName = fileName.toLowerCase();
    const buffer = Buffer.from(await file.arrayBuffer());
    let parseResult: BrokerImportParseResult | null = null;

    if (/\.(xlsx|xls|xlsm)$/i.test(lowerName)) {
      const rows = extractSpreadsheetRows(buffer);
      parseResult = parseBrokerSpreadsheetRows({
        rows,
        brokerHint,
        existingAssets,
        existingTransactions,
      });
    } else if (/\.(csv|tsv|txt)$/i.test(lowerName)) {
      let text = buffer.toString("utf8");
      if (text.includes("\ufffd")) {
        text = buffer.toString("latin1");
      }
      const rows = parseCsvTextToRows(text);
      parseResult = parseBrokerSpreadsheetRows({
        rows,
        brokerHint,
        existingAssets,
        existingTransactions,
      });
    } else if (lowerName.endsWith(".pdf") || file.type === "application/pdf") {
      const pdfData = await pdfParse(buffer);
      parseResult = parseBrokerPdfTextDeterministic({
        text: pdfData.text,
        brokerHint,
        existingAssets,
        existingTransactions,
      });

      if (parseResult.rows.length === 0 && process.env.GEMINI_API_KEY) {
        const aiResult = await parseBrokerPdfWithGeminiFallback({
          text: pdfData.text,
          existingAssets,
          existingTransactions,
        });
        if (aiResult && aiResult.rows.length > 0) {
          parseResult = aiResult;
        }
      }
    } else {
      return NextResponse.json(
        {
          error:
            "Formato no soportado. Subí un archivo .xlsx, .xls, .csv o .pdf.",
        },
        { status: 400 }
      );
    }

    const withFx = await resolveHistoricalFxSnapshots({
      rows: parseResult.rows,
      supabase,
    });
    const finalRows = markBrokerImportDuplicates({
      rows: withFx,
      existingAssets,
      existingTransactions,
    });

    return NextResponse.json({
      ok: true,
      fileName,
      result: {
        ...parseResult,
        rows: finalRows,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Error leyendo el archivo: ${err.message}`
            : "Error inesperado procesando el archivo del broker.",
      },
      { status: 500 }
    );
  }
}
