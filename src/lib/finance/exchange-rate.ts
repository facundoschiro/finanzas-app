import { getTodayIso } from "@/lib/utils";
import type { ExchangeRate, ExchangeRateType } from "@/types/finance";

export const DEFAULT_FALLBACK_RATES: Record<ExchangeRateType, number> = {
  MEP: 1180,
  CCL: 1200,
  BLUE: 1210,
  OFICIAL: 1020,
  CRIPTO: 1195,
};

interface DolarApiItem {
  casa: string;
  nombre: string;
  compra: number;
  venta: number;
  fechaActualizacion?: string;
}

const CASA_TO_TYPE: Record<string, ExchangeRateType> = {
  bolsa: "MEP",
  contadoconliqui: "CCL",
  blue: "BLUE",
  oficial: "OFICIAL",
  cripto: "CRIPTO",
};

export async function fetchDolarApiRates(): Promise<ExchangeRate[]> {
  const response = await fetch("https://dolarapi.com/v1/dolares", {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Error consultando DolarApi: HTTP ${response.status}`);
  }

  const data = (await response.json()) as DolarApiItem[];
  const today = getTodayIso();
  const mapped: ExchangeRate[] = [];

  for (const item of data) {
    const tipo = CASA_TO_TYPE[item.casa?.toLowerCase()];
    if (!tipo) continue;
    const venta = Number(item.venta) || Number(item.compra);
    const compra = Number(item.compra) || venta;
    if (venta > 0) {
      mapped.push({
        fecha: today,
        tipo,
        compra,
        venta,
      });
    }
  }

  return mapped;
}

export function getLatestExchangeRate(
  rates: ExchangeRate[],
  tipo: ExchangeRateType,
  fecha?: string
): number {
  const matching = rates
    .filter((r) => r.tipo === tipo && r.venta > 0)
    .sort((a, b) => b.fecha.localeCompare(a.fecha));

  if (matching.length === 0) {
    return DEFAULT_FALLBACK_RATES[tipo];
  }

  if (fecha) {
    const exact = matching.find((r) => r.fecha === fecha);
    if (exact) return exact.venta;

    // Fallback al último valor registrado en fines de semana/feriados previos a la fecha
    const prior = matching.find((r) => r.fecha <= fecha);
    if (prior) return prior.venta;
  }

  return matching[0].venta;
}

export function getLatestRatesMap(
  rates: ExchangeRate[],
  fecha?: string
): Record<ExchangeRateType, number> {
  return {
    MEP: getLatestExchangeRate(rates, "MEP", fecha),
    CCL: getLatestExchangeRate(rates, "CCL", fecha),
    BLUE: getLatestExchangeRate(rates, "BLUE", fecha),
    OFICIAL: getLatestExchangeRate(rates, "OFICIAL", fecha),
    CRIPTO: getLatestExchangeRate(rates, "CRIPTO", fecha),
  };
}
