import { NextResponse } from "next/server";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { parsePdfStatementText } from "@/lib/finance/pdf-statement-parser";
import { getCurrentPeriod } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { error: "Enviá un archivo PDF en formato multipart/form-data." },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const periodField = formData.get("fallbackPeriod");
    const fallbackPeriod =
      typeof periodField === "string" && /^\d{4}-\d{2}$/.test(periodField)
        ? periodField
        : getCurrentPeriod();

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "No se recibió un archivo PDF válido." },
        { status: 400 }
      );
    }

    const fileName = file.name;
    const arrayBuf = await file.arrayBuffer();
    const pdfBuffer = Buffer.from(arrayBuf);

    const pdfData = await pdfParse(pdfBuffer);
    const parsed = parsePdfStatementText(pdfData.text, fallbackPeriod);

    return NextResponse.json({
      fileName,
      pages: pdfData.numpages,
      parsed,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Error al procesar el PDF: ${error.message}`
            : "Error inesperado leyendo el PDF.",
      },
      { status: 500 }
    );
  }
}
