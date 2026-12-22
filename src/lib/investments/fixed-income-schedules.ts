import type { Currency } from "@/types/finance";
import type { FixedIncomeMetadata, FixedIncomePaymentFrequency } from "@/types/investments";

export interface ScheduledCouponFlow {
  date: string; // YYYY-MM-DD
  couponPer100Vn: number;
  amortizationPer100Vn: number;
  totalPer100Vn: number;
  residualAfterPer100Vn: number;
  currency: Currency;
}

export interface PresetBondDefinition {
  baseTicker: string;
  nombre: string;
  issuer: string;
  law: "LEY_ARGENTINA" | "LEY_NY";
  isSovereign: boolean;
  currency: Currency;
  maturityDate: string;
  dayCountBasis: 360 | 365;
  periodsPerYear: number;
  /** Cronograma completo cada 100 VN originales de emisión */
  cashflows: ScheduledCouponFlow[];
}

function addMonthsIso(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, d));
  return dt.toISOString().slice(0, 10);
}

function buildSemiAnnualJanJulSchedule(params: {
  startCouponDate: string;
  endDate: string;
  annualCouponByYear: (year: number, date: string) => number;
  amortizationMap: Record<string, number>;
  currency?: Currency;
}): ScheduledCouponFlow[] {
  const out: ScheduledCouponFlow[] = [];
  let residual = 100;
  let current = params.startCouponDate;

  while (current <= params.endDate && residual > 1e-6) {
    const year = Number(current.slice(0, 4));
    const annualRatePct = params.annualCouponByYear(year, current);
    const amort = Math.min(residual, params.amortizationMap[current] ?? 0);
    const coupon = (residual * (annualRatePct / 100)) / 2;
    residual = Math.max(0, residual - amort);

    out.push({
      date: current,
      couponPer100Vn: Math.round(coupon * 10000) / 10000,
      amortizationPer100Vn: Math.round(amort * 10000) / 10000,
      totalPer100Vn: Math.round((coupon + amort) * 10000) / 10000,
      residualAfterPer100Vn: Math.round(residual * 10000) / 10000,
      currency: params.currency ?? "USD",
    });

    current = addMonthsIso(current, 6);
  }

  return out;
}

function buildUniformSemiAnnualOnSchedule(params: {
  couponDates: string[];
  annualRatePct: number;
  amortizations?: Record<string, number>;
  currency?: Currency;
}): ScheduledCouponFlow[] {
  const out: ScheduledCouponFlow[] = [];
  let residual = 100;
  const lastIdx = params.couponDates.length - 1;

  params.couponDates.forEach((date, idx) => {
    const amort =
      idx === lastIdx
        ? residual
        : Math.min(residual, params.amortizations?.[date] ?? 0);
    const coupon = (residual * (params.annualRatePct / 100)) / 2;
    residual = Math.max(0, residual - amort);

    out.push({
      date,
      couponPer100Vn: Math.round(coupon * 10000) / 10000,
      amortizationPer100Vn: Math.round(amort * 10000) / 10000,
      totalPer100Vn: Math.round((coupon + amort) * 10000) / 10000,
      residualAfterPer100Vn: Math.round(residual * 10000) / 10000,
      currency: params.currency ?? "USD",
    });
  });

  return out;
}

function buildDatesEverySixMonths(start: string, count: number): string[] {
  const dates: string[] = [];
  for (let i = 0; i < count; i++) {
    dates.push(addMonthsIso(start, i * 6));
  }
  return dates;
}

// Amortizaciones AL30/GD30 (4% en jul-2024 + 12 cuotas de 8% ene-2025..jul-2030 = 100%)
const AL30_AMORT: Record<string, number> = {
  "2024-07-09": 4,
  "2025-01-09": 8,
  "2025-07-09": 8,
  "2026-01-09": 8,
  "2026-07-09": 8,
  "2027-01-09": 8,
  "2027-07-09": 8,
  "2028-01-09": 8,
  "2028-07-09": 8,
  "2029-01-09": 8,
  "2029-07-09": 8,
  "2030-01-09": 8,
  "2030-07-09": 8,
};

// Amortizaciones AL35/GD35 (10 cuotas semestrales de 10% desde ene-2031 hasta jul-2035)
const AL35_AMORT: Record<string, number> = {
  "2031-01-09": 10,
  "2031-07-09": 10,
  "2032-01-09": 10,
  "2032-07-09": 10,
  "2033-01-09": 10,
  "2033-07-09": 10,
  "2034-01-09": 10,
  "2034-07-09": 10,
  "2035-01-09": 10,
  "2035-07-09": 10,
};

