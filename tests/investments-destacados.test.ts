import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { POPULAR_ASSETS_CATALOG } from "../src/lib/investments/catalog";
import {
  FEATURED_CEDEARS_BY_TICKER,
  FEATURED_CEDEARS_RGG,
  FEATURED_USA_TICKERS,
} from "../src/lib/investments/destacados-data";
import {
  estimateLiveRtp10yPct,
  evaluateFeaturedValuationLive,
  mapToMacroSectorGroup,
} from "../src/lib/investments/destacados-engine";
import { computeYahooDailyChangePct } from "../src/lib/investments/yahoo-chart-utils";
import type {
  InvestmentAsset,
  PortfolioPosition,
  PortfolioSummary,
} from "../src/types/investments";

const EXPECTED_CANONICAL_SECTORS = new Set([
  "Tecnología & Software",
  "Semiconductores",
  "Internet, Cloud & IA",
  "E-Commerce & Movilidad",
  "Financiero, Bancos & Pagos",
  "Consumo Defensivo",
  "Consumo Discrecional & Lujo",
  "Salud & Farmacéuticas",
  "Industria & Defensa",
  "Energía & Utilities",
  "Real Estate (REIT)",
]);

const EXCLUDED_TICKERS = [
  "UNILEVER",
  "EEM",
  "INTC",
  "ABEV",
  "BMY",
  "CVS",
  "LULU",
  "PYPL",
  "SBUX",
  "TGT",
  "TROW",
  "UPS",
];

