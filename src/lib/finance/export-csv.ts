import type { Category, Transaction, UnifiedExpenseItem } from "@/types/finance";

function escapeCsv(value: string | number | boolean): string {
  const str = String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateTransactionsCsv(params: {
  transactions: Transaction[];
  installmentItems: UnifiedExpenseItem[];
  categories: Category[];
  period: string;
}): string {
  const { transactions, installmentItems, categories, period } = params;
  const catMap = new Map(categories.map((c) => [c.id, c.nombre]));

  const headers = [
    "Origen",
    "Fecha",
    "Tipo",
    "Descripcion",
    "Categoria",
    "Monto",
    "Moneda",
    "FX_Snapshot",
    "Es_Fijo",
    "Es_Necesario",
    "Metodo_Pago",
    "Estado",
  ];

  const rows: string[] = [headers.join(",")];

  for (const tx of transactions) {
    if (!tx.fecha.startsWith(period)) continue;
    rows.push(
      [
        "Movimiento",
        tx.fecha,
        tx.tipo,
        tx.descripcion,
        (tx.category_id && catMap.get(tx.category_id)) || "Sin categoría",
        tx.monto,
        tx.moneda,
        tx.fx_rate_snapshot,
        tx.es_fijo ? "SI" : "NO",
        tx.es_necesario ? "SI" : "NO",
        tx.metodo_pago,
        tx.estado,
      ]
        .map(escapeCsv)
        .join(",")
    );
  }

  for (const inst of installmentItems) {
    if (inst.source !== "INSTALLMENT") continue;
    rows.push(
      [
        `Cuota (${inst.card_name ?? "Tarjeta"})`,
        inst.fecha,
        "EGRESO",
        inst.descripcion,
        (inst.category_id && catMap.get(inst.category_id)) || "Tarjeta",
        inst.montoOriginal,
        inst.moneda,
        "",
        "NO",
        inst.es_necesario ? "SI" : "NO",
        "CREDITO",
        inst.estado,
      ]
        .map(escapeCsv)
        .join(",")
    );
  }

  return rows.join("\n");
}