// Amortizaciones AE38 (22 cuotas desde jul-2027 hasta ene-2038)
const AE38_AMORT: Record<string, number> = (() => {
  const dates = buildDatesEverySixMonths("2027-07-09", 22);
  const map: Record<string, number> = {};
  let sum = 0;
  dates.forEach((d, idx) => {
    if (idx === dates.length - 1) {
      map[d] = Math.round((100 - sum) * 10000) / 10000;
    } else {
      map[d] = 4.545;
      sum += 4.545;
    }
  });
  return map;
})();

// Amortizaciones AL41 (28 cuotas desde ene-2028 hasta jul-2041)
const AL41_AMORT: Record<string, number> = (() => {
  const dates = buildDatesEverySixMonths("2028-01-09", 28);
  const map: Record<string, number> = {};
  let sum = 0;
  dates.forEach((d, idx) => {
    if (idx === dates.length - 1) {
      map[d] = Math.round((100 - sum) * 10000) / 10000;
    } else {
      map[d] = 3.57;
      sum += 3.57;
    }
  });
  return map;
})();

const AL30_CASHFLOWS = buildSemiAnnualJanJulSchedule({
  startCouponDate: "2024-01-09",
  endDate: "2030-07-09",
  annualCouponByYear: (_y, date) => (date <= "2027-07-09" ? 0.75 : 1.75),
  amortizationMap: AL30_AMORT,
});

const AL35_CASHFLOWS = buildSemiAnnualJanJulSchedule({
  startCouponDate: "2024-01-09",
  endDate: "2035-07-09",
  annualCouponByYear: (_y, date) => {
    if (date <= "2027-07-09") return 4.125;
    if (date <= "2028-07-09") return 4.75;
    return 5.0;
  },
  amortizationMap: AL35_AMORT,
});

const AE38_CASHFLOWS = buildSemiAnnualJanJulSchedule({
  startCouponDate: "2024-01-09",
  endDate: "2038-01-09",
  annualCouponByYear: (_y, date) => (date <= "2024-07-09" ? 4.25 : 5.0),
  amortizationMap: AE38_AMORT,
});

const AL41_CASHFLOWS = buildSemiAnnualJanJulSchedule({
  startCouponDate: "2024-01-09",
  endDate: "2041-07-09",
  annualCouponByYear: (_y, date) => {
    if (date <= "2027-07-09") return 3.5;
    if (date <= "2029-07-09") return 4.875;
    return 4.875;
  },
  amortizationMap: AL41_AMORT,
});

