import type { AdvisorFeaturedValuation } from "@/types/investments";

export const FEATURED_CEDEARS_GROUP_4: AdvisorFeaturedValuation[] = [
  {
    tickerUsa: "HSY",
    tickerCedear: "HSY",
    ratioCedear: 21,
    nombre: "The Hershey Company",
    sector: "Consumo Defensivo",
    industria: "Confitería, Chocolates y Snacks Salados",
    pais: "United States",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-10-29",
    etiquetaFecha: "Oct 2026 (Act.)",
    tieneActualizacion: true,
    notaActualizacion:
      "Actualización post-3T 2026: EPS ajustado batió por +25% (USD 2,64) y margen operativo subió a 25,0% con alivio confirmado del cacao para 2027, aunque la acción cayó a USD 161,5 por volumen orgánico plano. Morningstar elevó su FV a USD 230; la zona de armado se actualizó a <=USD 165 (+18% MoS).",
    precioReferenciaInformeUsd: 161.5,

    metodoPrincipal: "DCF (Descuento de Flujos de Caja Normalizados)",
    tasaDescuentoPct: 6.29,
    crecimientoTerminalPct: 1.0,
    fairValueConservadorUsd: 175.49,
    fairValueBaseUsd: 197.25,
    fairValueRangoMinUsd: 187.39,
    fairValueRangoMaxUsd: 207.11,
    fairValueOptimistaUsd: 220.45,
    fairValueMorningstarUsd: 230.0,
    consensoAnalistasUsd: null,

    rtp5yPrecioInformePct: 10.1,
    rtp10yPrecioInformePct: 8.2,
    rtp5yPrecioObjetivoPct: 10.1,
    rtp10yPrecioObjetivoPct: 8.2,
    dobleCheckPrecioInforme: 3,
    dobleCheckPrecioObjetivo: 3,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "Geraldine Weiss: dividend yield en zona alta histórica (~3,39% con dividendo USD 5,48 a USD 161,5; 3,20% en informe base)",
    dividendYieldInformePct: 3.39,

    veredictoInforme: "COMPRA_ESCALONADA",
    veredictoResumen:
      "Compra escalonada High Conviction (8–12%) activada a USD 161,5 (<=USD 165): márgenes recuperados al 25%, cacao con superávit en 2027 y +18% de margen de seguridad sobre FV Base USD 197,25.",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 165.0,
    tramosEntradaUsd: [165.0, 160.05, 155.25, 150.59, 146.07],
    intervaloTramosPct: 3,
    precioPromedioProtocoloUsd: 155.39,
    estrategiaSalida:
      "Buffett (Convicción Alta, 8–12%): mantener a largo plazo mientras el liderazgo del pasillo (35% de cuota) y el ROIC (~24–33% normalizado) sigan intactos.",
    precioSalidaReferenciaUsd: null,

    moat: "WIDE",
    fuentesMoat: [
      "Liderazgo dominante del 35% en chocolate y confitería de EE.UU. (Reese's, Hershey's, Kisses)",
      "Poder de fijación de precios histórico en un rubro de compra impulsiva altamente rentable",
      "Economías de escala en distribución y posicionamiento preferencial en góndola",
    ],
    incertidumbre: "LOW",
    conviccion: "HIGH",
    clasificacionRgg: "Núcleo Defensivo Wide Moat (Activa)",
    pesoSugeridoMinPct: 8,
    pesoSugeridoMaxPct: 12,
    beta: 0.42,

    sintesisTesis:
      "Tras sufrir en 2025 el choque histórico del precio del cacao, Hershey confirmó en el 3T 2026 la recuperación de márgenes (25% operativo) y un superávit récord de cacao para 2027. La caída por debilidad cíclica de volumen llevó el precio debajo de USD 165, habilitando un negocio Wide Moat e incertidumbre Low con +18% de descuento frente a nuestro FV Base y ~30% bajo Morningstar (USD 230).",
    puntosFuertesBull: [
      "Márgenes ya recuperados en números reportados (bruto 46,1%, operativo 25,0% en 3T 2026) con quinto beat consecutivo de EPS.",
      "Superávit récord proyectado de 500–600 mil toneladas en la cosecha de cacao garantiza alivio estructural de costos en 2027.",
      "Incluso el escenario Conservador (USD 175,49) supera el precio de USD 161,5 (+8% de colchón); Morningstar subió su FV a USD 230.",
      "Velocidades estacionales fuertes (+13% Reese's en Halloween) y cuota de mercado del 35% totalmente intacta.",
    ],
    riesgosClaveBear: [
      "Caída de volumen de ~8–10 p.p. concentrada en canales de conveniencia mientras las subas de precio compensan.",
      "Parte de la expansión de margen del 3T vino de ítems puntuales (reembolsos de aranceles por USD 57M y derivados mark-to-market).",
      "Incertidumbre de largo plazo sobre adopción masiva de fármacos GLP-1 y renegociación sindical en 2026.",
    ],
    alertasContables:
      "El EPS y payout de FY2025 (105%) estuvieron artificialmente deprimidos por el pico de cacao; asimismo, el beat del 3T 2026 incluye USD 57M no recurrentes por reembolsos arancelarios y resultados mark-to-market en coberturas.",
    cuandoNoComprar: [
      "Deterioro estructural sostenido de cuota de mercado en chocolates frente a marcas privadas o rivales.",
      "Incapacidad para retomar crecimiento positivo de volumen una vez normalizados los costos y el consumidor en 2027.",
      "Presión de costos logísticos/sindicales que impida sostener márgenes normalizados en torno al 16% neto.",
    ],
    triggersMonitoreo: [
      "Recuperación gradual de volúmenes de unidades tras la moderación vista en canales no estacionales (+3,7%).",
      "Realización de deflación de costos de cacao en márgenes brutos hacia 2027.",
      "Renegociación ordenada de los convenios colectivos pendientes.",
    ],
  },
  {
    tickerUsa: "LMT",
    tickerCedear: "LMT",
    ratioCedear: 20,
    nombre: "Lockheed Martin Corporation",
    sector: "Industria & Defensa",
    industria: "Defensa, Aeronáutica Militar (F-35), Misiles y Sistemas Espaciales",
    pais: "United States",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-10-02",
    etiquetaFecha: "Oct 2026",
    tieneActualizacion: false,
    notaActualizacion: null,
    precioReferenciaInformeUsd: 503.0,

    metodoPrincipal: "DCF (Descuento de Flujos de Caja)",
    tasaDescuentoPct: 7.56,
    crecimientoTerminalPct: 1.5,
    fairValueConservadorUsd: 400.0,
    fairValueBaseUsd: 509.0,
    fairValueRangoMinUsd: 484.0,
    fairValueRangoMaxUsd: 535.0,
    fairValueOptimistaUsd: 633.0,
    fairValueMorningstarUsd: 650.0,
    consensoAnalistasUsd: 637.0,

    rtp5yPrecioInformePct: 9.9,
    rtp10yPrecioInformePct: 9.3,
    rtp5yPrecioObjetivoPct: 13.7,
    rtp10yPrecioObjetivoPct: 11.4,
    dobleCheckPrecioInforme: 1,
    dobleCheckPrecioObjetivo: 4,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "Geraldine Weiss: dividend yield de 2,74% actual pasa a 3,21% en USD 430 (techo de su régimen de dividendo)",
    dividendYieldInformePct: 2.74,

    veredictoInforme: "WATCHLIST_ESPERAR",
    veredictoResumen:
      "Watchlist a USD 503 (en valor justo USD 509, Doble Check 1/4): negocio Wide Moat con ROIC de 27,4%, pero sin margen de seguridad. Comenzar entrada en 5 tramos desde USD 430 o menos (4/4).",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 430.0,
    tramosEntradaUsd: [430.0, 417.0, 405.0, 392.0, 381.0],
    intervaloTramosPct: 3,
    precioPromedioProtocoloUsd: 405.0,
    estrategiaSalida:
      "Combinado (Convicción Standard, 3–7% / obj. 5%): vender si supera en >30% el FV Base (~USD 662) y existe alternativa superior, o ante nuevas pérdidas en contratos reach-forward >USD 1.000M en 12 meses.",
    precioSalidaReferenciaUsd: 662.0,

    moat: "WIDE",
    fuentesMoat: [
      "Contratos militares de décadas y autorizaciones de seguridad irremplazables en defensa estadounidense (programa F-35)",
      "Altísimos costos de cambio en armamento, entrenamiento, logística y mantenimiento global",
      "Backlog récord equivalente a ~3 años completos de facturación garantizada",
    ],
    incertidumbre: "MEDIUM",
    conviccion: "STANDARD",
    clasificacionRgg: "Líder en Defensa Wide Moat (Esperar Descuento)",
    pesoSugeridoMinPct: 3,
    pesoSugeridoMaxPct: 7,
    beta: 0.52,

    sintesisTesis:
      "Lockheed Martin es el mayor contratista de defensa del planeta (ROIC 27,4% vs. WACC 7,56% y más de una década de dividendos crecientes). Sin embargo, a USD 503 cotiza prácticamente sobre su Fair Value Base (USD 509) con RTP por debajo del 10%. Solo a partir de USD 430 (-15%) convergen el +16% de MoS, RTP de 11,4%–13,7% y el techo de yield.",
    puntosFuertesBull: [
      "Wide Moat estructural con backlog equivalente a 3 años de ventas y demanda creciente en misiles y defensa espacial.",
      "Deuda con vencimientos hasta 2063 (cobertura 7,5x EBIT/intereses; Deuda Neta/EBITDA 1,73x) cancelable con ~3 años de FCF.",
      "A USD 430 convergen los cuatro métodos de valoración (DCF +16% MoS, 32–34% debajo de Morningstar/consenso y múltiplos en banda baja).",
    ],
    riesgosClaveBear: [
      "~60% de los contratos son a precio fijo: la inflación de costos ya provocó USD 1.600M en pérdidas reach-forward en Q2 2025.",
      "Orden ejecutiva presidencial amenaza limitar recompras y dividendos por desempeño; H1 2026 cerró sin recompras.",
      "Dependencia del F-35 (27% de ingresos, con entregas H1 2026 bajando a 51 vs. 97) y presión competitiva de SpaceX/Anduril.",
    ],
    alertasContables:
      "El ROE contable de 89,2% está distorsionado por recompras previas que redujeron el patrimonio a USD 8.768M (la métrica real es ROIC 27,4%). Además, existe un déficit previsional de USD 3.931M no restado del equity porque se recupera parcialmente vía contratos FAS/CAS.",
    cuandoNoComprar: [
      "No acumular por encima de USD 430 donde solo cumple 1 de 4 condiciones del Doble Check.",
      "Nuevas pérdidas de contratos reach-forward mayores a USD 1.000M en un año móvil.",
      "Sanciones directas de la orden ejecutiva que congelen dividendo o prohíban recompras indefinidamente.",
    ],
    triggersMonitoreo: [
      "Cadencia de entregas trimestrales del programa F-35 y márgenes en Aeronautics/Missiles.",
      "Ausencia de nuevos cargos reach-forward en contratos de precio fijo.",
      "Reanudación de recompras sobre los USD 8.300M aún autorizados.",
    ],
  },
  {
    tickerUsa: "MA",
    tickerCedear: "MA",
    ratioCedear: 33,
    nombre: "Mastercard Incorporated",
    sector: "Financiero, Bancos & Pagos",
    industria: "Red Global de Pagos Electrónicos y Servicios de Valor Agregado",
    pais: "United States",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-06-03",
    etiquetaFecha: "Jun 2026",
    tieneActualizacion: false,
    notaActualizacion: null,
    precioReferenciaInformeUsd: 482.0,

    metodoPrincipal: "DCF (Descuento de Flujos de Caja)",
    tasaDescuentoPct: 8.48,
    crecimientoTerminalPct: 2.0,
    fairValueConservadorUsd: 484.22,
    fairValueBaseUsd: 533.86,
    fairValueRangoMinUsd: 507.0,
    fairValueRangoMaxUsd: 561.0,
    fairValueOptimistaUsd: 588.21,
    fairValueMorningstarUsd: 550.0,
    consensoAnalistasUsd: null,

    rtp5yPrecioInformePct: 14.02,
    rtp10yPrecioInformePct: 12.26,
    rtp5yPrecioObjetivoPct: 14.02,
    rtp10yPrecioObjetivoPct: 12.26,
    dobleCheckPrecioInforme: 4,
    dobleCheckPrecioObjetivo: 4,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "Geraldine Weiss: dividend yield de ~0,71% prácticamente tocando el máximo histórico de 10 años (~0,74%, en USD 462)",
    dividendYieldInformePct: 0.71,

    veredictoInforme: "COMPRA_ESCALONADA",
    veredictoResumen:
      "Compra escalonada High Conviction (8–12%) en USD 482 (4/4 Doble Check): incluso el DCF Conservador (USD 484) da piso al precio actual, con +10% MoS Base y RTP >12–14%.",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 482.0,
    tramosEntradaUsd: [482.0, 467.0, 453.0, 440.0, 427.0],
    intervaloTramosPct: 3,
    precioPromedioProtocoloUsd: 453.8,
    estrategiaSalida:
      "Buffett (Convicción Alta, 8–12%): mantener por décadas mientras el peaje de pagos globales y el ROIC (~40,8%) sigan intactos.",
    precioSalidaReferenciaUsd: null,

    moat: "WIDE",
    fuentesMoat: [
      "Efecto red bilateral global presente en +210 países y +150 monedas imposible de replicar",
      "Economías de escala con margen FCF del 52,4% sin asumir riesgo crediticio en balance",
      "Servicios de valor agregado (ciberseguridad, antifraude y datos) aumentando switching costs",
    ],
    incertidumbre: "MEDIUM",
    conviccion: "HIGH",
    clasificacionRgg: "Compounder Wide Moat (Activa)",
    pesoSugeridoMinPct: 8,
    pesoSugeridoMaxPct: 12,
    beta: 0.79,

    sintesisTesis:
      "Mastercard cobra un peaje global libre de riesgo crediticio sobre el crecimiento secular de los pagos digitales, generando un ROIC de 40,8% (~5x su WACC). La compresión de múltiplos tras 2021 llevó P/OCF, P/FCF y P/S cerca de mínimos de la década: a USD 482 cumple 4/4 del Doble Check con piso en el escenario Conservador (USD 484) y RTP neto de 14,0% (5a) y 12,3% (10a).",
    puntosFuertesBull: [
      "Piso de valoración sólido: el escenario Conservador (USD 484,22) ya iguala el precio de referencia con rango acotado hasta USD 588.",
      "El management recompró acciones en Q1 2026 a USD 519,67 promedio (~2,3% anual de reducción de float) con USD 11.700M remanentes.",
      "Margen FCF del 52,4%, Deuda neta/EBITDA de apenas 0,47x y crecimiento de ingresos TTM del +16,8%.",
      "Dividend yield (0,71%) en zona de máximo histórico de 10 años (0,74%) y múltiplo relativo en mínimos de la década.",
    ],
    riesgosClaveBear: [
      "Litigios antimonopolio y de tasas de interchange (demandas de Block e Intuit por daños >USD 1.000M+ y regulación global).",
      "Riesgo de desintermediación mediante rieles estatales cuenta-a-cuenta (PIX en Brasil, UPI en India, FedNow) o stablecoins/CBDCs.",
      "Alta sensibilidad de los márgenes incrementales al turismo y volumen cross-border en escenarios recesivos o geopolíticos.",
    ],
    alertasContables:
      "El ROE contable del 215% está fuertemente amplificado por recompras acumuladas que reducen el patrimonio contable; el indicador genuino de creación de valor es el ROIC de 40,8%.",
    cuandoNoComprar: [
      "Regulación estructural agresiva que imponga topes severos a comisiones en EE.UU. y Europa.",
      "Evidencia real de pérdida de volumen comercial/cross-border frente a pagos cuenta-a-cuenta o stablecoins.",
      "Disrupción regulatoria o desinversión forzada sobre su red de procesamiento.",
    ],
    triggersMonitoreo: [
      "Volumen cross-border en moneda constante y resiliencia tras la migración de débito de Capital One.",
      "Avances en adopción de stablecoins vs. volumen de valor agregado.",
      "Resoluciones judiciales y regulatorias sobre tasas de intercambio.",
    ],
  },
  {
    tickerUsa: "MCD",
    tickerCedear: "MCD",
    ratioCedear: 24,
    nombre: "McDonald's Corporation",
    sector: "Consumo Discrecional & Lujo",
    industria: "Restaurantes de Servicio Rápido (QSR) y Franquicias Globales",
    pais: "United States",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-08-27",
    etiquetaFecha: "Ago 2026 (Act.)",
    tieneActualizacion: true,
    notaActualizacion:
      "Actualización agosto 2026: tras el Q2 2026 la acción cayó -24% desde máximos a USD 260,06, ubicando 3 de 4 múltiplos en el piso de su régimen post-refranquicia y el dividend yield (2,86%) en máximo de 6 años. El veredicto cambia a iniciar compra escalonada desde USD 260 (promedio USD 245).",
    precioReferenciaInformeUsd: 260.06,

    metodoPrincipal: "DCF Ponderado y Régimen de Múltiplos Post-Refranquicia",
    tasaDescuentoPct: 7.33,
    crecimientoTerminalPct: 2.0,
    fairValueConservadorUsd: 228.13,
    fairValueBaseUsd: 249.91,
    fairValueRangoMinUsd: 237.41,
    fairValueRangoMaxUsd: 262.41,
    fairValueOptimistaUsd: 272.95,
    fairValueMorningstarUsd: 300.0,
    consensoAnalistasUsd: null,

    rtp5yPrecioInformePct: 11.38,
    rtp10yPrecioInformePct: 9.75,
    rtp5yPrecioObjetivoPct: 12.9,
    rtp10yPrecioObjetivoPct: 10.5,
    dobleCheckPrecioInforme: 2,
    dobleCheckPrecioObjetivo: 4,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "Geraldine Weiss: dividend yield de 2,86% en máximo de 6 años (techo década COVID 3,25%), sumado a múltiplos en piso del régimen 2019–2026",
    dividendYieldInformePct: 2.86,

    veredictoInforme: "COMPRA_ESCALONADA",
    veredictoResumen:
      "Compra escalonada High Conviction (8–12%) activada a USD 260: múltiplos en piso del régimen post-refranquicia y yield máximo de 6 años permiten iniciar T1 para construir un promedio de USD 245 (< FV Base USD 250).",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 260.0,
    tramosEntradaUsd: [260.0, 252.0, 245.0, 237.0, 230.0],
    intervaloTramosPct: 3,
    precioPromedioProtocoloUsd: 245.0,
    estrategiaSalida:
      "Buffett (Convicción Alta, 8–12%): mantener 10+ años mientras ROIC (>15%), margen operativo (>40%) y 49 años de dividendos crecientes sigan intactos; recorte parcial solo si supera >50% del FV Base (~USD 355+).",
    precioSalidaReferenciaUsd: 355.0,

    moat: "WIDE",
    fuentesMoat: [
      "Modelo 95% franquiciado que cobra royalties y alquileres inmobiliarios sobre +45.700 locales en +100 países",
      "Activos intangibles de marca icónica global y economías de escala publicitarias y de abastecimiento",
      "ROIC sostenido del ~23% frente a un WACC de 7,33% con altísima previsibilidad de flujos",
    ],
    incertidumbre: "LOW",
    conviccion: "HIGH",
    clasificacionRgg: "Núcleo Defensivo Wide Moat (Activa Escalonada)",
    pesoSugeridoMinPct: 8,
    pesoSugeridoMaxPct: 12,
    beta: 0.9,

    sintesisTesis:
      "McDonald's opera un negocio casi inmobiliario y de royalties (95% franquiciado) con 49 años de dividendos crecientes. La desaceleración de comparables en EE.UU. (+0,8% en Q2 2026) provocó la mayor caída (-24%) desde 2020 y colocó tres de cuatro múltiplos históricos en el piso de su rango desde 2019: entrar escalonado desde USD 260 deja el costo promedio debajo del valor razonable (USD 245 vs. USD 250).",
    puntosFuertesBull: [
      "Tres de cuatro múltiplos están por debajo de todo su rango 2019–2026 (ex-pinchazo marzo 2020) y dividend yield 2,86% en máximo de 6 años.",
      "Completando los 5 tramos desde USD 260, el costo promedio queda en USD 245 (-2% bajo FV Base) con RTP 10a CEDEAR de ~10,5% (5/5 condiciones).",
      "Si rebota temprano, el primer tramo queda armado en el piso histórico de múltiplos de un núcleo High Conviction.",
      "Morningstar mantiene FVE en USD 300 con incertidumbre Low y Wide Moat intacto.",
    ],
    riesgosClaveBear: [
      "Ventas comparables en EE.UU. desaceleraron a +0,8% en Q2 (con julio ya negativo) y demora de la meta de 50.000 locales de 2027 a 2028.",
      "Impacto potencial de fármacos GLP-1 sobre tráfico de clientes en comida rápida (hay que vigilar tráfico real, no solo precio).",
      "Deuda de USD 54.881M y patrimonio contable negativo tras recompras masivas (exige que el FCF cubra holgadamente intereses).",
    ],
    alertasContables:
      "El patrimonio neto es negativo debido a recompras apalancadas de acciones desde la refranquicia 2016–2018; la serie comparable válida de múltiplos comienza exclusivamente desde 2019 en adelante.",
    cuandoNoComprar: [
      "Dos trimestres consecutivos de comparables negativas en EE.UU. combinadas con caída de tráfico real de clientes.",
      "Deterioro estructural del ROIC por debajo del 10% sostenido o cambios regulatorios severos en franquicias.",
      "Modificación discrecional del protocolo escalonado por eventos de corto plazo (como el Investor Day).",
    ],
    triggersMonitoreo: [
      "Evolución de tráfico de comensales y comparable sales en Estados Unidos.",
      "Presentación de estrategia 'McDonald's > NEXT' y ejecución operativa en EE.UU.",
      "Cobertura de intereses y evolución del FCF (4,2% FCF yield actual).",
    ],
  },
  {
    tickerUsa: "MDT",
    tickerCedear: "MDT",
    ratioCedear: 4,
    nombre: "Medtronic plc",
    sector: "Salud & Farmacéuticas",
    industria: "Dispositivos Médicos, Cardiología (PFA), Cirugía Robótica y Diabetes",
    pais: "Ireland",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-04-15",
    etiquetaFecha: "Abr 2026",
    tieneActualizacion: false,
    notaActualizacion: null,
    precioReferenciaInformeUsd: 83.0,

    metodoPrincipal: "DCF (Flujos Descontados — Recompras Netas de SBC)",
    tasaDescuentoPct: 8.27,
    crecimientoTerminalPct: 2.0,
    fairValueConservadorUsd: 75.38,
    fairValueBaseUsd: 84.45,
    fairValueRangoMinUsd: 80.23,
    fairValueRangoMaxUsd: 88.67,
    fairValueOptimistaUsd: 94.09,
    fairValueMorningstarUsd: 112.0,
    consensoAnalistasUsd: null,

    rtp5yPrecioInformePct: null,
    rtp10yPrecioInformePct: null,
    rtp5yPrecioObjetivoPct: 13.24,
    rtp10yPrecioObjetivoPct: 10.34,
    dobleCheckPrecioInforme: 2,
    dobleCheckPrecioObjetivo: 4,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "Geraldine Weiss: a USD 75 el yield alcanza 3,79%, por encima del máximo histórico de 10 años (3,69%; a USD 83 rinde 3,42%)",
    dividendYieldInformePct: 3.42,

    veredictoInforme: "WATCHLIST_ESPERAR",
    veredictoResumen:
      "Watchlist a USD 83 (a ese precio el RTP 10a no supera el 10%): esperar precio objetivo de USD 75 donde convergen DCF (+11% MoS), Morningstar (+33% dto.), yield máximo histórico (3,79%) y Doble Check 4/4 limpio.",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 75.0,
    tramosEntradaUsd: [75.0, 72.75, 70.6, 68.5, 66.45],
    intervaloTramosPct: 3,
    precioPromedioProtocoloUsd: 70.66,
    estrategiaSalida:
      "Combinado (Convicción Standard, 3–5%): vender si supera en >30% el FV Normal (~USD 105) y existe alternativa superior, o ante deterioro del ROIC debajo del 5% / nueva adquisición destructiva.",
    precioSalidaReferenciaUsd: 105.0,

    moat: "NARROW",
    fuentesMoat: [
      "Altos costos de cambio para cirujanos y hospitales por curva de aprendizaje y soporte clínico crítico",
      "Propiedad intelectual en terapias de cardiología (PFA), denervación renal y cirugía robótica Hugo",
      "Escala manufacturera global con 47 años consecutivos de aumentos de dividendo",
    ],
    incertidumbre: "MEDIUM",
    conviccion: "STANDARD",
    clasificacionRgg: "Salud Defensiva en Punto de Inflexión (Esperar USD 75)",
    pesoSugeridoMinPct: 3,
    pesoSugeridoMaxPct: 5,
    beta: 0.87,

    sintesisTesis:
      "Medtronic es el mayor fabricante puro de dispositivos médicos del mundo y muestra catalizadores reales de aceleración (ablación PFA, denervación renal Symplicity y robótica Hugo) junto a una expansión proyectada de márgenes de 19% hacia 22%. Aunque el negocio operativo tiene características Wide Moat, el historial de M&A dejó el ROIC de la década ligeramente debajo del WACC, justificando esperar USD 75.",
    puntosFuertesBull: [
      "A USD 75 convergen DCF (+11% MoS y escenario Conservador USD 75,38 protegiendo capital), Morningstar (USD 112) y yield récord de 3,79%.",
      "Expansión esperada de margen operativo de 19% a 22% (cada +100 pb aporta ~USD 350M de EBIT y +USD 0,20/acc de EPS).",
      "Crecimiento orgánico recuperado al ~5% liderado por PFA en cardiología y bombas MiniMed 780G (+11,5% en Diabetes).",
      "Nota fiscal CEDEAR: domicilio irlandés con 25% de withholding tax (RTP neto CEDEAR a USD 75 de 13,24% a 5a y 10,34% a 10a).",
    ],
    riesgosClaveBear: [
      "ROIC promedio de 10 años (~7,5%) por debajo del WACC (8,27%), reflejando destrucción histórica por compras pasadas como Covidien.",
      "A USD 83 el retorno compuesto a 10 años no alcanza el umbral del 10%, exigiendo disciplina hasta USD 75.",
      "Presión inflacionaria en insumos médicos y ejecución comercial necesaria en cirugía robótica frente a Intuitive Surgical.",
    ],
    alertasContables:
      "El modelo computa explícitamente la tasa de recompra NETA (recompras brutas menos SBC) y una retención de dividendos del 25% por domicilio fiscal irlandés de Medtronic plc.",
    cuandoNoComprar: [
      "No iniciar por encima de USD 75 donde el RTP a 10 años cae por debajo del corte del 10%.",
      "Nueva adquisición grande y cara que vuelva a hundir el ROIC debajo del 5% sostenidamente.",
      "Fracaso comercial en adopción de PFA o retrasos prolongados en expansión de margen hacia 22%.",
    ],
    triggersMonitoreo: [
      "Convergencia sostenida del ROIC (7,98% actual) por encima del WACC (8,27%).",
      "Adopción trimestral de ablación PFA, denervación renal y sistema Hugo.",
      "Expansión gradual de margen operativo desde 19% hacia el objetivo de 22%.",
    ],
  },
  {
    tickerUsa: "MELI",
    tickerCedear: "MELI",
    ratioCedear: 120,
    nombre: "MercadoLibre, Inc.",
    sector: "E-Commerce & Movilidad",
    industria: "E-Commerce, Logística Fulfillment, Pagos (Mercado Pago) y Crédito en LATAM",
    pais: "Uruguay",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-11-15",
    etiquetaFecha: "Nov 2026 (Act.)",
    tieneActualizacion: true,
    notaActualizacion:
      "Actualización noviembre 2026 post-3T 2026: las ventas LTM saltaron +33% desde abril (a USD 38.523M; +45% YoY en 3T) mientras el precio retrocedió a USD 1.514 (-12%). Con un WACC más estricto que incorpora prima de riesgo país LATAM de +1,35% (WACC 11,55%), el FV Base queda en USD 2.137 (+29% MoS), idéntico a Morningstar (USD 2.130).",
    precioReferenciaInformeUsd: 1514.0,

    metodoPrincipal: "DCF (Descuento de Flujos con Prima de Riesgo País LATAM)",
    tasaDescuentoPct: 11.55,
    crecimientoTerminalPct: 2.0,
    fairValueConservadorUsd: 1602.0,
    fairValueBaseUsd: 2137.0,
    fairValueRangoMinUsd: 2030.0,
    fairValueRangoMaxUsd: 2244.0,
    fairValueOptimistaUsd: 2700.0,
    fairValueMorningstarUsd: 2130.0,
    consensoAnalistasUsd: null,

    rtp5yPrecioInformePct: 22.64,
    rtp10yPrecioInformePct: 16.29,
    rtp5yPrecioObjetivoPct: 22.64,
    rtp10yPrecioObjetivoPct: 16.29,
    dobleCheckPrecioInforme: 3,
    dobleCheckPrecioObjetivo: 3,
    dobleCheckTotal: 3,
    metodoCuartaCondicion:
      "No paga dividendos: Geraldine Weiss no aplica; Doble Check perfecto de 3 de 3 condiciones aplicables",
    dividendYieldInformePct: 0.0,

    veredictoInforme: "COMPRA_ESCALONADA",
    veredictoResumen:
      "Compra escalonada activa en USD 1.514 (3/3 Doble Check, +29% MoS y FV Base USD 2.137 alineado a Morningstar USD 2.130): tope del 5% de cartera por alta beta y riesgo macro/regulatorio LATAM.",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 1514.0,
    tramosEntradaUsd: [1514.0, 1438.0, 1366.0, 1298.0, 1233.0],
    intervaloTramosPct: 5,
    precioPromedioProtocoloUsd: 1369.8,
    estrategiaSalida:
      "Combinado (Convicción Standard, techo 5%): mantener mientras la tesis siga intacta; evaluar toma de ganancias si supera >30% el FV Base (~USD 2.778) con alternativa superior o deterioro crediticio severo.",
    precioSalidaReferenciaUsd: 2778.0,

    moat: "WIDE",
    fuentesMoat: [
      "Ecosistema flywheel integrado: marketplace + logística fulfillment + Mercado Pago + datos crediticios",
      "Escala regional dominante (~28% e-commerce LATAM en mercado donde ~85% del retail sigue siendo físico)",
      "Altos costos de cambio para >1 millón de vendedores activos mediante logística y crédito",
    ],
    incertidumbre: "HIGH",
    conviccion: "STANDARD",
    clasificacionRgg: "Growth Wide Moat LATAM (Activa)",
    pesoSugeridoMinPct: 3,
    pesoSugeridoMaxPct: 5,
    beta: 1.45,

    sintesisTesis:
      "MercadoLibre acelera ventas un +45% interanual (USD 38.523M TTM) y gana cuota simultáneamente en Brasil, México y Argentina sobre un mercado con enorme penetración aún por recorrer. La caída a USD 1.514 por márgenes deliberadamente reinvertidos (6,3% actual vs. ~16,6% maduro 2035) dejó incluso al escenario Conservador (USD 1.602) por encima del precio actual, pese al WACC exigente de 11,55%.",
    puntosFuertesBull: [
      "Negocio 33% más grande que en abril cotizando 12% más barato: Doble Check 3/3 con RTP de 22,6% (5a) y 16,3% (10a).",
      "Convergencia milimétrica entre DCF Base RGG (USD 2.137, con prima país +1,35%) y Morningstar (USD 2.130).",
      "Escenario Conservador (USD 1.602) arroja +6% de margen positivo frente a USD 1.514.",
      "Publicidad en la plataforma (~2,4% GMV vs. 7%+ en pares maduros) es un motor de expansión futura de margen.",
    ],
    riesgosClaveBear: [
      "Riesgo regulatorio de tasas al consumo en Brasil (tras reelección de Lula en oct-2026) y deterioro de mora de Mercado Crédito en recesión.",
      "Volatilidad macro y cambiaria estructural en Brasil, México y Argentina (~90% del GMV, beta 1,45).",
      "Competencia sostenida en logística y subsidios de Amazon y Shopee en Brasil y México.",
      "Si la etapa de inversión agresiva se prolonga más allá de lo esperado, el margen operativo tardará más en normalizar.",
    ],
    alertasContables:
      "El FCF reportado incluye variaciones de depósitos de clientes de Mercado Pago que inflan el flujo operativo contable; la métrica económica real es el Adjusted FCF y la normalización futura de márgenes (11–13% neto maduro). La deuda incluye obligaciones colateralizadas por receivables de crédito.",
    cuandoNoComprar: [
      "No exceder nunca el techo del 5% de la cartera por riesgo regional LATAM y alta volatilidad.",
      "Salto descontrolado en la morosidad / charge-offs del portfolio de Mercado Crédito en recesión.",
      "Topes regulatorios agresivos en Brasil o México que eliminen la rentabilidad de Mercado Pago/Crédito.",
    ],
    triggersMonitoreo: [
      "Estabilidad de la morosidad y tasa de pérdida crediticia trimestral en Mercado Crédito.",
      "Trayectoria de recuperación gradual de márgenes operativos hacia la meta de mediano plazo.",
      "Medidas regulatorias sobre tasas de interés al consumo en Brasil y avance de Amazon/Shopee.",
    ],
  },
  {
    tickerUsa: "META",
    tickerCedear: "META",
    ratioCedear: 24,
    nombre: "Meta Platforms, Inc.",
    sector: "Internet, Cloud & IA",
    industria: "Publicidad Digital, Redes Sociales (Facebook, Instagram, WhatsApp) e IA",
    pais: "United States",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-07-29",
    etiquetaFecha: "Jul 2026",
    tieneActualizacion: false,
    notaActualizacion: null,
    precioReferenciaInformeUsd: 536.0,

    metodoPrincipal: "DCF con Rampa Progresiva de Margen de Capex",
    tasaDescuentoPct: 10.48,
    crecimientoTerminalPct: 2.0,
    fairValueConservadorUsd: 407.18,
    fairValueBaseUsd: 602.89,
    fairValueRangoMinUsd: 573.0,
    fairValueRangoMaxUsd: 633.0,
    fairValueOptimistaUsd: 805.16,
    fairValueMorningstarUsd: 850.0,
    consensoAnalistasUsd: null,

    rtp5yPrecioInformePct: 14.81,
    rtp10yPrecioInformePct: 11.98,
    rtp5yPrecioObjetivoPct: 17.31,
    rtp10yPrecioObjetivoPct: 13.43,
    dobleCheckPrecioInforme: 4,
    dobleCheckPrecioObjetivo: 4,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "EV/EBITDA vs. media de 10 años (sustituye Geraldine Weiss por contar solo con 3 años de historial de dividendo desde 2024)",
    dividendYieldInformePct: 0.39,

    veredictoInforme: "COMPRA_ESCALONADA",
    veredictoResumen:
      "Compra escalonada activada en USD 536 (4/4 Doble Check, +11,1% MoS vs. FV Base USD 602,89; costo medio objetivo USD 485,01): peso acotado a 5–6% por incertidumbre alta sobre normalización del capex IA.",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 536.0,
    tramosEntradaUsd: [536.0, 509.2, 483.74, 459.55, 436.58],
    intervaloTramosPct: 5,
    precioPromedioProtocoloUsd: 485.01,
    estrategiaSalida:
      "Combinado (Convicción Estándar-Alta, 5–6%): vender si supera en >30% el FV Base (~USD 784) y existe alternativa superior, o si el ciclo de capex no normaliza y destruye FCF estructuralmente.",
    precioSalidaReferenciaUsd: 784.0,

    moat: "WIDE",
    fuentesMoat: [
      "Efecto red global de miles de millones de usuarios diarios en Family of Apps (Instagram, WhatsApp, Facebook)",
      "Poder de precios publicitario impulsado por segmentación IA (+14% impresiones y +12% precio medio en 2T26)",
      "Escala de datos propietarios y capacidad de distribución directa para nuevos productos de IA",
    ],
    incertidumbre: "HIGH",
    conviccion: "STANDARD",
    clasificacionRgg: "Big Tech Wide Moat (Peso Acotado por Capex)",
    pesoSugeridoMinPct: 5,
    pesoSugeridoMaxPct: 6,
    beta: 1.14,

    sintesisTesis:
      "Meta supera a Google en crecimiento publicitario (creciendo al doble de velocidad, con impresiones +14% y precio +12%), manteniendo un ROIC de ~25–31% muy sobre su WACC (10,48%). El mercado castigó la acción hasta pisos históricos de múltiplos por el mayor ciclo de capex de su historia (FCF comprimido a 17,95%), habilitando la entrada escalonada con Doble Check 4/4 y peso limitado al 5–6%.",
    puntosFuertesBull: [
      "Doble motor publicitario en plena expansión (+14% volumen y +12% precio medio por anuncio en Q2 2026) con monetización naciente en WhatsApp y Threads.",
      "Doble Check 4/4 a USD 536: FV Base USD 602,89 (+11,1% MoS), RTP 14,81% (5a) / 11,98% (10a) y múltiplos en suelos de 2019, 2020 y 2022.",
      "Promediando los 5 tramos (USD 485,01), el margen de seguridad sube a +19,6% con RTP de 17,31% / 13,43% y 43% bajo Morningstar (USD 850).",
      "Posibilidad de ampliar peso objetivo hacia 8% en 4–6 trimestres si se confirma la normalización del capex.",
    ],
    riesgosClaveBear: [
      "Riesgo dominante: si el gasto de capital masivo no normaliza y el margen FCF no converge hacia el 27%, el FV cae al Conservador (USD 407,18, -32%).",
      "Gobernanza concentrada: control de voto absoluto en Mark Zuckerberg sin contrapeso accionarial frente a inversiones discrecionales.",
      "Balance pasó por primera vez a deuda neta y las recompras se desaceleraron para financiar infraestructura IA.",
      "Escrutinio antimonopolio permanente en EE.UU. y la Unión Europea sobre el modelo publicitario.",
    ],
    alertasContables:
      "La caída del FCF margin al 17,95% es caja real saliendo por el ciclo de inversión, razón por la cual el DCF parte de ese nivel deprimido y modela una rampa progresiva hacia el 27% maduro (en lugar de normalizar en el año 1); además el PER normalizado (23,1x a USD 536) corrige beneficios fiscales no recurrentes.",
    cuandoNoComprar: [
      "Evidencia en próximos trimestres de que el capex se vuelve estructural y permanente sin retorno incremental en ingresos/FCF.",
      "Caída de precios promedio por anuncio acompañada de menor crecimiento publicitario o pérdida de engagement juvenil.",
      "No ampliar sobre el peso límite del 5–6% hasta validar la normalización de flujos.",
    ],
    triggersMonitoreo: [
      "Guía de CapEx para 2027 y trayectoria del margen FCF libre desde 18% hacia >22–27%.",
      "Equilibrio trimestral entre impresiones publicitarias y precio promedio por anuncio.",
      "Escalamiento de monetización directa en WhatsApp Business y Meta AI.",
    ],
  },
];
