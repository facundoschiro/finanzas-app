import {
  frequencyPeriodsPerYear,
  generateFixedIncomeScheduleFromMetadata,
  normalizeFixedIncomeTicker,
  PRESET_FIXED_INCOME_SCHEDULES,
  type ScheduledCouponFlow,
} from "@/lib/investments/fixed-income-schedules";
import { FEATURED_CEDEARS_BY_TICKER } from "@/lib/investments/destacados-data";
import { getCountryDividendTaxInfo } from "@/lib/investments/valuation-engine";
import type { Currency } from "@/types/finance";
import type {
  InvestmentAsset,
  PortfolioPosition,
  PortfolioSummary,
  SavedValuation,
} from "@/types/investments";

export interface BondAnalyticsResult {
  assetId: string;
  ticker: string;
  nombre: string;
  hasSchedule: boolean;
  scheduleSource: "PRESET" | "CUSTOM" | "NONE";
  currency: Currency;
  maturityDate: string | null;
  cantidadNominal: number;
  /** Precio actual de mercado expresado cada 100 VN en la moneda de pago del bono */
  marketPricePer100Vn: number;
  residualVnPct: number;
  accruedInterestPer100Vn: number;
  technicalValuePer100Vn: number;
  parityPct: number | null;
  ytmPct: number | null;
  modifiedDurationYears: number | null;
  nextPaymentDate: string | null;
  nextPaymentAmountNative: number | null;
  next12mCashflowNative: number;
  next12mCashflowUsd: number;
  next12mCashflowArs: number;
  futureFlows: ScheduledCouponFlow[];
}

export interface IncomeCalendarEvent {
  id: string;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  assetId: string;
  ticker: string;
  nombre: string;
  kind: "CUPON" | "AMORTIZACION" | "CUPON_Y_AMORT" | "DIVIDENDO_EST";
  currency: Currency;
  amountNative: number;
  amountUsd: number;
  amountArs: number;
  couponPartNative: number;
  amortPartNative: number;
  estimated: boolean;
}

export interface MonthlyIncomeBucket {
  monthKey: string; // YYYY-MM
  monthLabel: string;
  couponsUsd: number;
  amortizationsUsd: number;
  dividendsUsd: number;
  totalUsd: number;
  totalArs: number;
}

export interface FixedIncomeDashboardData {
  bonds: BondAnalyticsResult[];
  monthlyBuckets: MonthlyIncomeBucket[];
  upcomingEvents: IncomeCalendarEvent[];
  total12mUsd: number;
  total12mArs: number;
  total12mCouponsAndAmortUsd: number;
  total12mDividendsUsd: number;
  weightedAvgYtmPct: number | null;
  weightedAvgDurationYears: number | null;
  weightedAvgParityPct: number | null;
}

const MS_PER_DAY = 86_400_000;

function round(n: number, d = 2): number {
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}

function daysBetweenIso(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / MS_PER_DAY);
}

function monthLabelFromKey(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, 1));
  return new Intl.DateTimeFormat("es-AR", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  }).format(dt);
}

function addMonthsKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function resolveScheduleForAsset(
  asset: InvestmentAsset,
  asOfDate: string
): {
  source: "PRESET" | "CUSTOM" | "NONE";
  currency: Currency;
  maturityDate: string | null;
  periodsPerYear: number;
  flows: ScheduledCouponFlow[];
} {
  if (asset.fixed_income_meta) {
    const flows = generateFixedIncomeScheduleFromMetadata(
      asset.fixed_income_meta,
      asOfDate
    );
    return {
      source: "CUSTOM",
      currency: asset.fixed_income_meta.monedaPago,
      maturityDate: asset.fixed_income_meta.fechaVencimiento,
      periodsPerYear: frequencyPeriodsPerYear(
        asset.fixed_income_meta.frecuenciaCupon
      ),
      flows,
    };
  }

  const baseTicker = normalizeFixedIncomeTicker(asset.ticker);
  const preset = PRESET_FIXED_INCOME_SCHEDULES[baseTicker];
  if (preset) {
    return {
      source: "PRESET",
      currency: preset.currency,
      maturityDate: preset.maturityDate,
      periodsPerYear: preset.periodsPerYear,
      flows: preset.cashflows,
    };
  }

  return {
    source: "NONE",
    currency: asset.moneda_cotizacion,
    maturityDate: null,
    periodsPerYear: 2,
    flows: [],
  };
}