export const PRESET_FIXED_INCOME_SCHEDULES: Record<string, PresetBondDefinition> = {
  AL30: {
    baseTicker: "AL30",
    nombre: "Bono República Argentina Step-Up 2030 (Ley AR)",
    issuer: "República Argentina",
    law: "LEY_ARGENTINA",
    isSovereign: true,
    currency: "USD",
    maturityDate: "2030-07-09",
    dayCountBasis: 360,
    periodsPerYear: 2,
    cashflows: AL30_CASHFLOWS,
  },
  GD30: {
    baseTicker: "GD30",
    nombre: "Bono Global República Argentina Step-Up 2030 (Ley NY)",
    issuer: "República Argentina",
    law: "LEY_NY",
    isSovereign: true,
    currency: "USD",
    maturityDate: "2030-07-09",
    dayCountBasis: 360,
    periodsPerYear: 2,
    cashflows: AL30_CASHFLOWS,
  },
  AL35: {
    baseTicker: "AL35",
    nombre: "Bono República Argentina Step-Up 2035 (Ley AR)",
    issuer: "República Argentina",
    law: "LEY_ARGENTINA",
    isSovereign: true,
    currency: "USD",
    maturityDate: "2035-07-09",
    dayCountBasis: 360,
    periodsPerYear: 2,
    cashflows: AL35_CASHFLOWS,
  },
  GD35: {
    baseTicker: "GD35",
    nombre: "Bono Global República Argentina Step-Up 2035 (Ley NY)",
    issuer: "República Argentina",
    law: "LEY_NY",
    isSovereign: true,
    currency: "USD",
    maturityDate: "2035-07-09",
    dayCountBasis: 360,
    periodsPerYear: 2,
    cashflows: AL35_CASHFLOWS,
  },
  AE38: {
    baseTicker: "AE38",
    nombre: "Bono República Argentina Step-Up 2038 (Ley AR)",
    issuer: "República Argentina",
    law: "LEY_ARGENTINA",
    isSovereign: true,
    currency: "USD",
    maturityDate: "2038-01-09",
    dayCountBasis: 360,
    periodsPerYear: 2,
    cashflows: AE38_CASHFLOWS,
  },
  AL41: {
    baseTicker: "AL41",
    nombre: "Bono República Argentina Step-Up 2041 (Ley AR)",
    issuer: "República Argentina",
    law: "LEY_ARGENTINA",
    isSovereign: true,
    currency: "USD",
    maturityDate: "2041-07-09",
    dayCountBasis: 360,
    periodsPerYear: 2,
    cashflows: AL41_CASHFLOWS,
  },
  YM34O: {
    baseTicker: "YM34O",
    nombre: "ON YPF Energía Eléctrica 7.875% 2034",
    issuer: "YPF Luz",
    law: "LEY_NY",
    isSovereign: false,
    currency: "USD",
    maturityDate: "2034-10-16",
    dayCountBasis: 360,
    periodsPerYear: 2,
    cashflows: buildUniformSemiAnnualOnSchedule({
      couponDates: buildDatesEverySixMonths("2025-04-16", 20),
      annualRatePct: 7.875,
    }),
  },
  YM39O: {
    baseTicker: "YM39O",
    nombre: "ON YPF S.A. 8.75% 2031",
    issuer: "YPF S.A.",
    law: "LEY_NY",
    isSovereign: false,
    currency: "USD",
    maturityDate: "2031-09-11",
    dayCountBasis: 360,
    periodsPerYear: 2,
    cashflows: buildUniformSemiAnnualOnSchedule({
      couponDates: buildDatesEverySixMonths("2025-03-11", 14),
      annualRatePct: 8.75,
      amortizations: {
        "2029-09-11": 33.33,
        "2030-09-11": 33.33,
        "2031-09-11": 33.34,
      },
    }),
  },
  MGCNO: {
    baseTicker: "MGCNO",
    nombre: "ON Pampa Energía 7.95% 2031",
    issuer: "Pampa Energía",
    law: "LEY_NY",
    isSovereign: false,
    currency: "USD",
    maturityDate: "2031-09-10",
    dayCountBasis: 360,
    periodsPerYear: 2,
    cashflows: buildUniformSemiAnnualOnSchedule({
      couponDates: buildDatesEverySixMonths("2025-03-10", 14),
      annualRatePct: 7.95,
    }),
  },
  PN35O: {
    baseTicker: "PN35O",
    nombre: "ON Pan American Energy 8.50% 2032",
    issuer: "Pan American Energy",
    law: "LEY_NY",
    isSovereign: false,
    currency: "USD",
    maturityDate: "2032-04-30",
    dayCountBasis: 360,
    periodsPerYear: 2,
    cashflows: buildUniformSemiAnnualOnSchedule({
      couponDates: buildDatesEverySixMonths("2025-04-30", 15),
      annualRatePct: 8.5,
      amortizations: {
        "2030-04-30": 33.33,
        "2031-04-30": 33.33,
        "2032-04-30": 33.34,
      },
    }),
  },
  TLCMO: {
    baseTicker: "TLCMO",
    nombre: "ON Telecom Argentina 9.25% 2033",
    issuer: "Telecom Argentina",
    law: "LEY_NY",
    isSovereign: false,
    currency: "USD",
    maturityDate: "2033-07-18",
    dayCountBasis: 360,
    periodsPerYear: 2,
    cashflows: buildUniformSemiAnnualOnSchedule({
      couponDates: buildDatesEverySixMonths("2025-07-18", 17),
      annualRatePct: 9.25,
      amortizations: {
        "2031-07-18": 33.33,
        "2032-07-18": 33.33,
        "2033-07-18": 33.34,
      },
    }),
  },
  VSCRO: {
    baseTicker: "VSCRO",
    nombre: "ON Vista Energy 7.625% 2035",
    issuer: "Vista Energy",
    law: "LEY_NY",
    isSovereign: false,
    currency: "USD",
    maturityDate: "2035-12-10",
    dayCountBasis: 360,
    periodsPerYear: 2,
    cashflows: buildUniformSemiAnnualOnSchedule({
      couponDates: buildDatesEverySixMonths("2025-06-10", 22),
      annualRatePct: 7.625,
      amortizations: {
        "2033-12-10": 33.33,
        "2034-12-10": 33.33,
        "2035-12-10": 33.34,
      },
    }),
  },
};

