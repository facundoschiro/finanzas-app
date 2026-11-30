import { NextResponse } from "next/server";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import * as XLSX from "xlsx";
import { parsePdfWithGeminiFallback } from "@/lib/finance/ai-statement-parser";
import { parsePdfStatementText } from "@/lib/finance/pdf-statement-parser";
import {
  parseCsvTextToRows,
  parseSpreadsheetStatement,
} from "@/lib/finance/spreadsheet-statement-parser";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentPeriod } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_STATEMENT_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

function extractSpreadsheetRows(buffer: Buffer): {
  sheetName: string;
  rows: string[][];
} {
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
      Array.isArray(r) ? r.map((c) => (c === null || c === undefined ? "" : String(c))) : []
    );
    if (rows.some((r) => r.some((c) => c.trim() !== ""))) {
      return { sheetName, rows };
    }
  }

  return { sheetName: workbook.SheetNames[0] ?? "Hoja 1", rows: [] };
}

export async function handleStatementParseRequest(req: Request) {
  try {
    if (isSupabaseConfigured()) {
      const supabase = await createServerSupabaseClient();
      const {
        data: { user },
      } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
      if (!user) {
        return NextResponse.json(
          { error: "Iniciá sesión para importar resúmenes." },
          { status: 401 }
        );
      }
    }

    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { error: "Enviá un archivo PDF, Excel (.xlsx/.xls) o CSV en multipart/form-data." },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const periodField = formData.get("fallbackPeriod");
    const userFullNameField = formData.get("userFullName");

    const fallbackPeriod =
      typeof periodField === "string" && /^\d{4}-\d{2}$/.test(periodField)
        ? periodField
        : getCurrentPeriod();

    const userFullName =
      typeof userFullNameField === "string" && userFullNameField.trim()
        ? userFullNameField.trim()
        : null;

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "No se recibió un archivo válido." },
        { status: 400 }
      );
    }

    if (file.size > MAX_STATEMENT_FILE_BYTES) {
      return NextResponse.json(
        { error: "El archivo supera el máximo permitido de 15 MB." },
        { status: 413 }
      );
    }

    const fileName = file.name;
    const lowerName = fileName.toLowerCase();
    const buffer = Buffer.from(await file.arrayBuffer());

    // 1. Excel (.xlsx / .xls / .xlsm)
    if (/\.(xlsx|xls|xlsm)$/i.test(lowerName)) {
      const { sheetName, rows } = extractSpreadsheetRows(buffer);
      const parsed = parseSpreadsheetStatement({
        rows,
        sheetName,
        fallbackPeriod,
        fileName,
        userFullName,
      });

      return NextResponse.json({
        fileName,
        fileKind: "SPREADSHEET",
        sheetName,
        parsed,
      });
    }

    // 2. CSV / TSV / TXT
    if (/\.(csv|tsv|txt)$/i.test(lowerName)) {
      let text = buffer.toString("utf8");
      if (text.includes("\ufffd")) {
        text = buffer.toString("latin1");
      }
      const rows = parseCsvTextToRows(text);
      const parsed = parseSpreadsheetStatement({
        rows,
        sheetName: "CSV",
        fallbackPeriod,
        fileName,
        userFullName,
      });

      return NextResponse.json({
        fileName,
        fileKind: "CSV",
        parsed,
      });
    }

    // 3. PDF
    if (lowerName.endsWith(".pdf") || file.type === "application/pdf") {
      const pdfData = await pdfParse(buffer);
      let parsed = parsePdfStatementText(pdfData.text, fallbackPeriod);

      // Capa 3: si es un banco nuevo sin detector exacto, intentar Gemini Flash si hay API key
      if (parsed.format === "GENERIC_TEXT" && process.env.GEMINI_API_KEY) {
        const aiParsed = await parsePdfWithGeminiFallback(
          pdfData.text,
          fallbackPeriod
        );
        if (aiParsed) {
          parsed = aiParsed;
        }
      }

      return NextResponse.json({
        fileName,
        fileKind: "PDF",
        pages: pdfData.numpages,
        parsed,
      });
    }

    return NextResponse.json(
      { error: "Formato no soportado. Subí un archivo .pdf, .xlsx, .xls o .csv." },
      { status: 400 }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Error al procesar el archivo: ${error.message}`
            : "Error inesperado leyendo el extracto.",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  return handleStatementParseRequest(req);
}