/**
 * Calcula TIR (YTM %), Valor Técnico, Interés Corrido, Paridad (%) y Modified Duration
 * para cualquier bono u ON dado su precio de mercado cada 100 VN y cronograma completo.
 */
export function calculateBondMetrics(params: {
  cleanOrMarketPricePer100Vn: number;
  allFlows: ScheduledCouponFlow[];
  periodsPerYear?: number;
  asOfDate?: string;
}): {
  residualVnPct: number;
  accruedInterestPer100Vn: number;
  technicalValuePer100Vn: number;
  parityPct: number | null;
  ytmPct: number | null;
  modifiedDurationYears: number | null;
  futureFlows: ScheduledCouponFlow[];
} {
  const asOfDate =
    params.asOfDate && /^\d{4}-\d{2}-\d{2}$/.test(params.asOfDate)
      ? params.asOfDate
      : new Date().toISOString().slice(0, 10);

  const sorted = [...params.allFlows].sort((a, b) => a.date.localeCompare(b.date));
  const futureFlows = sorted.filter((f) => f.date > asOfDate);

  if (futureFlows.length === 0) {
    return {
      residualVnPct: 0,
      accruedInterestPer100Vn: 0,
      technicalValuePer100Vn: 0,
      parityPct: null,
      ytmPct: null,
      modifiedDurationYears: null,
      futureFlows: [],
    };
  }

  const residualVnPct = round(
    futureFlows.reduce((acc, f) => acc + f.amortizationPer100Vn, 0),
    4
  );

  // Interés corrido prorrateado respecto al cupón inmediatamente anterior y el próximo cupón
  const pastFlows = sorted.filter((f) => f.date <= asOfDate);
  const nextFlow = futureFlows[0];
  const prevDate =
    pastFlows.length > 0
      ? pastFlows[pastFlows.length - 1].date
      : (() => {
          const stepDays = Math.round(365 / Math.max(1, params.periodsPerYear ?? 2));
          const dt = new Date(Date.parse(nextFlow.date) - stepDays * MS_PER_DAY);
          return dt.toISOString().slice(0, 10);
        })();

  const totalDays = Math.max(1, daysBetweenIso(prevDate, nextFlow.date));
  const elapsedDays = Math.max(0, Math.min(totalDays, daysBetweenIso(prevDate, asOfDate)));
  const accruedInterestPer100Vn = round(
    nextFlow.couponPer100Vn * (elapsedDays / totalDays),
    4
  );

  const technicalValuePer100Vn = round(residualVnPct + accruedInterestPer100Vn, 4);
  const price = params.cleanOrMarketPricePer100Vn;
  const parityPct =
    price > 0 && technicalValuePer100Vn > 0
      ? round((price / technicalValuePer100Vn) * 100, 2)
      : null;

  if (price <= 0) {
    return {
      residualVnPct,
      accruedInterestPer100Vn,
      technicalValuePer100Vn,
      parityPct: null,
      ytmPct: null,
      modifiedDurationYears: null,
      futureFlows,
    };
  }

  // En Argentina los bonos cotizan "dirty" (precio de pizarra incluye interés corrido).
  const pvFlows = futureFlows.map((f) => ({
    tYears: Math.max(1 / 365, daysBetweenIso(asOfDate, f.date) / 365),
    amount: f.totalPer100Vn,
  }));

  const pvAtYield = (y: number): number => {
    const base = 1 + y;
    if (base <= 0) return Number.POSITIVE_INFINITY;
    return pvFlows.reduce((sum, f) => sum + f.amount * Math.pow(base, -f.tYears), 0);
  };

  let ytm: number | null = null;
  let lo = -0.95;
  let hi = 5.0; // hasta 500% TIR en bonos súper distressed
  const fLo = pvAtYield(lo) - price;
  const fHi = pvAtYield(hi) - price;

  if ((fLo >= 0 && fHi <= 0) || (fLo <= 0 && fHi >= 0)) {
    for (let iter = 0; iter < 85; iter++) {
      const mid = (lo + hi) / 2;
      const fMid = pvAtYield(mid) - price;
      if (Math.abs(fMid) < 1e-6 || Math.abs(hi - lo) < 1e-7) {
        ytm = mid;
        break;
      }
      if ((fLo > 0 && fMid > 0) || (fLo < 0 && fMid < 0)) {
        lo = mid;
      } else {
        hi = mid;
      }
      ytm = mid;
    }
  }

  let modifiedDurationYears: number | null = null;
  if (ytm !== null && Number.isFinite(ytm)) {
    const periods = Math.max(1, params.periodsPerYear ?? 2);
    let weightedSum = 0;
    let totalPv = 0;
    for (const f of pvFlows) {
      const pv = f.amount * Math.pow(1 + ytm, -f.tYears);
      weightedSum += f.tYears * pv;
      totalPv += pv;
    }
    if (totalPv > 0) {
      const macaulay = weightedSum / totalPv;
      modifiedDurationYears = round(macaulay / (1 + ytm / periods), 2);
    }
  }

  return {
    residualVnPct,
    accruedInterestPer100Vn,
    technicalValuePer100Vn,
    parityPct,
    ytmPct: ytm !== null ? round(ytm * 100, 2) : null,
    modifiedDurationYears,
    futureFlows,
  };
}