export function normalizeFixedIncomeTicker(ticker: string): string {
  const clean = ticker.trim().toUpperCase();
  if (
    /^(AL|GD|AE)[0-9]{2}[DC]$/.test(clean) ||
    /^[A-Z0-9]{4}O[DC]$/.test(clean)
  ) {
    return clean.slice(0, -1);
  }
  return clean;
}

function frequencyToMonths(freq: FixedIncomePaymentFrequency): number {
  switch (freq) {
    case "MENSUAL":
      return 1;
    case "TRIMESTRAL":
      return 3;
    case "SEMESTRAL":
      return 6;
    case "ANUAL":
      return 12;
    case "BULLET":
      return 0;
  }
}

export function frequencyPeriodsPerYear(freq: FixedIncomePaymentFrequency): number {
  switch (freq) {
    case "MENSUAL":
      return 12;
    case "TRIMESTRAL":
      return 4;
    case "SEMESTRAL":
      return 2;
    case "ANUAL":
    case "BULLET":
      return 1;
  }
}

/**
 * Genera el cronograma futuro de un bono u ON custom a partir de FixedIncomeMetadata.
 */
export function generateFixedIncomeScheduleFromMetadata(
  meta: FixedIncomeMetadata,
  asOfDate?: string
): ScheduledCouponFlow[] {
  const maturity = meta.fechaVencimiento;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(maturity)) return [];

  const today =
    asOfDate && /^\d{4}-\d{2}-\d{2}$/.test(asOfDate)
      ? asOfDate
      : new Date().toISOString().slice(0, 10);

  const stepMonths = frequencyToMonths(meta.frecuenciaCupon);
  const periodsPerYear = frequencyPeriodsPerYear(meta.frecuenciaCupon);

  // Construimos fechas hacia atrás desde el vencimiento para respetar el día de pago exacto
  const dates: string[] = [];
  if (stepMonths === 0) {
    dates.push(maturity);
  } else {
    let cursor = maturity;
    const minAnchor = meta.fechaEmision && /^\d{4}-\d{2}-\d{2}$/.test(meta.fechaEmision)
      ? meta.fechaEmision
      : addMonthsIso(today, -stepMonths);

    for (let guard = 0; guard < 180 && cursor >= minAnchor; guard++) {
      dates.push(cursor);
      cursor = addMonthsIso(cursor, -stepMonths);
    }
    dates.reverse();
  }

  if (dates.length === 0) {
    dates.push(maturity);
  }

  const customAmortMap = new Map<string, number>();
  if (
    meta.tipoAmortizacion === "ESCALONADA" &&
    meta.amortizacionesPersonalizadas &&
    meta.amortizacionesPersonalizadas.length > 0
  ) {
    for (const a of meta.amortizacionesPersonalizadas) {
      customAmortMap.set(a.fecha, (customAmortMap.get(a.fecha) ?? 0) + a.porcentajeVn);
    }
  } else if (meta.tipoAmortizacion === "ESCALONADA" && dates.length >= 3) {
    const n = Math.min(3, dates.length);
    const startIdx = dates.length - n;
    const chunk = Math.round((100 / n) * 100) / 100;
    for (let i = startIdx; i < dates.length; i++) {
      customAmortMap.set(dates[i], chunk);
    }
  }

  const out: ScheduledCouponFlow[] = [];
  let residual = 100;

  dates.forEach((date, idx) => {
    const isLast = idx === dates.length - 1;
    const amort = isLast
      ? residual
      : Math.min(residual, customAmortMap.get(date) ?? 0);

    const coupon =
      meta.frecuenciaCupon === "BULLET" && meta.fechaEmision
        ? (residual *
            (meta.cuponAnualPct / 100) *
            Math.max(
              0.01,
              (Date.parse(maturity) - Date.parse(meta.fechaEmision)) /
                (365 * 86_400_000)
            ))
        : (residual * (meta.cuponAnualPct / 100)) / periodsPerYear;

    residual = Math.max(0, residual - amort);

    out.push({
      date,
      couponPer100Vn: Math.round(coupon * 10000) / 10000,
      amortizationPer100Vn: Math.round(amort * 10000) / 10000,
      totalPer100Vn: Math.round((coupon + amort) * 10000) / 10000,
      residualAfterPer100Vn: Math.round(residual * 10000) / 10000,
      currency: meta.monedaPago,
    });
  });

  return out;
}