function makeDummyAsset(overrides: Partial<InvestmentAsset> = {}): InvestmentAsset {
  return {
    id: "asset-1",
    user_id: "user-1",
    ticker: "MSFT",
    ticker_usd: "MSFTD",
    ticker_usa: "MSFT",
    fci_slug: null,
    nombre: "Microsoft Corporation",
    asset_class: "CEDEAR",
    valuation_profile: "OPERATIVA",
    moneda_cotizacion: "ARS",
    ratio_cedear: 30,
    quote_unit_divisor: 1,
    sector: "Tecnología & Software",
    en_watchlist: false,
    precio_manual_ars: null,
    precio_manual_usd: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeDummyPosition(
  asset: InvestmentAsset,
  overrides: Partial<PortfolioPosition> = {}
): PortfolioPosition {
  return {
    asset,
    cantidad: 100,
    quoteUnitDivisor: 1,
    ppcArs: 12000,
    ppcUsd: 10,
    ppcCotizacionArs: 12000,
    ppcCotizacionUsd: 10,
    costoTotalArs: 1200000,
    costoTotalUsd: 1000,
    precioActualArs: 12000,
    precioActualUsd: 10,
    precioCotizacionActualArs: 12000,
    precioCotizacionActualUsd: 10,
    quoteSource: "DATA912",
    quoteChangePct: 0.5,
    quoteUpdatedAt: "2026-12-20T12:00:00Z",
    hasLiveOrManualPrice: true,
    valuacionArs: 1200000,
    valuacionUsd: 1000,
    gananciaNoRealizadaArs: 0,
    gananciaNoRealizadaUsd: 0,
    gananciaNoRealizadaPct: 0,
    gananciaRealizadaArs: 0,
    gananciaRealizadaUsd: 0,
    dividendosNetosArs: 0,
    dividendosNetosUsd: 0,
    retornoTotalArs: 0,
    retornoTotalUsd: 0,
    retornoTotalPct: 0,
    pesoPct: 5,
    operationsCount: 1,
    lastOperationDate: "2026-01-15",
    ...overrides,
  };
}

function makeDummySummary(
  positions: PortfolioPosition[],
  totalValuacionUsd = 20000
): PortfolioSummary {
  return {
    positions,
    closedPositions: [],
    totalValuacionArs: totalValuacionUsd * 1200,
    totalValuacionUsd,
    totalInvertidoArs: totalValuacionUsd * 1200,
    totalInvertidoUsd: totalValuacionUsd,
    totalNoRealizadoArs: 0,
    totalNoRealizadoUsd: 0,
    totalNoRealizadoPct: 0,
    totalRealizadoArs: 0,
    totalRealizadoUsd: 0,
    totalDividendosArs: 0,
    totalDividendosUsd: 0,
    totalRetornoArs: 0,
    totalRetornoUsd: 0,
    totalRetornoPct: 0,
    allocations: [],
    bestPosition: null,
    worstPosition: null,
  };
}

describe("CEDEARs Destacados RGG — Integridad del Dataset (49 informes 2026)", () => {
  it("contiene exactamente 49 empresas únicas modernas y excluye duplicados/legados/vacíos", () => {
    assert.equal(FEATURED_CEDEARS_RGG.length, 49);
    assert.equal(FEATURED_USA_TICKERS.length, 49);
    assert.equal(new Set(FEATURED_USA_TICKERS).size, 49);
    assert.ok(FEATURED_CEDEARS_BY_TICKER["UL"], "UL debe estar presente");

    for (const excluded of EXCLUDED_TICKERS) {
      assert.equal(
        FEATURED_CEDEARS_BY_TICKER[excluded],
        undefined,
        `El ticker excluido ${excluded} no debe figurar en Destacados`
      );
    }
  });

  it("cumple invariantes numéricas, orden de escenarios/tramos, sectores y paridad exacta con catalog.ts", () => {
    const catalogByUsa = new Map<
      string,
      (typeof POPULAR_ASSETS_CATALOG)[number]
    >();
    for (const entry of POPULAR_ASSETS_CATALOG) {
      const key = (entry.ticker_usa ?? entry.ticker).toUpperCase();
      catalogByUsa.set(key, entry);
    }

    for (const item of FEATURED_CEDEARS_RGG) {
      assert.ok(
        EXPECTED_CANONICAL_SECTORS.has(item.sector),
        `${item.tickerUsa}: sector no normalizado "${item.sector}"`
      );
      assert.ok(item.fairValueBaseUsd > 0, `${item.tickerUsa}: FV Base <= 0`);
      assert.ok(
        item.precioReferenciaInformeUsd > 0,
        `${item.tickerUsa}: precio referencia <= 0`
      );
      assert.ok(
        item.precioObjetivoEntradaUsd > 0,
        `${item.tickerUsa}: precio objetivo <= 0`
      );

      if (item.fairValueConservadorUsd !== null) {
        assert.ok(
          item.fairValueConservadorUsd <= item.fairValueBaseUsd,
          `${item.tickerUsa}: Conservador > Base`
        );
      }
      if (item.fairValueOptimistaUsd !== null) {
        assert.ok(
          item.fairValueOptimistaUsd >= item.fairValueBaseUsd,
          `${item.tickerUsa}: Optimista < Base`
        );
      }

      assert.ok(
        item.tramosEntradaUsd.length >= 1,
        `${item.tickerUsa}: debe tener al menos 1 tramo o precio objetivo`
      );
      if (item.conviccion !== "LOW") {
        assert.ok(
          item.tramosEntradaUsd.length >= 3,
          `${item.tickerUsa}: debe tener al menos 3 tramos escalonados`
        );
      }
      for (let i = 1; i < item.tramosEntradaUsd.length; i++) {
        assert.ok(
          item.tramosEntradaUsd[i] < item.tramosEntradaUsd[i - 1],
          `${item.tickerUsa}: tramos deben ser estrictamente decrecientes`
        );
      }

      assert.ok(
        item.dobleCheckTotal >= 2 && item.dobleCheckTotal <= 8,
        `${item.tickerUsa}: dobleCheckTotal fuera de rango`
      );
      assert.ok(
        item.dobleCheckPrecioInforme >= 0 &&
          item.dobleCheckPrecioInforme <= item.dobleCheckTotal,
        `${item.tickerUsa}: dobleCheckPrecioInforme inválido`
      );
      assert.ok(
        item.dobleCheckPrecioObjetivo >= 0 &&
          item.dobleCheckPrecioObjetivo <= item.dobleCheckTotal,
        `${item.tickerUsa}: dobleCheckPrecioObjetivo inválido`
      );

      assert.ok(
        item.pesoSugeridoMinPct > 0 &&
          item.pesoSugeridoMinPct <= item.pesoSugeridoMaxPct &&
          item.pesoSugeridoMaxPct <= 25,
        `${item.tickerUsa}: rango de peso sugerido inválido`
      );

      assert.ok(item.sintesisTesis.trim().length > 20);
      if (item.moat !== "NONE") {
        assert.ok(
          item.fuentesMoat.length >= 2,
          `${item.tickerUsa}: empresas con Moat deben listar >=2 fuentes`
        );
      }
      assert.ok(item.puntosFuertesBull.length >= 3);
      assert.ok(item.riesgosClaveBear.length >= 3);
      assert.ok(item.cuandoNoComprar.length >= 2);
      assert.ok(item.triggersMonitoreo.length >= 2);

      // Paridad exacta contra POPULAR_ASSETS_CATALOG
      const catalogItem = catalogByUsa.get(item.tickerUsa.toUpperCase());
      assert.ok(
        catalogItem,
        `${item.tickerUsa} debe existir en POPULAR_ASSETS_CATALOG`
      );
      const expectedCedear =
        catalogItem.asset_class === "CEDEAR" ? catalogItem.ticker : null;
      const expectedRatio =
        catalogItem.asset_class === "CEDEAR"
          ? (catalogItem.ratio_cedear ?? null)
          : null;
      assert.equal(
        item.tickerCedear,
        expectedCedear,
        `${item.tickerUsa}: tickerCedear no coincide con catalog.ts`
      );
      assert.equal(
        item.ratioCedear,
        expectedRatio,
        `${item.tickerUsa}: ratioCedear no coincide con catalog.ts`
      );
    }
  });
});

describe("CEDEARs Destacados Engine — Evaluación en Vivo y Encaje de Cartera", () => {
  it("mapea sectores a grupos macro coherentes", () => {
    assert.equal(mapToMacroSectorGroup("Semiconductores"), "SEMICONDUCTORES");
    assert.equal(
      mapToMacroSectorGroup("Financiero, Bancos & Pagos"),
      "FINANCIERO"
    );
    assert.equal(mapToMacroSectorGroup("Salud & Farmacéuticas"), "SALUD");
    assert.equal(mapToMacroSectorGroup("Consumo Defensivo"), "CONSUMO_DEFENSIVO");
    assert.equal(mapToMacroSectorGroup("Real Estate (REIT)"), "REAL_ESTATE");
  });

  it("detecta correctamente tramos activos T1..T5, MoS live y conversión a ARS", () => {
    const msft = FEATURED_CEDEARS_BY_TICKER["MSFT"];
    assert.ok(msft);

    // Tramo 3 es US$320 (ratio 30:1, CCL 1200 -> ARS 12.800)
    const evT3 = evaluateFeaturedValuationLive({
      item: msft,
      liveQuote: {
        price: 320,
        changePct: -1.5,
        updatedAt: "2026-12-20T12:00:00Z",
      },
      cclRate: 1200,
    });

    assert.equal(evT3.entryStatus, "EN_ZONA_COMPRA");
    assert.equal(evT3.activeTrancheNumber, 3);
    assert.equal(evT3.nextTrancheNumber, 4);
    assert.equal(evT3.nextTranchePriceUsd, 310);
    assert.equal(evT3.isLivePrice, true);
    assert.equal(evT3.cedearPriceArs, Math.round((320 / 30) * 1200));
    assert.equal(evT3.targetEntryCedearArs, Math.round((340 / 30) * 1200));
    assert.ok(Math.abs(evT3.liveMoSRggPct - 8.05) < 0.1);

    const liveRtp = estimateLiveRtp10yPct(msft, 320);
    assert.ok(liveRtp !== null && liveRtp > msft.rtp10yPrecioInformePct!);
  });

  it("detecta INMINENTE (<=8% arriba de T1) y ZONA_REVISION tanto intermedia como de solo-revisión", () => {
    const msft = FEATURED_CEDEARS_BY_TICKER["MSFT"];
    // MSFT objetivo 340; 360 está ~5.56% arriba -> INMINENTE
    const evImminent = evaluateFeaturedValuationLive({
      item: msft,
      liveQuote: {
        price: 360,
        changePct: 0,
        updatedAt: "2026-12-20T12:00:00Z",
      },
    });
    assert.equal(evImminent.entryStatus, "INMINENTE");
    assert.equal(evImminent.activeTrancheNumber, null);
    assert.equal(evImminent.nextTrancheNumber, 1);

    // GS tiene precioZonaRevisionUsd=620 y precioObjetivoEntradaUsd=540 -> a 615 debe marcar ZONA_REVISION
    const gs = FEATURED_CEDEARS_BY_TICKER["GS"];
    const evGsRev = evaluateFeaturedValuationLive({
      item: gs,
      liveQuote: {
        price: 615,
        changePct: 0,
        updatedAt: "2026-12-20T12:00:00Z",
      },
    });
    assert.equal(evGsRev.entryStatus, "ZONA_REVISION");

    // AVGO es reporte solo ZONA_REVISION (veredicto ZONA_REVISION, target=revision=330) -> a 325 NO debe pasar a EN_ZONA_COMPRA automático
    const avgo = FEATURED_CEDEARS_BY_TICKER["AVGO"];
    const evAvgoRev = evaluateFeaturedValuationLive({
      item: avgo,
      liveQuote: {
        price: 325,
        changePct: 0,
        updatedAt: "2026-12-20T12:00:00Z",
      },
    });
    assert.equal(evAvgoRev.entryStatus, "ZONA_REVISION");
    assert.equal(evAvgoRev.activeTrancheNumber, null);
  });

  it("calcula el encaje real con la cartera del usuario (BAJO_PESO, EN_RANGO, SOBRE_PESO, PPC y 1 tramo)", () => {
    const msft = FEATURED_CEDEARS_BY_TICKER["MSFT"]; // peso sugerido 3-7% (medio 5% -> 1 tramo = 1%)
    const msftAsset = makeDummyAsset({
      id: "a-msft",
      ticker: "MSFT",
      ticker_usa: "MSFT",
      ratio_cedear: 30,
      sector: "Tecnología & Software",
    });
    const aaplAsset = makeDummyAsset({
      id: "a-aapl",
      ticker: "AAPL",
      ticker_usa: "AAPL",
      ratio_cedear: 20,
      sector: "Software & Cloud",
    });

    // Posición MSFT al 2% (< 3% min -> BAJO_PESO), PPC CEDEAR $12 -> equiv USA $360 (precio live 320 baja PPC)
    const summaryLow = makeDummySummary(
      [
        makeDummyPosition(msftAsset, {
          pesoPct: 2,
          valuacionUsd: 400,
          ppcUsd: 12,
        }),
        makeDummyPosition(aaplAsset, {
          pesoPct: 8,
          valuacionUsd: 1600,
          ppcUsd: 15,
        }),
      ],
      20000
    );

    const evLow = evaluateFeaturedValuationLive({
      item: msft,
      liveQuote: {
        price: 320,
        changePct: 0,
        updatedAt: "2026-12-20T12:00:00Z",
      },
      portfolioSummary: summaryLow,
      cclRate: 1200,
    });

    assert.equal(evLow.portfolioFit.inPortfolio, true);
    assert.equal(evLow.portfolioFit.weightStatus, "BAJO_PESO");
    assert.equal(evLow.portfolioFit.currentPpcUsd, 360);
    assert.equal(evLow.portfolioFit.averagesDownPpc, true);
    assert.equal(evLow.portfolioFit.sectorWeightCurrentPct, 10); // 2% + 8% en TECNOLOGIA
    assert.equal(evLow.portfolioFit.suggestedOneTrancheUsd, 200); // 1% de 20.000
    assert.equal(evLow.portfolioFit.suggestedOneTrancheArs, 240000);

    // EN_RANGO (5%) y SOBRE_PESO (10%)
    const evInRange = evaluateFeaturedValuationLive({
      item: msft,
      portfolioSummary: makeDummySummary([
        makeDummyPosition(msftAsset, { pesoPct: 5, valuacionUsd: 1000 }),
      ]),
      cclRate: 1200,
    });
    assert.equal(evInRange.portfolioFit.weightStatus, "EN_RANGO");

    const evOver = evaluateFeaturedValuationLive({
      item: msft,
      portfolioSummary: makeDummySummary([
        makeDummyPosition(msftAsset, { pesoPct: 10, valuacionUsd: 2000 }),
      ]),
      cclRate: 1200,
    });
    assert.equal(evOver.portfolioFit.weightStatus, "SOBRE_PESO");
  });
});

describe("Yahoo Chart v8 — Cálculo de variación diaria sin desvío multi-día", () => {
  it("calcula el cambio diario real de BABA en range=1d sin usar el cierre de hace 5 días", () => {
    const res = computeYahooDailyChangePct({
      price: 83.81,
      previousClose: null,
      chartPreviousClose: 84.72,
      isOneDayRange: true,
    });
    assert.equal(res, -1.07);
  });

  it("ignora chartPreviousClose fuera de range=1d y usa cierres diarios previos o retorna null si no hay", () => {
    const withDailyCloses = computeYahooDailyChangePct({
      price: 83.81,
      previousClose: null,
      chartPreviousClose: 82.9,
      isOneDayRange: false,
      dailyCloses: [82.92, 83.58, 83.64, 84.72, 83.81],
    });
    assert.equal(withDailyCloses, -1.07);

    const weeklyWithoutPrev = computeYahooDailyChangePct({
      price: 83.81,
      previousClose: null,
      chartPreviousClose: 82.9,
      isOneDayRange: false,
    });
    assert.equal(weeklyWithoutPrev, null);
  });

  it("prioriza previousClose cuando viene explícito y retorna null para precios inválidos", () => {
    const explicitPrev = computeYahooDailyChangePct({
      price: 83.81,
      previousClose: 84.72,
      chartPreviousClose: 82.9,
      isOneDayRange: true,
      dailyCloses: [80, 81, 83.81],
    });
    assert.equal(explicitPrev, -1.07);

    assert.equal(
      computeYahooDailyChangePct({
        price: 0,
        previousClose: 84.72,
        isOneDayRange: true,
      }),
      null
    );
    assert.equal(
      computeYahooDailyChangePct({
        price: null,
        chartPreviousClose: 84.72,
        isOneDayRange: true,
      }),
      null
    );
    assert.equal(
      computeYahooDailyChangePct({
        price: Number.NaN,
        chartPreviousClose: 84.72,
        isOneDayRange: true,
      }),
      null
    );
  });
});