/**
 * Construye análisis de renta fija + calendario unificado de cobros a 12 meses
 * (cupones/amortizaciones + dividendos netos estimados de CEDEARs/ETFs/US en cartera).
 */
export function buildFixedIncomeAndIncomeCalendar(params: {
  summary: PortfolioSummary;
  valuations: SavedValuation[];
  referenceFxRate: number;
  asOfDate?: string;
}): FixedIncomeDashboardData {
  const asOfDate =
    params.asOfDate && /^\d{4}-\d{2}-\d{2}$/.test(params.asOfDate)
      ? params.asOfDate
      : new Date().toISOString().slice(0, 10);

  const safeFx = params.referenceFxRate > 0 ? params.referenceFxRate : 1;
  const horizonEndDate = (() => {
    const [y, m, d] = asOfDate.split("-").map(Number);
    const dt = new Date(Date.UTC(y + 1, m - 1, d));
    return dt.toISOString().slice(0, 10);
  })();

  const startMonthKey = asOfDate.slice(0, 7);
  const bucketsByMonth = new Map<string, MonthlyIncomeBucket>();
  for (let i = 0; i < 12; i++) {
    const monthKey = addMonthsKey(startMonthKey, i);
    bucketsByMonth.set(monthKey, {
      monthKey,
      monthLabel: monthLabelFromKey(monthKey),
      couponsUsd: 0,
      amortizationsUsd: 0,
      dividendsUsd: 0,
      totalUsd: 0,
      totalArs: 0,
    });
  }

  const valuationByTicker = new Map<string, SavedValuation>();
  for (const val of params.valuations) {
    valuationByTicker.set(val.ticker.toUpperCase(), val);
    if (val.ticker_cedear) {
      valuationByTicker.set(val.ticker_cedear.toUpperCase(), val);
    }
  }

  const bonds: BondAnalyticsResult[] = [];
  const upcomingEvents: IncomeCalendarEvent[] = [];

  const fiPositions = params.summary.positions.filter(
    (p) => p.asset.asset_class === "BONO" || p.asset.asset_class === "ON"
  );

  for (const pos of fiPositions) {
    const schedule = resolveScheduleForAsset(pos.asset, asOfDate);
    // Expresar el precio actual por 100 VN en la moneda del cronograma del bono
    const marketPricePer100Vn =
      schedule.currency === "USD"
        ? pos.precioActualUsd * 100
        : pos.precioActualArs * 100;

    const metrics =
      schedule.flows.length > 0
        ? calculateBondMetrics({
            cleanOrMarketPricePer100Vn: marketPricePer100Vn,
            allFlows: schedule.flows,
            periodsPerYear: schedule.periodsPerYear,
            asOfDate,
          })
        : {
            residualVnPct: 100,
            accruedInterestPer100Vn: 0,
            technicalValuePer100Vn: 100,
            parityPct: null,
            ytmPct: null,
            modifiedDurationYears: null,
            futureFlows: [],
          };

    const factorUnits = pos.cantidad / 100;
    let next12mNative = 0;

    for (const flow of metrics.futureFlows) {
      if (flow.date > horizonEndDate) continue;
      const couponNative = flow.couponPer100Vn * factorUnits;
      const amortNative = flow.amortizationPer100Vn * factorUnits;
      const totalNative = couponNative + amortNative;
      if (totalNative <= 0) continue;

      next12mNative += totalNative;
      const couponUsd =
        schedule.currency === "USD" ? couponNative : couponNative / safeFx;
      const amortUsd =
        schedule.currency === "USD" ? amortNative : amortNative / safeFx;
      const totalUsd = couponUsd + amortUsd;
      const totalArs = totalUsd * safeFx;

      const monthKey = flow.date.slice(0, 7);
      const bucket = bucketsByMonth.get(monthKey);
      if (bucket) {
        bucket.couponsUsd += couponUsd;
        bucket.amortizationsUsd += amortUsd;
        bucket.totalUsd += totalUsd;
        bucket.totalArs += totalArs;
      }

      const kind: IncomeCalendarEvent["kind"] =
        couponNative > 0 && amortNative > 0
          ? "CUPON_Y_AMORT"
          : amortNative > 0
            ? "AMORTIZACION"
            : "CUPON";

      upcomingEvents.push({
        id: `${pos.asset.id}:${flow.date}`,
        date: flow.date,
        monthKey,
        assetId: pos.asset.id,
        ticker: pos.asset.ticker,
        nombre: pos.asset.nombre,
        kind,
        currency: schedule.currency,
        amountNative: round(totalNative, 2),
        amountUsd: round(totalUsd, 2),
        amountArs: round(totalArs, 2),
        couponPartNative: round(couponNative, 2),
        amortPartNative: round(amortNative, 2),
        estimated: schedule.source === "NONE",
      });
    }

    const nextFlow = metrics.futureFlows[0];
    const next12mUsd =
      schedule.currency === "USD" ? next12mNative : next12mNative / safeFx;

    bonds.push({
      assetId: pos.asset.id,
      ticker: pos.asset.ticker,
      nombre: pos.asset.nombre,
      hasSchedule: schedule.flows.length > 0,
      scheduleSource: schedule.source,
      currency: schedule.currency,
      maturityDate: schedule.maturityDate,
      cantidadNominal: pos.cantidad,
      marketPricePer100Vn: round(marketPricePer100Vn, 2),
      residualVnPct: metrics.residualVnPct,
      accruedInterestPer100Vn: metrics.accruedInterestPer100Vn,
      technicalValuePer100Vn: metrics.technicalValuePer100Vn,
      parityPct: metrics.parityPct,
      ytmPct: metrics.ytmPct,
      modifiedDurationYears: metrics.modifiedDurationYears,
      nextPaymentDate: nextFlow?.date ?? null,
      nextPaymentAmountNative: nextFlow
        ? round(nextFlow.totalPer100Vn * factorUnits, 2)
        : null,
      next12mCashflowNative: round(next12mNative, 2),
      next12mCashflowUsd: round(next12mUsd, 2),
      next12mCashflowArs: round(next12mUsd * safeFx, 2),
      futureFlows: metrics.futureFlows,
    });
  }

  // Proyección trimestral de dividendos netos de acciones/CEDEARs/ETFs con dividend yield conocido
  const equityPositions = params.summary.positions.filter(
    (p) =>
      p.asset.asset_class === "CEDEAR" ||
      p.asset.asset_class === "ETF" ||
      p.asset.asset_class === "ACCION_US" ||
      p.asset.asset_class === "ACCION_AR"
  );

  for (const pos of equityPositions) {
    if (pos.valuacionUsd <= 0) continue;
    const usaTicker = (pos.asset.ticker_usa ?? pos.asset.ticker).toUpperCase();
    const savedVal =
      valuationByTicker.get(usaTicker) ??
      valuationByTicker.get(pos.asset.ticker.toUpperCase());
    const snapYieldPct = (() => {
      const pctRaw = savedVal?.fundamentals_snapshot_json?.dividendYieldPct;
      if (typeof pctRaw === "number" && Number.isFinite(pctRaw) && pctRaw > 0) {
        return pctRaw;
      }
      const decRaw = savedVal?.fundamentals_snapshot_json?.dividendYield;
      if (typeof decRaw === "number" && Number.isFinite(decRaw) && decRaw > 0) {
        return decRaw <= 1 ? decRaw * 100 : decRaw;
      }
      const featured = FEATURED_CEDEARS_BY_TICKER[usaTicker];
      return featured?.dividendYieldInformePct ?? null;
    })();

    if (!snapYieldPct || snapYieldPct <= 0) continue;

    const country = savedVal?.pais ?? FEATURED_CEDEARS_BY_TICKER[usaTicker]?.pais ?? null;
    const taxInfo = getCountryDividendTaxInfo(country);
    const withholdingPct = taxInfo?.withholdingPct ?? 30;
    const netFactor =
      pos.asset.asset_class === "ACCION_AR"
        ? 0.93
        : 1 - withholdingPct / 100;

    const annualNetUsd = pos.valuacionUsd * (snapYieldPct / 100) * netFactor;
    if (annualNetUsd < 0.25) continue;

    const quarterlyUsd = annualNetUsd / 4;
    // Proyección trimestral (meses +2, +5, +8, +11)
    for (const offset of [2, 5, 8, 11]) {
      const monthKey = addMonthsKey(startMonthKey, offset);
      const bucket = bucketsByMonth.get(monthKey);
      if (!bucket) continue;

      const payDate = `${monthKey}-15`;
      bucket.dividendsUsd += quarterlyUsd;
      bucket.totalUsd += quarterlyUsd;
      bucket.totalArs += quarterlyUsd * safeFx;

      upcomingEvents.push({
        id: `div:${pos.asset.id}:${monthKey}`,
        date: payDate,
        monthKey,
        assetId: pos.asset.id,
        ticker: pos.asset.ticker,
        nombre: pos.asset.nombre,
        kind: "DIVIDENDO_EST",
        currency: "USD",
        amountNative: round(quarterlyUsd, 2),
        amountUsd: round(quarterlyUsd, 2),
        amountArs: round(quarterlyUsd * safeFx, 2),
        couponPartNative: 0,
        amortPartNative: 0,
        estimated: true,
      });
    }
  }

  upcomingEvents.sort((a, b) => a.date.localeCompare(b.date));
  const monthlyBuckets = Array.from(bucketsByMonth.values()).map((b) => ({
    ...b,
    couponsUsd: round(b.couponsUsd, 2),
    amortizationsUsd: round(b.amortizationsUsd, 2),
    dividendsUsd: round(b.dividendsUsd, 2),
    totalUsd: round(b.totalUsd, 2),
    totalArs: round(b.totalArs, 2),
  }));

  const total12mCouponsAndAmortUsd = round(
    monthlyBuckets.reduce((acc, b) => acc + b.couponsUsd + b.amortizationsUsd, 0),
    2
  );
  const total12mDividendsUsd = round(
    monthlyBuckets.reduce((acc, b) => acc + b.dividendsUsd, 0),
    2
  );
  const total12mUsd = round(total12mCouponsAndAmortUsd + total12mDividendsUsd, 2);

  // Promedios ponderados por valuación actual de cada bono
  let totalBondWeightUsd = 0;
  let ytmNum = 0;
  let durNum = 0;
  let parNum = 0;
  let ytmDen = 0;
  let durDen = 0;
  let parDen = 0;

  for (const b of bonds) {
    const pos = fiPositions.find((p) => p.asset.id === b.assetId);
    const w = pos?.valuacionUsd ?? 0;
    if (w <= 0) continue;
    totalBondWeightUsd += w;
    if (b.ytmPct !== null) {
      ytmNum += b.ytmPct * w;
      ytmDen += w;
    }
    if (b.modifiedDurationYears !== null) {
      durNum += b.modifiedDurationYears * w;
      durDen += w;
    }
    if (b.parityPct !== null) {
      parNum += b.parityPct * w;
      parDen += w;
    }
  }

  return {
    bonds,
    monthlyBuckets,
    upcomingEvents,
    total12mUsd,
    total12mArs: round(total12mUsd * safeFx, 2),
    total12mCouponsAndAmortUsd,
    total12mDividendsUsd,
    weightedAvgYtmPct: totalBondWeightUsd > 0 && ytmDen > 0 ? round(ytmNum / ytmDen, 2) : null,
    weightedAvgDurationYears:
      totalBondWeightUsd > 0 && durDen > 0 ? round(durNum / durDen, 2) : null,
    weightedAvgParityPct:
      totalBondWeightUsd > 0 && parDen > 0 ? round(parNum / parDen, 2) : null,
  };
}

export function getBondPositionHelper(
  pos: PortfolioPosition,
  referenceFxRate: number
) {
  const safeFx = referenceFxRate > 0 ? referenceFxRate : 1;
  return {
    valueUsd: round(pos.valuacionUsd, 2),
    valueArs: round(pos.valuacionUsd * safeFx, 2),
  };
}
