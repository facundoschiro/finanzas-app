import type { AdvisorFeaturedValuation } from "@/types/investments";

export const FEATURED_CEDEARS_GROUP_5: AdvisorFeaturedValuation[] = [
  {
    tickerUsa: "MDLZ",
    tickerCedear: "MDLZ",
    ratioCedear: 15,
    nombre: "Mondelēz International, Inc.",
    sector: "Consumo Defensivo",
    industria: "Snacks Salados, Galletitas y Chocolates Globales (Oreo, Milka, Cadbury)",
    pais: "United States",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-10-29",
    etiquetaFecha: "Oct 2026 (Act.)",
    tieneActualizacion: true,
    notaActualizacion:
      "Actualización post-3T 2026: tras el sólido informe de septiembre (<USD 60), Mondelēz reportó expansión de margen bruto ajustado de +3,8 p.p. (34,2%) y crecimiento orgánico por volumen (+1,8%), saltando +13% a USD 67,20. El FV Base subió levemente a USD 59,39 (+1,1%); mantenemos el objetivo de armado <=USD 60 sin perseguir el precio.",
    precioReferenciaInformeUsd: 67.2,

    metodoPrincipal: "DCF (Descuento de Flujos Normalizados post-Cacao)",
    tasaDescuentoPct: 6.29,
    crecimientoTerminalPct: 1.0,
    fairValueConservadorUsd: 46.63,
    fairValueBaseUsd: 59.39,
    fairValueRangoMinUsd: 56.42,
    fairValueRangoMaxUsd: 62.36,
    fairValueOptimistaUsd: 73.84,
    fairValueMorningstarUsd: 77.0,
    consensoAnalistasUsd: null,

    rtp5yPrecioInformePct: 10.31,
    rtp10yPrecioInformePct: 8.78,
    rtp5yPrecioObjetivoPct: 12.83,
    rtp10yPrecioObjetivoPct: 10.02,
    dobleCheckPrecioInforme: 1,
    dobleCheckPrecioObjetivo: 3,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "Geraldine Weiss: yield de 3,10% a USD 67,20 frente a 3,47% en USD 60 y máximo histórico de 3,63%",
    dividendYieldInformePct: 3.1,

    veredictoInforme: "WATCHLIST_ESPERAR",
    veredictoResumen:
      "Tesis confirmada en 3T 2026 pero cara tras subir a USD 67,20 (Doble Check 1/4, MoS -13%). Quien ya compró debajo de USD 60: mantener estilo Buffett (revisión >USD 73,84). Entradas nuevas: esperar retroceso a <=USD 60.",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 60.0,
    tramosEntradaUsd: [60.0, 58.2, 56.5, 54.8, 53.1],
    intervaloTramosPct: 3,
    precioPromedioProtocoloUsd: 56.5,
    estrategiaSalida:
      "Buffett (Convicción Alta, núcleo defensivo 6%–8%): mantener mientras los márgenes recuperen y el ROIC > WACC; revisar valoración si supera FV Optimista (USD 73,84).",
    precioSalidaReferenciaUsd: null,

    moat: "WIDE",
    fuentesMoat: [
      "Liderazgo global en galletitas y #2 mundial en chocolate (80% de ventas en snacks core rumbo al 90%: Oreo, Milka, Cadbury)",
      "Escala mundial de distribución en +150 países y eficiencia publicitaria por unidad",
      "Incertidumbre Baja (Morningstar) con ROIC (7,89%) superior al WACC (6,29%) incluso cargando USD 43.700M de goodwill",
    ],
    incertidumbre: "LOW",
    conviccion: "HIGH",
    clasificacionRgg: "Núcleo Defensivo Wide Moat (Mantener / Esperar USD 60)",
    pesoSugeridoMinPct: 6,
    pesoSugeridoMaxPct: 8,
    beta: 0.65,

    sintesisTesis:
      "El tercer trimestre de 2026 validó la tesis central del alivio del cacao: el margen bruto ajustado saltó +3,8 puntos al 34,2%, el FCF a 9 meses creció +34% y Europa volvió a crecer en volumen (+1,6%) tras dos años. Sin embargo, el salto a USD 67,20 eliminó el margen de seguridad; la disciplina exige mantener el precio objetivo en USD 60 (promedio escalonado USD 56,50).",
    puntosFuertesBull: [
      "Recuperación comprobada en Q3 2026 (+3,8 p.p. de margen bruto ajustado) impulsada por volumen sano (+1,8%) más que por subas de precio (+0,3%).",
      "Fuerte tracción en mercados emergentes (AMEA +7,7%, LATAM +6,9%) y superávit de cacao apuntalando márgenes hacia 2027.",
      "Guía 2026 reafirmada (~USD 3.000M de FCF; USD 2.800M devueltos entre dividendos y recompras en 9 meses) y FVE Morningstar de USD 77.",
    ],
    riesgosClaveBear: [
      "A USD 67,20 cotiza +13% por encima del FV Base (USD 59,39) con Doble Check 1/4 y RTP 10a de apenas 8,78%.",
      "Deuda neta/EBITDA de ~3,35x (Altman 2,41) con incremento de deuda de corto plazo limita la velocidad futura de recompras.",
      "Adopción internacional de GLP-1 sobre consumo de snacks y exposición a monedas hiperinflacionarias.",
    ],
    alertasContables:
      "El ROA (4,12%) y el ROIC contable lucen bajos debido a USD 43.700M de goodwill e intangibles acumulados de fusiones históricas; asimismo, la cobertura de corto plazo sumó papel comercial (USD 3.653M) en el último trimestre.",
    cuandoNoComprar: [
      "No perseguir nuevas compras por encima de USD 60 (Doble Check solo cierra en <=USD 60).",
      "Si el ROIC cae por debajo del WACC (6,29%) durante dos años consecutivos excluyendo picos puntuales de cacao.",
      "Deterioro persistente de volumen en Europa sin compensación en emergentes.",
    ],
    triggersMonitoreo: [
      "Consolidación de la expansión del margen bruto >34%–35% y FCF libre ~USD 3.000M.",
      "Evolución del apalancamiento financiero (reducción de deuda neta/EBITDA y papel comercial).",
      "Cierre completo de la transformación ERP prevista hacia 2028.",
    ],
  },
  {
    tickerUsa: "MSFT",
    tickerCedear: "MSFT",
    ratioCedear: 30,
    nombre: "Microsoft Corporation",
    sector: "Tecnología & Software",
    industria: "Cloud Empresarial (Azure), Software Productividad (M365) e Inteligencia Artificial",
    pais: "United States",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-04-15",
    etiquetaFecha: "Abr 2026",
    tieneActualizacion: false,
    notaActualizacion: null,
    precioReferenciaInformeUsd: 373.0,

    metodoPrincipal: "DCF (Descuento de Flujos con Normalización de Margen)",
    tasaDescuentoPct: 10.15,
    crecimientoTerminalPct: 2.0,
    fairValueConservadorUsd: 304.0,
    fairValueBaseUsd: 348.0,
    fairValueRangoMinUsd: 330.0,
    fairValueRangoMaxUsd: 365.0,
    fairValueOptimistaUsd: 397.0,
    fairValueMorningstarUsd: 600.0,
    consensoAnalistasUsd: null,

    rtp5yPrecioInformePct: 11.82,
    rtp10yPrecioInformePct: 11.61,
    rtp5yPrecioObjetivoPct: 13.8,
    rtp10yPrecioObjetivoPct: 12.6,
    dobleCheckPrecioInforme: 3,
    dobleCheckPrecioObjetivo: 4,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "Morningstar FVE (USD 600, rating 5★ desde USD 420) y múltiplos vs. historia; Doble Check completo desde USD 340",
    dividendYieldInformePct: 0.97,

    veredictoInforme: "WATCHLIST_ESPERAR",
    veredictoResumen:
      "Watchlist / esperar <=USD 340 para Doble Check completo: a USD 373 cotiza 7% por encima del FV Base (USD 348) pese al enorme descuento frente a Morningstar (USD 600). Convicción Standard (3%–7%) por incertidumbre del retorno sobre USD 83B de CapEx IA.",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 340.0,
    tramosEntradaUsd: [340.0, 330.0, 320.0, 310.0, 301.0],
    intervaloTramosPct: 3,
    precioPromedioProtocoloUsd: 320.2,
    estrategiaSalida:
      "Combinado (Convicción Standard, 3%–7%): vender solo si supera >30% el FV Base (~USD 452) y existe alternativa superior, o si se deteriora el monopolio M365/Azure.",
    precioSalidaReferenciaUsd: 452.0,

    moat: "WIDE",
    fuentesMoat: [
      "Cuasi-monopolio enterprise en productividad (92% usa 3+ cargas de M365; reemplazo ERP Dynamics toma 12–18 meses)",
      "Único proveedor de software que monetiza cualquier desenlace de la IA vía Azure (26% cuota global, +39% YoY)",
      "Backlog comercial de USD 625.000M, ROIC de 28,79% (+18,6 p.p. sobre WACC) y asignación Exemplary",
    ],
    incertidumbre: "MEDIUM",
    conviccion: "STANDARD",
    clasificacionRgg: "Compounder Tecnológico Wide Moat (Esperar <= USD 340)",
    pesoSugeridoMinPct: 3,
    pesoSugeridoMaxPct: 7,
    beta: 1.07,

    sintesisTesis:
      "Microsoft posee uno de los mejores fosos del mundo (Morningstar lo mantuvo Wide mientras rebajó seis pares de software en marzo 2026) y captura el ciclo de IA como inversor, proveedor de nube e integrador en Copilot. Sin embargo, los USD 83.000M anuales de CapEx IA comprimen temporalmente el FCF (25,3%) y el DCF estricto al 10,15% da FV Base USD 348, fijando entrada óptima en USD 340.",
    puntosFuertesBull: [
      "Monetización triple de IA (inversión ~49% cap-profit OpenAI, hosting en Azure y distribución Copilot) con Azure creciendo +39% YoY.",
      "Morningstar la designó Top Pick de software 2026 con FVE USD 600 (+61% arriba de USD 373 y 5★ por debajo de USD 420).",
      "Balance impenetrable (Altman 9,4, Deuda/EBITDA 0,68x, USD 51B caja neta ex-leases, FCF USD 77,4B) y 20 años subiendo dividendos al +10%.",
    ],
    riesgosClaveBear: [
      "Incertidumbre sobre la velocidad de monetización de USD 83B TTM invertidos en infraestructura IA (si Copilot demora, el múltiplo comprime).",
      "A USD 373 el DCF Base (USD 348) queda con -7,2% MoS utilizando nuestro WACC conservador de 10,15%.",
      "Riesgo de concentración/dilución estratégica si OpenAI pierde liderazgo ante Google DeepMind, Anthropic o modelos open-source, y escrutinio antimonopolio en EE.UU./UE.",
    ],
    alertasContables:
      "El beneficio neto TTM (margen 39%) incluye USD 7.600M no recurrentes por mark-to-market de OpenAI (normalizado ~35%–36%), y StockAnalysis suma USD 123B de deuda total incluyendo leases de data centers (caja neta real +USD 51B sin leases).",
    cuandoNoComprar: [
      "Según protocolo estricto, esperar hasta <=USD 340 donde el DCF valida MoS positivo (solo perfiles menos exigentes o que usen WACC 8,5% podrían iniciar antes).",
      "Desaceleración abrupta del crecimiento de Azure AI sin recuperación paralela del margen FCF libre.",
      "Sanciones antimonopolio obligando desinversiones o desacoplamiento comercial con Office 365.",
    ],
    triggersMonitoreo: [
      "Conversión del backlog de USD 625B y tasa de adopción paga de Copilot enterprise (hoy ~15M asientos).",
      "Equilibrio entre crecimiento de Azure (>30–35%) e intensidad de CapEx sobre ingresos.",
      "Evolución del margen neto normalizado y flujo de caja libre TTM.",
    ],
  },
  {
    tickerUsa: "NFLX",
    tickerCedear: "NFLX",
    ratioCedear: 48,
    nombre: "Netflix, Inc.",
    sector: "Internet, Cloud & IA",
    industria: "Streaming Global por Suscripción y Plataforma Publicitaria CTV",
    pais: "United States",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-10-21",
    etiquetaFecha: "Oct 2026 (Act.)",
    tieneActualizacion: true,
    notaActualizacion:
      "Actualización post-3T 2026 (precios post-split): tras caer -21% desde junio (USD 82 a USD 64,82) hacia nuestra zona de revisión (~USD 65), el margen operativo saltó a 34,6% y recompió agresivamente (-3,7% anualizado). El FV Base subió a USD 69,81 activando 3/3 del Doble Check por primera vez. Inicio escalonado parcial hoy; línea dura de carga completa en USD 60.",
    precioReferenciaInformeUsd: 64.82,

    metodoPrincipal: "DCF (Descuento de Flujos con Tasa de Recompra 2,5%)",
    tasaDescuentoPct: 10.4,
    crecimientoTerminalPct: 2.0,
    fairValueConservadorUsd: 51.74,
    fairValueBaseUsd: 69.81,
    fairValueRangoMinUsd: 66.32,
    fairValueRangoMaxUsd: 73.3,
    fairValueOptimistaUsd: null,
    fairValueMorningstarUsd: 80.0,
    consensoAnalistasUsd: 114.56,

    rtp5yPrecioInformePct: 12.4,
    rtp10yPrecioInformePct: 11.6,
    rtp5yPrecioObjetivoPct: 14.1,
    rtp10yPrecioObjetivoPct: 12.4,
    dobleCheckPrecioInforme: 3,
    dobleCheckPrecioObjetivo: 3,
    dobleCheckTotal: 3,
    metodoCuartaCondicion:
      "No paga dividendos: Geraldine Weiss N/A; múltiplos en mínimos históricos (P/E norm. 22,1x y EV/EBITDA 17,5x vs. 24,3x en junio)",
    dividendYieldInformePct: 0.0,

    veredictoInforme: "COMPRA_ESCALONADA",
    veredictoResumen:
      "CAMBIO DE VEREDICTO a Compra Escalonada: a USD 64,82 cumple 3/3 Doble Check (+7% MoS Base; RTP 12,4%/11,6%). Permite inicio parcial hoy, reservando peso fuerte para la línea dura de USD 60 (+14% MoS) y refuerzo máximo en ~USD 55.",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 60.0,
    tramosEntradaUsd: [64.82, 61.58, 58.5, 55.58, 52.8],
    intervaloTramosPct: 5,
    precioPromedioProtocoloUsd: 58.66,
    estrategiaSalida:
      "Combinado (Convicción Standard, moat Narrow, 4%–5%): vender si supera en >30% el FV Base (~USD 91) y existe alternativa superior, o ante frenazo brusco de suscriptores/publicidad.",
    precioSalidaReferenciaUsd: 91.0,

    moat: "NARROW",
    fuentesMoat: [
      "Escala mundial imbatible (>325M hogares pagos, ~1.000M audiencia en >190 países) que amortiza contenido global a menor costo por usuario",
      "Ventaja en activos intangibles de datos de consumo y algoritmos de recomendación/producción internacional",
      "Palanca operativa masiva (margen operativo 34,6% en Q3 2026) y ROIC de 33,1% (>3x su WACC)",
    ],
    incertidumbre: "HIGH",
    conviccion: "STANDARD",
    clasificacionRgg: "Líder Streaming Global (Upgrade a Compra Escalonada)",
    pesoSugeridoMinPct: 4,
    pesoSugeridoMaxPct: 5,
    beta: 1.13,

    sintesisTesis:
      "En junio advertimos que Netflix cotizaba cara en USD 82; tras la corrección del -21% a USD 64,82 con márgenes operativos récord (34,6%), EPS +49% y recompras históricas (-122M acciones en 9 meses; USD 22.300M autorizados), los múltiplos tocaron pisos históricos y se activó 3/3 el Doble Check. El escenario Conservador (USD 51,74) justifica entrar escalonado cargando fuerte hacia USD 60.",
    puntosFuertesBull: [
      "Doble Check 3/3 activado por primera vez: FV Base subió de USD 63,14 a USD 69,81 y RTP proyecta 12,4% (5a) y 11,6% (10a) a USD 64,82 (subiendo a 14,1% / 12,4% en USD 60).",
      "Recompras récord en 3T26 (USD 4.800M a USD 75 promedio; USD 22.300M autorizados ≈ 8% de market cap) impulsando el crecimiento del BPA.",
      "Guía anual de USD 51.100M (+13%) y margen operativo 31,5% validando la expansión operativa hacia metas de 36%–37% en 2030.",
    ],
    riesgosClaveBear: [
      "Desaceleración de crecimiento interanual de ingresos (de 17,2% a 11,8%) y primer recorte en meta de ingresos por publicidad (USD 3.000M a ~USD 2.700M).",
      "Escenario Conservador (USD 51,74) queda 20% por debajo de USD 64,82 si la desaceleración continúa y la publicidad vuelve a decepcionar.",
      "No paga dividendos: el retorno al accionista depende 100% de apreciación y disciplina en múltiplos de entrada (límite de WACC exigente 10,40%).",
    ],
    alertasContables:
      "Tanto la ganancia neta como el flujo de caja libre de FY2026 están normalizados excluyendo el fee de terminación extraordinario de Warner Bros. (USD 2.800M en Q1'26) y el ajuste inmobiliario de USD 500M en FCF (~USD 12.000M anuales).",
    cuandoNoComprar: [
      "No completar la posición de una sola vez arriba de USD 60: dejar liquidez para la línea dura (USD 60) y refuerzo (~USD 55).",
      "Nuevo recorte severo en monetización del tier publicitario o caída del crecimiento de ingresos debajo de un dígito.",
      "Deterioro de márgenes operativos por inflación incontrolable de costos de contenido deportivo/en vivo.",
    ],
    triggersMonitoreo: [
      "Tracción trimestral de ingresos publicitarios tras el recorte de 2026 y evolución de crecimiento total (objetivo 8%–12%).",
      "Ritmo de ejecución del programa remanente de recompras (USD 22.300M).",
      "Sostenibilidad del ratio cash-contenido/amortización cerca de 1,0x–1,1x y márgenes >31–34%.",
    ],
  },
  {
    tickerUsa: "NKE",
    tickerCedear: "NKE",
    ratioCedear: 12,
    nombre: "NIKE, Inc.",
    sector: "Consumo Discrecional & Lujo",
    industria: "Calzado, Indumentaria Deportiva y Lifestyle Global",
    pais: "United States",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-04-02",
    etiquetaFecha: "Abr 2026",
    tieneActualizacion: false,
    notaActualizacion: null,
    precioReferenciaInformeUsd: 44.63,

    metodoPrincipal: "DCF (Turnaround Normalizado + Múltiplos P/S Decenales)",
    tasaDescuentoPct: 8.8,
    crecimientoTerminalPct: 2.0,
    fairValueConservadorUsd: 40.0,
    fairValueBaseUsd: 62.5,
    fairValueRangoMinUsd: 55.0,
    fairValueRangoMaxUsd: 70.0,
    fairValueOptimistaUsd: 90.0,
    fairValueMorningstarUsd: null,
    consensoAnalistasUsd: null,

    rtp5yPrecioInformePct: 13.5,
    rtp10yPrecioInformePct: 14.5,
    rtp5yPrecioObjetivoPct: 13.5,
    rtp10yPrecioObjetivoPct: 14.5,
    dobleCheckPrecioInforme: 4,
    dobleCheckPrecioObjetivo: 4,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "Geraldine Weiss (zona tensión máx.): yield de 3,67% por encima del techo histórico (2,5–3,0%), junto a P/S de 1,6x vs. media 3,4x",
    dividendYieldInformePct: 3.67,

    veredictoInforme: "COMPRA_ESCALONADA",
    veredictoResumen:
      "Turnaround Contrarian (Convicción Standard 3%–7%, paso -5%): tras caer a mínimo de 52 semanas (USD 44,63; P/S a la mitad de su historia y yield 3,67%), ofrece asimetría atractiva hacia FV Normal USD 55–70 si ejecuta 'Win Now' hacia FY2027.",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 44.63,
    tramosEntradaUsd: [44.63, 42.4, 40.3, 38.3, 36.4],
    intervaloTramosPct: 5,
    precioPromedioProtocoloUsd: 40.41,
    estrategiaSalida:
      "Combinado (Convicción Standard): mantener mientras avance la recuperación de márgenes; vender si supera >30% sobre el FV Base (~USD 81) con alternativa superior, o ante fracaso estructural del turnaround en FY27.",
    precioSalidaReferenciaUsd: 81.0,

    moat: "WIDE",
    fuentesMoat: [
      "Marca global #1 del deporte (27%+ cuota global en footwear deportivo), Swoosh y portafolio irremplazable en Jordan Brand",
      "Contratos de patrocinio de largo plazo con las máximas figuras y federaciones deportivas mundiales",
      "Balance sólido (Deuda Neta/EBITDA 0,42x, liquidez corriente 2,21x) financiando 24 años de dividendos crecientes",
    ],
    incertidumbre: "HIGH",
    conviccion: "STANDARD",
    clasificacionRgg: "Turnaround de Marca Icónica (Alta Dispersión)",
    pesoSugeridoMinPct: 3,
    pesoSugeridoMaxPct: 7,
    beta: 1.27,

    sintesisTesis:
      "Nike sufrió el colapso operativo del exceso en venta directa (DTC), inventario clásico envejecido y debilidad en China, llevando el margen operativo Q3 FY26 a 4,9% y el precio a USD 44,63 (P/S 1,6x, mínimo de una década). Bajo el CEO Elliott Hill ('Win Now'), si la rentabilidad normaliza al 8% neto hacia FY2027–28 el FV Base ronda USD 55–70, con el Conservador (USD 35–45) acotando parte del riesgo en el precio actual.",
    puntosFuertesBull: [
      "Cotiza a mitad de su múltiplo histórico de ventas (1,6x P/S vs. 3,2x–3,5x media) y dividend yield récord de 3,67% (USD 1,64/acc).",
      "Balance limpio (Deuda Neta/EBITDA 0,42x) permite atravesar el reordenamiento sin estrés financiero ni riesgo de solvencia.",
      "Historial probado de regeneración tras crisis similares (años 90 y 2000) y recuperación inicial ya visible en Norteamérica (+3% en Q3 FY26).",
    ],
    riesgosClaveBear: [
      "El propio CEO reconoció que el turnaround llevará más tiempo del previsto (guía Q4 ventas -2% a -4% y China en reset hasta FY27).",
      "ROIC cayó del 39% al 12,8% actual dejando un spread mínimo sobre el WACC (~8,8%), mientras el payout/FCF combinado (~90%) limita recompras.",
      "Pérdida de terreno frente a Hoka, On Running y New Balance en running, además de 100% de producción asiática expuesta a aranceles.",
    ],
    alertasContables:
      "Tanto el P/E como el payout sobre EPS GAAP (~95%) lucen artificialmente extremos por el colapso cíclico de las utilidades de FY2025–26 (margen op. 4,9% vs. 15% histórico). Evaluar múltiplos contra ventas (P/S 1,6x) y P/E forward normalizado.",
    cuandoNoComprar: [
      "Margen bruto no logra recuperarse hacia el umbral comprometido de ~43% en Q2 FY27.",
      "Recorte del dividendo tras 24 años de aumentos o caída sostenida en Norteamérica después del rebote inicial.",
      "ROIC cayendo de manera sostenida por debajo del costo de capital (~8,8%).",
    ],
    triggersMonitoreo: [
      "Recuperación secuencial de márgenes brutos (hacia ~43% prometido para fin de año calendario 2026) y limpieza de inventario clásico.",
      "Estabilización de Greater China (14% de ventas) y crecimiento en canal wholesale.",
      "Reacción del Free Cash Flow y nivel de recompras en FY2027.",
    ],
  },
  {
    tickerUsa: "NVO",
    tickerCedear: "NVO",
    ratioCedear: 7,
    nombre: "Novo Nordisk A/S",
    sector: "Salud & Farmacéuticas",
    industria: "Farmacéutica Global Líder en Diabetes, Insulina y Obesidad (GLP-1)",
    pais: "Denmark",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-06-05",
    etiquetaFecha: "Jun 2026",
    tieneActualizacion: false,
    notaActualizacion: null,
    precioReferenciaInformeUsd: 43.0,

    metodoPrincipal: "DCF sobre Facturación 2026 Reseteada por Acuerdo MFN",
    tasaDescuentoPct: 6.4,
    crecimientoTerminalPct: 1.0,
    fairValueConservadorUsd: 40.7,
    fairValueBaseUsd: 66.8,
    fairValueRangoMinUsd: 63.5,
    fairValueRangoMaxUsd: 70.1,
    fairValueOptimistaUsd: 94.6,
    fairValueMorningstarUsd: null,
    consensoAnalistasUsd: null,

    rtp5yPrecioInformePct: 17.6,
    rtp10yPrecioInformePct: 12.5,
    rtp5yPrecioObjetivoPct: 17.6,
    rtp10yPrecioObjetivoPct: 12.5,
    dobleCheckPrecioInforme: 4,
    dobleCheckPrecioObjetivo: 4,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "Geraldine Weiss: dividend yield actual del 4,16% supera con creces el máximo histórico de 10 años (3,71% ≈ USD 48)",
    dividendYieldInformePct: 4.16,

    veredictoInforme: "COMPRA_ESCALONADA",
    veredictoResumen:
      "Compra escalonada en USD 43 (-70% desde máximos; Doble Check 4/4 con +36% MoS vs. FV Base recalibrado USD 66,8): incluso el Conservador vale USD 40,7 (-6% abajo). Convicción Standard y tope <=5% por cliff de patente 2032.",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 43.0,
    tramosEntradaUsd: [43.0, 41.71, 40.42, 39.13, 37.84],
    intervaloTramosPct: 3,
    precioPromedioProtocoloUsd: 40.42,
    estrategiaSalida:
      "Combinado (Convicción Standard, techo <=5%): vender si supera >30% el FV Base (~USD 87) con alternativa superior, o ante fracaso clínico Fase 3 de zenagamtida/CagriSema.",
    precioSalidaReferenciaUsd: 87.0,

    moat: "WIDE",
    fuentesMoat: [
      "Liderazgo global (~50% en obesidad y ~50% en insulina) sobre la molécula estrella semaglutida (Ozempic/Wegovy) y Wegovy pill oral",
      "Economías de escala manufacturera biofarmacéutica difíciles de replicar y sólido portafolio patentado hasta 2032",
      "ROIC extraordinario de ~40% contra WACC de 6,40% (+33 p.p. de spread) y asignación de capital Exemplary",
    ],
    incertidumbre: "HIGH",
    conviccion: "STANDARD",
    clasificacionRgg: "Farmacéutica Wide Moat Descontada (Tope <=5%)",
    pesoSugeridoMinPct: 3,
    pesoSugeridoMaxPct: 5,
    beta: 0.38,

    sintesisTesis:
      "Novo Nordisk cayó ~70% tras el acuerdo de precios MFN en EE.UU. (-50% WAC en Wegovy / -35% en Ozempic desde 2027) y competencia de Eli Lilly. Recalibrando nuestro FV de USD 80–90 a USD 66,8 desde la base 2026 ya reseteada, la expansión global del mercado GLP-1 compensa el recorte de precios y deja +36% de MoS con Doble Check 4/4.",
    puntosFuertesBull: [
      "Asimetría muy favorable: a USD 43, hasta el escenario Conservador (USD 40,7, reemplazo débil del pipeline) casi iguala el precio mientras el Optimista vale USD 94,6.",
      "El mercado total GLP-1 crecería de USD 66B a USD 180–200B hacia 2032–34: aunque pierda cuota frente a Eli Lilly, las ventas absolutas siguen subiendo.",
      "Éxito de lanzamiento de Wegovy pill oral (+2M prescripciones) y Doble Check 4/4 limpio (RTP neto 12,50% a 10a incluso tras 27% de retención danesa).",
      "Múltiplo P/E deprimido a 13,8x vs. 25,5x histórico y yield récord de 4,16%.",
    ],
    riesgosClaveBear: [
      "Dependencia extrema en semaglutida (~76% de las ventas) con vencimiento de patente en EE.UU. en 2032 (ya hay genéricos en China/India).",
      "Pérdida de cuota frente a tirzepatida (Mounjaro/Zepbound) de Eli Lilly y resultados por debajo de expectativas en CagriSema (REDEFINE 4).",
      "Alta retención impositiva danesa sobre dividendos (27%) y estancamiento esperado de ventas netas entre 2030 y 2035 en caso base.",
    ],
    alertasContables:
      "Los resultados GAAP 2025–2026 están distorsionados por cargos de reestructuración (DKK 9.400M), deterioros (DKK 3.600M) y reversiones en Q1 2026; además el modelo arranca desde los ingresos 2026 reseteados (-8%) y descuenta el 27% de withholding tax de Dinamarca en CEDEAR.",
    cuandoNoComprar: [
      "Mantener peso acotado estricto <=5% de la cartera por riesgo binario de patente 2032.",
      "Decepción clínica definitiva en ensayos Fase 3 de reemplazo (amycretina/zenagamtida o combo CagriSema).",
      "Recortes regulatorios adicionales severos de precios fuera del acuerdo MFN ya modelado.",
    ],
    triggersMonitoreo: [
      "Avances clínicos de zenagamtida (Fase 3 2026) y decisión regulatoria sobre CagriSema (Q4 2026).",
      "Curva de penetración y márgenes de Wegovy pill oral compensando baja de precios WAC en 2027.",
      "Defensa de cuota en obesidad frente a Eli Lilly y nuevos entrantes GLP-1.",
    ],
  },
  {
    tickerUsa: "NU",
    tickerCedear: "NU",
    ratioCedear: 2,
    nombre: "Nu Holdings Ltd.",
    sector: "Financiero, Bancos & Pagos",
    industria: "Banca Digital y Fintech Líder en Brasil, México y Colombia",
    pais: "Brazil",
    perfilValuacion: "BANCO",

    fechaInforme: "2026-06-02",
    etiquetaFecha: "Jun 2026",
    tieneActualizacion: false,
    notaActualizacion: null,
    precioReferenciaInformeUsd: 11.93,

    metodoPrincipal: "Exceso de Retorno sobre ROE (45% P/E + 35% Exceso + 20% P/TBV)",
    tasaDescuentoPct: 12.0,
    crecimientoTerminalPct: null,
    fairValueConservadorUsd: 5.43,
    fairValueBaseUsd: 11.21,
    fairValueRangoMinUsd: 10.65,
    fairValueRangoMaxUsd: 11.77,
    fairValueOptimistaUsd: 15.79,
    fairValueMorningstarUsd: 15.3,
    consensoAnalistasUsd: null,

    rtp5yPrecioInformePct: 21.4,
    rtp10yPrecioInformePct: 17.1,
    rtp5yPrecioObjetivoPct: 23.0,
    rtp10yPrecioObjetivoPct: 18.0,
    dobleCheckPrecioInforme: 3,
    dobleCheckPrecioObjetivo: 4,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "P/E adelantado vs. P/E TTM (14,4x fwd < 18,4x TTM; sustituye Geraldine Weiss por ausencia total de dividendos)",
    dividendYieldInformePct: 0.0,

    veredictoInforme: "WATCHLIST_ESPERAR",
    veredictoResumen:
      "Mantener / Esperar mejor precio a USD 11,93 (MoS -6,4% frente a FV Base ponderado USD 11,21): negocio extraordinario con ROE 30%, pero cartera no probada en recesión. Esperar <=USD 10,00 para iniciar 5 tramos (Low 1%–3%, salida Graham).",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 10.0,
    tramosEntradaUsd: [10.0, 9.5, 9.03, 8.57, 8.15],
    intervaloTramosPct: 5,
    precioPromedioProtocoloUsd: 9.05,
    estrategiaSalida:
      "Graham (Convicción Baja, 1%–3%): vender al alcanzar el Fair Value tras eventual corrección, o salir inmediatamente si el ROE se derrumba bajo 12% por deterioro crediticio en recesión.",
    precioSalidaReferenciaUsd: 11.21,

    moat: "NARROW",
    fuentesMoat: [
      "Ventaja radical de estructura de costos al operar como banco 100% digital sin sucursales para +135M clientes",
      "Economía de escala dominante en Brasil con altísima tasa de retención y principalidad",
      "Asignación de capital Exemplary (Morningstar) reinvirtiendo utilidades a ROE cercano al 30% vs. Ke de 12%",
    ],
    incertidumbre: "HIGH",
    conviccion: "LOW",
    clasificacionRgg: "Fintech Bancaria Alto Crecimiento (Esperar <= USD 10)",
    pesoSugeridoMinPct: 1,
    pesoSugeridoMaxPct: 3,
    beta: 1.35,

    sintesisTesis:
      "Nubank multiplicó por diez sus ingresos en cuatro años superando USD 3.000M de beneficio y generando ROE del ~30% vs. un Ke del 12% (con +3% de riesgo país Brasil). Sin embargo, el valor ponderado (USD 11,21) ya queda por debajo del precio (USD 11,93) y su cartera de consumo no garantizado jamás atravesó una recesión severa: exigimos <=USD 10 para iniciar con peso bajo.",
    puntosFuertesBull: [
      "Pista secular enorme: solo 7% del pool bancario en Brasil y <1% en México, más potencial expansión a EE.UU.",
      "RTP de pura revalorización excepcional si cumple crecimiento (21,4% a 5a y 17,1% a 10a; subiendo a >23% / 18% en <=USD 10).",
      "Morningstar estima FVE de USD 15,30 asumiendo un ROE de ciclo medio de 35,7%.",
    ],
    riesgosClaveBear: [
      "El gran riesgo ignorado: cartera fuertemente sesgada a tarjetas y crédito al consumo no garantizado nunca testeada en recesión latinoamericana a escala.",
      "A USD 11,93 falla la condición #1 del Doble Check (-6,4% MoS): los modelos patrimoniales (Exceso de Retorno USD 9,79 y Gordon P/TBV USD 5,31) exigen corrección.",
      "Foso estrecho (bancos tradicionales digitalizan su estructura y enfrenta rivales fuertes en México como BBVA) y riesgo regulatorio en Brasil.",
    ],
    alertasContables:
      "Al ser un banco en crecimiento sin dividendos ni recompras (dilución ~0,4%/año por SBC), el DCF de FCF clásico queda invalidado por movimientos de cartera crediticia y requiere modelo de Exceso de Retorno + ajuste del BPA diluido por tasa fiscal efectiva (30%–35%).",
    cuandoNoComprar: [
      "No comprar por encima de USD 10,00: convicción Baja exige margen de seguridad presente.",
      "Disparo acelerado de morosidad (NPL 90+) en recesión brasileña/mexicana que erosione el patrimonio tangible.",
      "Regulación severa de topes de tasas rotativas o interchange en Brasil o México.",
    ],
    triggersMonitoreo: [
      "Calidad crediticia (morosidad 15–90 y +90 días) y reservas ante enfriamiento económico en Brasil.",
      "Rentabilidad unitaria y captación de depósitos en México.",
      "Sostenibilidad del ROE cerca del 27%–30% mientras madura la cartera.",
    ],
  },
  {
    tickerUsa: "NVDA",
    tickerCedear: "NVDA",
    ratioCedear: 24,
    nombre: "NVIDIA Corporation",
    sector: "Semiconductores",
    industria: "Aceleradores de Inteligencia Artificial (GPUs), Networking y Ecosistema CUDA",
    pais: "United States",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-11-20",
    etiquetaFecha: "Nov 2026 (Act.)",
    tieneActualizacion: true,
    notaActualizacion:
      "Actualización noviembre 2026 tras el Q3 FY2027 (ventas +103% YoY) y el desplome de -41% (de USD 236,80 a USD 140,78) por la crisis de gobierno corporativo (renuncia de Jensen Huang e investigación SEC). A USD 140,78 el escenario Base (USD 135,9 Gordon / USD 222,4 PER salida) converge y habilita compra escalonada Standard (4%–7%); perfil conservador esperar USD 120.",
    precioReferenciaInformeUsd: 140.78,

    metodoPrincipal: "DCF Gordon (FV USD 135,9) + Terminal PER 18x (USD 222,4)",
    tasaDescuentoPct: 13.3,
    crecimientoTerminalPct: 2.0,
    fairValueConservadorUsd: 77.8,
    fairValueBaseUsd: 135.9,
    fairValueRangoMinUsd: 129.0,
    fairValueRangoMaxUsd: 143.0,
    fairValueOptimistaUsd: 208.1,
    fairValueMorningstarUsd: 250.0,
    consensoAnalistasUsd: 244.0,

    rtp5yPrecioInformePct: 23.3,
    rtp10yPrecioInformePct: 16.1,
    rtp5yPrecioObjetivoPct: 27.3,
    rtp10yPrecioObjetivoPct: 18.0,
    dobleCheckPrecioInforme: 4,
    dobleCheckPrecioObjetivo: 4,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "EV/EBITDA (13,3x actual vs. 43,1x media histórica 10a; múltiplos en pisos de 2018–19 y 2022, reemplaza Geraldine Weiss)",
    dividendYieldInformePct: 0.71,

    veredictoInforme: "COMPRA_ESCALONADA",
    veredictoResumen:
      "Compra escalonada Standard (4%–7%, paso -5%): a USD 140,78 (-41%) el mercado ya descuenta una futura meseta de IA y deja múltiplos en mínimos decenales (RTP 23,3% / 16,1%; FV ponderado USD 139,4). Base en USD 140; conservadores esperar USD 120.",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 140.0,
    tramosEntradaUsd: [140.0, 133.0, 126.0, 120.0, 114.0],
    intervaloTramosPct: 5,
    precioPromedioProtocoloUsd: 127.0,
    estrategiaSalida:
      "Combinado (Convicción Standard, 4%–7%): vender si supera >30% el FV Base (~USD 177) y existe alternativa superior, o ante deterioro grave en investigación SEC / pérdida estructural del ecosistema CUDA.",
    precioSalidaReferenciaUsd: 177.0,

    moat: "WIDE",
    fuentesMoat: [
      "Ecosistema integrado hardware + redes NVLink + plataforma de software CUDA imposible de emular en el corto plazo",
      "ROIC extraordinario del 92,03% (~7x su WACC del 13,30%) y USD 59.583M de caja neta",
      "Escala de I+D y plataforma física full-stack para centros de datos globales de IA",
    ],
    incertidumbre: "VERY_HIGH",
    conviccion: "STANDARD",
    clasificacionRgg: "Líder Semiconductores IA (Upgrade a Escalonada USD 140)",
    pesoSugeridoMinPct: 4,
    pesoSugeridoMaxPct: 7,
    beta: 1.5,

    sintesisTesis:
      "Tras advertir en octubre sobre la burbuja de valoración a USD 236,80, la salida del fundador Jensen Huang y las investigaciones de la SEC precipitaron un -41% hasta USD 140,78 mientras los números operativos explotaban (+103% ventas YoY, USD 43.800M FCF trimestral). Con múltiplos en piso histórico (EV/EBITDA 13,3x), el escenario Base ya incorpora digestión de ciclo y habilita escalonado hasta USD 114.",
    puntosFuertesBull: [
      "Trimestre operativo histórico: ventas Q3 FY27 USD 115.800M (+103% YoY), Data Center USD 107.600M (+110%) y margen bruto 74,8% con guía Q4 de USD 130.000M.",
      "Precios de alquiler de GPUs siguen subiendo, cartera nube en USD 2,5 billones y autorización gigante de recompras por USD 227.000M (~7% de capitalización).",
      "Múltiplos comprimidos a mínimos de 10 años (EV/EBITDA 13,3x vs. 43,1x media) y RTP proyectado del 23,3% (5a) y 16,1% (10a), aun modelando PER de 14x.",
      "En USD 140,78 ya está alineado con nuestro FV ponderado (USD 139,4) y ~44% debajo de Morningstar (USD 250).",
    ],
    riesgosClaveBear: [
      "Crisis sin precedentes de gobierno corporativo: renuncia abrupta de Jensen Huang (CEO 33 años), investigación abierta de la SEC y citación del fiscal de California por China.",
      "Riesgo cíclico de meseta/digestión de CapEx tras alcanzar ~USD 725B en FY28, agravado si clientes nube adoptan chips propios (Google TPU) o AMD.",
      "Dispersión extrema en DCF ('Very High' Morningstar: de USD 77,8 pesimista / USD 67 estrés hasta USD 208 optimista) y dependencia crítica de TSMC en Taiwán.",
    ],
    alertasContables:
      "Por la altísima tasa WACC (13,30%), el método Gordon puro paga solo ~7,5x terminal (FV USD 135,9 Base / USD 77,8 Pesimista); contrastado con terminal PER 18x arroja USD 222,4. Vigilar guía de margen bruto Q4 bajando transitoriamente al 71%–72%.",
    cuandoNoComprar: [
      "Escaladas sancionatorias graves de la SEC/DOJ derivadas de la investigación por envíos a China que afecten operación o acceso.",
      "Caída de márgenes netos hacia nivel pre-IA (40%) por comoditización o pérdida masiva de clientes hyperscalers.",
      "Superar el techo de cartera 4%–7% ignorando el nivel máximo de incertidumbre ('Very High').",
    ],
    triggersMonitoreo: [
      "Nombramiento del nuevo CEO definitivo tras el interinato de Colette Kress y resolución del expediente SEC.",
      "Presupuesto CapEx 2027–2028 de hyperscalers y estabilidad de márgenes brutos arriba del 70%.",
      "Ritmo efectivo de recompras sobre la autorización de USD 227.000M.",
    ],
  },
];
