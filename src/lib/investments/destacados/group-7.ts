import type { AdvisorFeaturedValuation } from "@/types/investments";

export const FEATURED_CEDEARS_GROUP_7: AdvisorFeaturedValuation[] = [
  {
    tickerUsa: "STLA",
    tickerCedear: "STLA",
    ratioCedear: 5,
    nombre: "Stellantis N.V.",
    sector: "Consumo Discrecional & Lujo",
    industria: "Fabricante Automotriz Masivo Global (Jeep, Ram, Fiat, Peugeot, Citroën)",
    pais: "Netherlands",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-12-18",
    etiquetaFecha: "Dic 2026 (Act.)",
    tieneActualizacion: true,
    notaActualizacion:
      "Actualización diciembre 2026 tras caída del -40% desde octubre (de USD 4,69 a USD 2,82): Moody's bajó perspectiva a negativa (Baa3), frenaron las 9 plantas de Norteamérica por exceso de inventario y Morningstar recortó su FV a USD 4,60. El FV Normal baja a USD 8,00 (ponderado USD 5,70). Veredicto: MANTENER SIN PROMEDIAR para tenedores; agresivos nuevos desde USD 2,80 máx 1%.",
    precioReferenciaInformeUsd: 2.82,

    metodoPrincipal: "DCF Ponderado por Supervivencia (55% Normal / 40% Cons. / 5% Cero)",
    tasaDescuentoPct: 9.0,
    crecimientoTerminalPct: 1.5,
    fairValueConservadorUsd: 3.23,
    fairValueBaseUsd: 8.0,
    fairValueRangoMinUsd: 7.6,
    fairValueRangoMaxUsd: 8.4,
    fairValueOptimistaUsd: 21.04,
    fairValueMorningstarUsd: 4.6,
    consensoAnalistasUsd: 6.08,

    rtp5yPrecioInformePct: 34.7,
    rtp10yPrecioInformePct: 19.5,
    rtp5yPrecioObjetivoPct: 34.7,
    rtp10yPrecioObjetivoPct: 19.5,
    dobleCheckPrecioInforme: 4,
    dobleCheckPrecioObjetivo: 4,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "P/BV en mínimo histórico de 10 años (0,12x vs. rango 0,18x–1,39x; sustituye Geraldine Weiss por dividendo suspendido en 2026)",
    dividendYieldInformePct: 0.0,

    veredictoInforme: "COMPRA_ESCALONADA",
    veredictoResumen:
      "APUESTA AGRESIVA DE RIESGO EXTREMO (Convicción Low, máx. 1%–2%): quienes completaron tramos de oct-26 deben MANTENER SIN PROMEDIAR (no cristalizar pérdida bajo escenario Conservador USD 3,23). Nuevos perfiles agresivos desde USD 2,80.",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 2.8,
    tramosEntradaUsd: [2.8, 2.66, 2.53, 2.4, 2.28],
    intervaloTramosPct: 5,
    precioPromedioProtocoloUsd: 2.53,
    estrategiaSalida:
      "Graham sobre valor ponderado (Convicción Low): liquidar si alcanza ~USD 5,70, o salida de emergencia si pierde grado de inversión, emite capital dilutivo o sigue perdiendo cuota china (>20% UE).",
    precioSalidaReferenciaUsd: 5.7,

    moat: "NONE",
    fuentesMoat: [
      "Sin moat económico duradero (automotriz masiva tomadora de precios e intensiva en capital)",
      "Único amortiguador regional hoy rentable: liderazgo en Sudamérica (~25% Brasil/Argentina) y Medio Oriente",
      "Alianza con fabricante chino Leapmotor como seguro parcial para competir en eléctricos europeos",
    ],
    incertidumbre: "VERY_HIGH",
    conviccion: "LOW",
    clasificacionRgg: "Apuesta Cíclica Agresiva / Riesgo Extremo (Mantener sin Promediar)",
    pesoSugeridoMinPct: 1,
    pesoSugeridoMaxPct: 2,
    beta: 1.41,

    sintesisTesis:
      "Stellantis cotiza a múltiplos de liquidación histórica (0,12x valor libro y 0,04x ventas) con Doble Check 4/4 matemático, pero la tesis se debilitó severamente en diciembre 2026 tras frenar 1–8 semanas las 9 plantas norteamericanas, caer perspectiva Moody's a negativa (Baa3) y duplicarse las marcas chinas en Europa al 14,5%. Solo apta para perfil agresivo en tamaño máximo del 1%–2%.",
    puntosFuertesBull: [
      "Incluso el FV Conservador recalibrado (USD 3,23) supera el precio de USD 2,82 (+13% colchón), y el ponderado ronda USD 5,70 (+50% MoS).",
      "Múltiplos en suelo histórico absoluto (0,12x P/BV) descontando margen neto de ~1,4% a perpetuidad vs. 3%–10% histórico 2016–2023.",
      "No vender por pánico si ya se completó la posición anterior: cristalizaría pérdidas por debajo del caso Conservador.",
    ],
    riesgosClaveBear: [
      "Problema de ejecución actual (exceso récord de inventarios Jeep/Ram en EE.UU.) vuelve poco probable el FCF industrial positivo en 2027.",
      "Tsunami de autos eléctricos chinos (30–40% más baratos; 14,5% de cuota en Europa en sep-2026) redirigiendo producción también a Sudamérica.",
      "Riesgo latente de pérdida del grado de inversión (Moody's Baa3 perspectiva negativa), costos pendientes de airbags Takata y sensibilidad extrema del DCF (+0,5 pp de margen = ±USD 2,35).",
    ],
    alertasContables:
      "TradingView puede mostrar rendimientos por dividendo irreales (~10%) calculados sobre dividendos pasados: el dividendo de 2026 fue suspendido (0% actual). Además, el Altman Z (1,11) mezcla deuda de la financiera automotriz.",
    cuandoNoComprar: [
      "NO apta para perfiles moderados ni conservadores; si ya se tiene posición armada desde octubre, NO promediar más a la baja.",
      "Pérdida del grado de inversión en Moody's/S&P o anuncio de ampliación dilutiva de capital.",
      "Participación de marcas chinas en Europa superando el 20% comprimiendo márgenes definitivamente.",
    ],
    triggersMonitoreo: [
      "Resultados anuales 2026 y guía 2027 (febrero 2027) verificando inventario y FCF industrial.",
      "Impacto en volumen/caja de las paradas de planta en el 1T 2027 (abril/mayo 2027).",
      "Decisiones de agencias de crédito sobre la nota Baa3 y evolución trimestral de cuota en UE30.",
    ],
  },
  {
    tickerUsa: "TSM",
    tickerCedear: "TSM",
    ratioCedear: 9,
    nombre: "Taiwan Semiconductor Manufacturing Co.",
    sector: "Semiconductores",
    industria: "Fundición Pura (Foundry) de Semiconductores Avanzados (2nm/3nm) e IA",
    pais: "Taiwan",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-11-10",
    etiquetaFecha: "Nov 2026",
    tieneActualizacion: false,
    notaActualizacion: null,
    precioReferenciaInformeUsd: 388.62,

    metodoPrincipal: "DCF con Valor Terminal por PER y Probabilidad de Ciclo (WACC 14%)",
    tasaDescuentoPct: 14.0,
    crecimientoTerminalPct: 2.0,
    fairValueConservadorUsd: 242.0,
    fairValueBaseUsd: 320.0,
    fairValueRangoMinUsd: 309.0,
    fairValueRangoMaxUsd: 341.0,
    fairValueOptimistaUsd: 529.0,
    fairValueMorningstarUsd: 534.0,
    consensoAnalistasUsd: 587.0,

    rtp5yPrecioInformePct: 6.8,
    rtp10yPrecioInformePct: 7.8,
    rtp5yPrecioObjetivoPct: 14.1,
    rtp10yPrecioObjetivoPct: 11.4,
    dobleCheckPrecioInforme: 0,
    dobleCheckPrecioObjetivo: 3,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "Geraldine Weiss: yield de 1,13% en banda baja (1,57% en USD 280), complementada con EV/EBITDA en USD 280 (10,6x vs. 11,2x promedio 10a)",
    dividendYieldInformePct: 1.13,

    veredictoInforme: "ZONA_REVISION",
    veredictoResumen:
      "Sobrevalorada a USD 388,62 (Doble Check 0/4; descuenta el escenario Optimista sin cobrar prima por el ciclo ni por Taiwán). Quien la tiene puede mantener; nuevas compras esperar zona de revisión en USD 280 (3/4, FV ponderado USD 325).",
    precioZonaRevisionUsd: 280.0,
    precioObjetivoEntradaUsd: 280.0,
    tramosEntradaUsd: [280.0, 266.0, 252.7, 240.07, 228.06],
    intervaloTramosPct: 5,
    precioPromedioProtocoloUsd: 253.37,
    estrategiaSalida:
      "Combinado (Convicción Standard, 3–7%): vender si cotiza >30% sobre el FV Normal (>USD 416) con alternativa superior, o ante recorte severo de capex IA de hyperscalers.",
    precioSalidaReferenciaUsd: 416.0,

    moat: "WIDE",
    fuentesMoat: [
      "Dominio tecnológico casi monopólico: 72,5% del mercado foundry mundial y ~90% de los chips avanzados de IA",
      "Escala inigualable (8x Samsung y 6x Intel Foundry) que diluye el I+D más caro de la industria",
      "ROIC histórico superior al 29% en todos los ciclos (60,3% actual, >4x su WACC del 14,0%) y USD 94B de caja neta",
    ],
    incertidumbre: "HIGH",
    conviccion: "STANDARD",
    clasificacionRgg: "Fundición Monopólica IA (Revisión USD 280)",
    pesoSugeridoMinPct: 3,
    pesoSugeridoMaxPct: 7,
    beta: 1.51,

    sintesisTesis:
      "TSMC es posiblemente el negocio semiconductor de mayor calidad del planeta (72,5% de cuota, ~90% en IA, margen neto 51% y USD 94.000M de caja neta), pero el 68% de sus ingresos ya depende del gasto de capital IA de hyperscalers, cuyo crecimiento se desaceleraría en 2028. A USD 388,62 deja RTP de solo 7,8% y Doble Check 0/4; en USD 280 el retorno esperado sube a ~12% con 14% de MoS ponderado.",
    puntosFuertesBull: [
      "Poder de fijación de precios histórico en nodos de 3nm (33% ventas) y rampa inicial de 2nm/A14 frente a tropiezos de Samsung e Intel.",
      "Balance fortaleza con USD 94.000M de caja neta permitiendo sostener inversiones y dividendo creciente incluso en contracciones cíclicas (como 2023).",
      "Si el boom IA no frena (Optimista USD 529), converge con Morningstar (USD 534, que usa WACC de 8,2% sin nuestra exigencia de ciclo/Taiwán).",
      "A USD 280 (-28%), el margen sobre FV ponderado (USD 325) sube a +13,8% con PER fwd 2027 de 11,9x y probabilidad del 65% de superar 10% anual.",
    ],
    riesgosClaveBear: [
      "Dependencia cíclica extrema: si el crecimiento del capex de hyperscalers frena de +54% (2027) a +12% (2028), TSMC siente el ciclo al inicio de la cadena.",
      "A USD 388,62 la acción exige +19% de crecimiento anual por 5 años sin sobresaltos (solo 20% de probabilidad de rendir >=10% anual a 10 años).",
      "Dilución esperada de 3–4 puntos de margen por nuevas fábricas en EE.UU., Japón y Alemania, más el riesgo geopolítico extremo de Taiwán (retención dividendos 21%).",
    ],
    alertasContables:
      "Cada ADR equivale a 5 acciones ordinarias cotizadas en Taiwán (TWD/USD 31,88) y sufre un 21% de retención fiscal sobre dividendos en origen. El WACC exigente (14,0%) incorpora el riesgo país geopolítico y evita usar márgenes pico del 51% (normalizado al 45%).",
    cuandoNoComprar: [
      "No armar posiciones nuevas a precios actuales por encima de la zona de revisión (USD 280).",
      "Recortes concretos en los presupuestos de CapEx IA de los grandes clientes (Microsoft, Meta, Google, Amazon).",
      "Escalada militar o bloqueo comercial severo sobre el estrecho de Taiwán, o pérdida de liderazgo en nodo 2nm.",
    ],
    triggersMonitoreo: [
      "Anuncios de gasto de capital 2027–2028 de los principales hyperscalers y Nvidia/Apple.",
      "Impacto real en márgenes brutos del arranque de plantas en Arizona, Japón y Europa.",
      "Avance competitivo del nodo 14A de Intel Foundry hacia 2028.",
    ],
  },
  {
    tickerUsa: "UBER",
    tickerCedear: "UBER",
    ratioCedear: 2,
    nombre: "Uber Technologies, Inc.",
    sector: "E-Commerce & Movilidad",
    industria: "Plataforma Global de Movilidad, Delivery (Uber Eats) y Publicidad",
    pais: "United States",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-12-15",
    etiquetaFecha: "Dic 2026 (Act.)",
    tieneActualizacion: true,
    notaActualizacion:
      "Actualización complementaria diciembre 2026: pese a sólidos resultados Q3 (Gross Bookings USD 59,8B +20%, FCF TTM USD 10,4B), Waymo confirmó que terminará la exclusividad con Uber en Austin/Atlanta en 2028 y operará solo en Londres, hundiendo la acción a USD 58,71. Recalibramos FV Base de USD 78,34 a USD 75,00 (converge con Morningstar USD 76) y nuevo objetivo debajo de USD 60.",
    precioReferenciaInformeUsd: 58.71,

    metodoPrincipal: "DCF Recalibrado con Probabilidades de Disrupción AV (WACC 10,89%)",
    tasaDescuentoPct: 10.89,
    crecimientoTerminalPct: 2.0,
    fairValueConservadorUsd: 55.0,
    fairValueBaseUsd: 75.0,
    fairValueRangoMinUsd: 71.25,
    fairValueRangoMaxUsd: 78.75,
    fairValueOptimistaUsd: 93.0,
    fairValueMorningstarUsd: 76.0,
    consensoAnalistasUsd: 97.5,

    rtp5yPrecioInformePct: 11.4,
    rtp10yPrecioInformePct: 10.1,
    rtp5yPrecioObjetivoPct: 11.0,
    rtp10yPrecioObjetivoPct: 9.88,
    dobleCheckPrecioInforme: 3,
    dobleCheckPrecioObjetivo: 3,
    dobleCheckTotal: 3,
    metodoCuartaCondicion:
      "No paga dividendos: Geraldine Weiss no aplica; Doble Check de 3 condiciones activo en zona < USD 60 (MoS 21,7%)",
    dividendYieldInformePct: 0.0,

    veredictoInforme: "COMPRA_ESCALONADA",
    veredictoResumen:
      "Compra escalonada activa debajo de USD 60 (a USD 58,71 ofrece +21,7% MoS vs. FV Base recalibrado de USD 75 y ~10,1% RTP 10a): T1 (64) y T2 (60,80) ya gatillados; reservar munición para T3–T5 (57,76 / 54,87 / 52,13). Tope estricto <=5%.",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 60.0,
    tramosEntradaUsd: [64.0, 60.8, 57.76, 54.87, 52.13],
    intervaloTramosPct: 5,
    precioPromedioProtocoloUsd: 57.91,
    estrategiaSalida:
      "Combinado (Convicción Standard, peso estricto 3–5%): vender si supera >30% el FV Base (~USD 97,50) y existe alternativa superior, o ante evidencia clara de que las flotas AV prescinden masivamente de Uber.",
    precioSalidaReferenciaUsd: 97.5,

    moat: "NARROW",
    fuentesMoat: [
      "Efecto red bilateral líder global con 208M+ usuarios activos mensuales (MAPCs) en Movilidad y Delivery",
      "Integración logística multi-producto con fuerte conversión cruzada hacia Uber Eats y e-grocery",
      "ROIC actual del 19,2% superando holgadamente su WACC (10,89%) y USD 10,4B de FCF libre",
    ],
    incertidumbre: "VERY_HIGH",
    conviccion: "STANDARD",
    clasificacionRgg: "Plataforma Digital con Riesgo Binario AV (Activa <= USD 60)",
    pesoSugeridoMinPct: 3,
    pesoSugeridoMaxPct: 5,
    beta: 1.01,

    sintesisTesis:
      "Uber sigue expandiendo fundamentos a ritmo sólido (+20% Gross Bookings en 3T 2026 y programa de recompras por USD 20.000M), pero el escenario bajista de vehículos autónomos (AV) comenzó a materializarse con Waymo operando con app propia en Londres y terminando exclusividad en EE.UU. El FV recalibrado a USD 75 converge con Morningstar (USD 76), haciendo atractiva la acumulación escalonada debajo de USD 60 con peso limitado al 3–5%.",
    puntosFuertesBull: [
      "Fuerte ejecución operativa (+20% Gross Bookings en 3T26, USD 10B en caja, USD 10,4B FCF TTM y recompra autorizada de USD 20B).",
      "Convergencia sólida entre FV Base RGG recalibrado (USD 75) y Morningstar (USD 76) tras ajustar probabilidades AV.",
      "A USD 58,71 ya cotiza con 21,7% de margen de seguridad y RTP 10a ~10,1% (escalando a ~11,8% en Tramo 5 de USD 52,13).",
    ],
    riesgosClaveBear: [
      "Riesgo terminal binario AV confirmado en parte: Waymo prescinde de exclusividad con Uber en Austin/Atlanta (2028) y lanza Londres por cuenta propia (cada nueva ciudad sola resta ~2–3% de FV).",
      "Desaceleración gradual del segmento core Mobility (+18% YoY y guía Q4 ligeramente cauta).",
      "Escenario Conservador (USD 55) sin margen al precio actual: ante disrupción AV amplia el downside es de 30%–40%.",
    ],
    alertasContables:
      "Desde enero 2026 Uber pasó a deducir la compensación en acciones (SBC ~USD 1.939M/año) de su EPS Non-GAAP (ajustando el consenso 2026 de USD 4,17 a USD 3,31 sin deterioro operativo real), y migró contratos de Mobility de contabilización bruta a neta. La recompra neta real es sensiblemente menor a la titular bruta.",
    cuandoNoComprar: [
      "Nunca superar el techo de 5% del portafolio; no apurar la posición completa antes de probar los tramos T3–T5.",
      "Expansión agresiva y solitaria de Waymo/Tesla Robotaxi en múltiples ciudades clave quitando participación a Mobility.",
      "Caída de crecimiento en Mobility Bookings muy por debajo de +18% acompañada de compresión de take rate.",
    ],
    triggersMonitoreo: [
      "Resultados 4T 2026 (febrero 2027): crecimiento de Mobility bookings y guía de Adj. EBITDA 2027.",
      "Anuncios de expansión geográfica solitaria vs. alianzas de Waymo y otros operadores AV.",
      "Cierre financiero del acuerdo por Delivery Hero (Q1 2027) y compras netas de insiders.",
    ],
  },
  {
    tickerUsa: "UL",
    tickerCedear: "UL",
    ratioCedear: 3,
    nombre: "Unilever plc",
    sector: "Consumo Defensivo",
    industria: "Higiene Personal, Belleza y Cuidado del Hogar (Post-Escisión Foods)",
    pais: "United Kingdom",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-04-15",
    etiquetaFecha: "Abr 2026",
    tieneActualizacion: false,
    notaActualizacion: null,
    precioReferenciaInformeUsd: 55.45,

    metodoPrincipal: "DCF (Sum-of-Parts / Transformación Pure-Play HPC)",
    tasaDescuentoPct: 6.64,
    crecimientoTerminalPct: 1.0,
    fairValueConservadorUsd: 57.35,
    fairValueBaseUsd: 66.17,
    fairValueRangoMinUsd: 63.0,
    fairValueRangoMaxUsd: 69.0,
    fairValueOptimistaUsd: 75.59,
    fairValueMorningstarUsd: null,
    consensoAnalistasUsd: null,

    rtp5yPrecioInformePct: 8.01,
    rtp10yPrecioInformePct: 7.73,
    rtp5yPrecioObjetivoPct: 10.1,
    rtp10yPrecioObjetivoPct: 9.8,
    dobleCheckPrecioInforme: 1,
    dobleCheckPrecioObjetivo: 4,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "Geraldine Weiss: yield actual de 3,59% pre-deal; advertencia crítica que caerá a ~2,2–2,5% para tenedores de CEDEAR post-escisión Foods/McCormick",
    dividendYieldInformePct: 3.59,

    veredictoInforme: "ZONA_REVISION",
    veredictoResumen:
      "PARA INVERSORES EN CEDEAR: ESPERAR el cierre del deal con McCormick (mid-2027) porque el custodio liquidará en efectivo las acciones de New McCormick dejando solo el dividendo recortado de UL HPC. Directa en EE.UU.: compra eventual en USD 49–55.",
    precioZonaRevisionUsd: 50.0,
    precioObjetivoEntradaUsd: 50.0,
    tramosEntradaUsd: [55.0, 53.0, 52.0, 50.0, 49.0],
    intervaloTramosPct: 3,
    precioPromedioProtocoloUsd: 51.8,
    estrategiaSalida:
      "Combinado (Convicción Standard, 3–7%): quien ya tiene UL puede mantener a largo plazo; vender solo si supera >30% FV Base (~USD 86) con alternativa superior o si fracasa el deal regulatorio.",
    precioSalidaReferenciaUsd: 86.0,

    moat: "WIDE",
    fuentesMoat: [
      "Portafolio de +400 marcas cotidianas en 190 países usadas por 3.700M de personas por día (Dove, Axe, Rexona)",
      "Poder de escala global con 58% de exposición en mercados emergentes de mayor crecimiento",
      "ROIC subyacente mejorado al 18,1% (+11,5 p.p. sobre WACC) gracias al enfoque en Power Brands (78% de ventas)",
    ],
    incertidumbre: "MEDIUM",
    conviccion: "STANDARD",
    clasificacionRgg: "Event-Driven Spinoff / Esperar Cierre en CEDEAR",
    pesoSugeridoMinPct: 3,
    pesoSugeridoMaxPct: 7,
    beta: 0.4,

    sintesisTesis:
      "Unilever ejecuta una transformación estratégica clave anunciada el 31/03/2026: escindirá su negocio de Alimentos (Knorr, Hellmann's) fusionándolo con McCormick para quedar como una empresa pure-play de cuidado personal y hogar (€39B, deuda baja y €6B en recompras). Si bien cotiza con +16,2% de MoS vs. DCF Base (USD 66,17), para tenedores de CEDEARs conviene esperar hasta mediados de 2027 para analizar la empresa resultante limpia.",
    puntosFuertesBull: [
      "Power Brands (Dove, Vaseline, Liquid I.V.) creciendo 4,3% orgánico con +2,2% de volumen real positivo.",
      "El megaprograma de recompras por €6.000M (2026–2029) retirará 5%–6% del capital amplificando el EPS de la nueva UL pure-play HPC.",
      "Potencial de re-rating desde ~15x EV/EBITDA normalizado hacia múltiplos de pares puros de belleza/HPC como L'Oréal (~19x EV/EBITDA).",
    ],
    riesgosClaveBear: [
      "Impacto negativo específico en CEDEARs: Caja de Valores liquidará forzadamente el stake de New McCormick en efectivo cable bajo posible presión vendedora y el dividendo remanente de UL bajaría ~30–40%.",
      "Sin considerar el re-rating del deal, el Doble Check actual sobre la empresa entera no activa el corte del 10% en el escenario Normal (RTP 7,73%–8,01% a USD 55,45).",
      "18 meses de incertidumbre regulatoria y de accionistas de MKC hasta el cierre previsto en mid-2027.",
    ],
    alertasContables:
      "El PER reportado de ~12,9x y el margen neto del 19,8% en 2025 están artificialmente inflados por €7.596M de ganancias discontinuadas de la escisión de helados (Ice Cream); el PER real subyacente de la firma ongoing ronda ~17x y los dividendos post-split serán recortados proporcionalmente al tamaño retenido.",
    cuandoNoComprar: [
      "Para operar exclusivamente vía CEDEAR, evitar entradas nuevas hasta completar la escisión (mid-2027) y analizar los estados proforma puros.",
      "Bloqueo regulatorio o rechazo de accionistas a la transacción con McCormick.",
      "Caída del crecimiento orgánico subyacente (USG) debajo del 2% por dos trimestres consecutivos.",
    ],
    triggersMonitoreo: [
      "Avances regulatorios y votaciones de accionistas hacia el cierre del deal Foods + McCormick en mid-2027.",
      "Ritmo orgánico de volumen en Power Brands y ejecución del programa de recompras de €6.000M.",
      "Cotización proforma post-escisión (referencia USD 49–50 para activar 10%+ de retorno en el caso Normal).",
    ],
  },
  {
    tickerUsa: "UNH",
    tickerCedear: "UNH",
    ratioCedear: 33,
    nombre: "UnitedHealth Group Incorporated",
    sector: "Salud & Farmacéuticas",
    industria: "Seguros de Salud (UnitedHealthcare), Farmacia PBM y Atención Médica (Optum)",
    pais: "United States",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-04-15",
    etiquetaFecha: "Abr 2026",
    tieneActualizacion: false,
    notaActualizacion: null,
    precioReferenciaInformeUsd: 307.0,

    metodoPrincipal: "DCF (Flujos Normalizados) + RTP + Bandas Geraldine Weiss",
    tasaDescuentoPct: 8.4,
    crecimientoTerminalPct: 2.0,
    fairValueConservadorUsd: 361.0,
    fairValueBaseUsd: 433.5,
    fairValueRangoMinUsd: 412.0,
    fairValueRangoMaxUsd: 455.0,
    fairValueOptimistaUsd: 515.0,
    fairValueMorningstarUsd: 427.0,
    consensoAnalistasUsd: null,

    rtp5yPrecioInformePct: 16.94,
    rtp10yPrecioInformePct: 10.84,
    rtp5yPrecioObjetivoPct: 16.94,
    rtp10yPrecioObjetivoPct: 10.84,
    dobleCheckPrecioInforme: 4,
    dobleCheckPrecioObjetivo: 4,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "Geraldine Weiss: yield actual de 2,85% está +74% por encima de su promedio histórico (1,64%; techo máximo 3,67% en USD 237,77)",
    dividendYieldInformePct: 2.85,

    veredictoInforme: "COMPRA_ESCALONADA",
    veredictoResumen:
      "Compra escalonada activada en USD 307 (-49% desde máximos; Doble Check 4/4 con +29% MoS frente a FV Normal USD 412–455 y Morningstar USD 427): convicción Standard (4%–7%) por investigaciones federales DOJ.",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 307.0,
    tramosEntradaUsd: [307.0, 298.0, 289.0, 280.0, 272.0],
    intervaloTramosPct: 3,
    precioPromedioProtocoloUsd: 289.2,
    estrategiaSalida:
      "Combinado (Convicción Standard, 4–7%): vender si supera >30% el FV Normal (~USD 563) con alternativa superior, o salida total ante condena penal / desintegración vertical forzada entre UHC y Optum.",
    precioSalidaReferenciaUsd: 563.0,

    moat: "NARROW",
    fuentesMoat: [
      "Integración vertical única entre el mayor seguro médico privado (28,7% Medicare Advantage) y el mayor empleador médico (Optum)",
      "Escala irreemplazable de Optum Insight (software en 80% de hospitales de EE.UU.) y Optum Rx (1.660M de recetas/año)",
      "Ventajas de costo y efectos de red que históricamente entregaron ROIC del 15,9% frente a WACC de 8,4%",
    ],
    incertidumbre: "HIGH",
    conviccion: "STANDARD",
    clasificacionRgg: "Líder Salud Value Contrarian (Riesgo Regulatorio DOJ)",
    pesoSugeridoMinPct: 4,
    pesoSugeridoMaxPct: 7,
    beta: 0.96,

    sintesisTesis:
      "UnitedHealth cayó 49% desde su máximo por cargos de reestructuración en 2025, alza del Medical Care Ratio al 89,1% e investigaciones civiles y penales del DOJ en Medicare Advantage. Con ~90% de repricing ya completado para 2026 y suba del +2,5% confirmada por CMS en tasas 2027, el negocio vuelve a normalizar y ofrece +29% de margen de seguridad (Doble Check 4/4) con peso contenido al 4–7%.",
    puntosFuertesBull: [
      "Convergencia sólida de valoración: FV Base USD 433,50 (+29% MoS), Morningstar USD 427 (+28%) y hasta el Conservador (USD 361) da +15% de margen.",
      "RTP CEDEAR normal supera el corte en ambos horizontes (16,94% a 5 años y 10,84% a 10 años; 18,8% / 12,5% neto en tabla base).",
      "Múltiplos en mínimos decenales (P/S 0,62x vs. ~1,2x media) y yield de 2,85% (+74% sobre promedio histórico; dividendo USD 8,84 con 16 años de subas).",
      "CMS confirmó suba del 2,5% en tarifas Medicare Advantage 2027, reduciendo la presión de márgenes de corto plazo.",
    ],
    riesgosClaveBear: [
      "Doble investigación federal activa del DOJ (civil por risk adjustments y penal en Medicare) con posible clawback estimado en hasta USD 20.000M.",
      "Presión bipartidaria de reforma sobre PBMs (Optum Rx / spread pricing) y dependencia del 77% de ingresos en programas federales.",
      "Goodwill elevado (USD 110.500M, 36% del activo) y recorte temporal de recompras a ~USD 3.000M en 2026 para proteger balance.",
    ],
    alertasContables:
      "El año FY2025 incluyó USD 2.800M en cargos puntuales de reestructuración/ciberataque Q4, comprimiendo el ROIC y elevando deuda/EBITDA transitoriamente a 3,57x. Además, el Altman Z (2,27–2,88) no es representativo para aseguradoras obligadas a mantener reservas e inversiones técnicas.",
    cuandoNoComprar: [
      "Fallo o legislación que fuerce la desintegración vertical obligatoria entre el seguro UHC y los servicios de Optum.",
      "Cargos criminales formales o condenas penales confirmadas del DOJ con multas que comprometan el balance.",
      "Falta de normalización del Medical Care Ratio por debajo del 87–88% pese al repricing 2026.",
    ],
    triggersMonitoreo: [
      "Avances de las investigaciones del Departamento de Justicia (DOJ) y eventual negociación de acuerdos.",
      "Normalización trimestral de márgenes y Medical Care Ratio desde el Q1 2026.",
      "Avance de proyectos legislativos federales sobre transparencia o restricción de PBMs (Optum Rx).",
    ],
  },
  {
    tickerUsa: "VST",
    tickerCedear: "VST",
    ratioCedear: 26,
    nombre: "Vistra Corp.",
    sector: "Energía & Utilities",
    industria: "Generación Eléctrica No Reguladora (Gas, Nuclear, Solar) y Retail",
    pais: "United States",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-10-02",
    etiquetaFecha: "Oct 2026",
    tieneActualizacion: false,
    notaActualizacion: null,
    precioReferenciaInformeUsd: 140.02,

    metodoPrincipal: "DCF (Descuento de Flujos con WACC Ponderado por Negocio 9%)",
    tasaDescuentoPct: 9.0,
    crecimientoTerminalPct: 2.0,
    fairValueConservadorUsd: 48.0,
    fairValueBaseUsd: 92.0,
    fairValueRangoMinUsd: 87.0,
    fairValueRangoMaxUsd: 96.0,
    fairValueOptimistaUsd: 137.0,
    fairValueMorningstarUsd: 106.0,
    consensoAnalistasUsd: null,

    rtp5yPrecioInformePct: 1.5,
    rtp10yPrecioInformePct: 3.3,
    rtp5yPrecioObjetivoPct: 15.3,
    rtp10yPrecioObjetivoPct: 10.1,
    dobleCheckPrecioInforme: 0,
    dobleCheckPrecioObjetivo: 4,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "EV/EBITDA (10,1x actual vs. 8,7x media histórica y 7,1x en USD 74; sustituye Geraldine Weiss por foco total en recompras)",
    dividendYieldInformePct: 0.66,

    veredictoInforme: "WATCHLIST_ESPERAR",
    veredictoResumen:
      "NO COMPRA / WATCHLIST a USD 140,02 (0/4 Doble Check; MoS -53%): ni el escenario Optimista (USD 137) justifica el precio actual. Convicción Low (1%–3%, sin moat); esperar USD 74 o menos con salida Graham en USD 92.",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 74.0,
    tramosEntradaUsd: [74.0, 70.3, 66.8, 63.5, 60.3],
    intervaloTramosPct: 5,
    precioPromedioProtocoloUsd: 67.0,
    estrategiaSalida:
      "Graham (Convicción Low, 1%–3%): no es holding de largo plazo; vender al alcanzar su Fair Value Base (USD 87–96; referencia USD 92).",
    precioSalidaReferenciaUsd: 92.0,

    moat: "NONE",
    fuentesMoat: [
      "Sin ventaja competitiva durable (Morningstar: No Moat; los márgenes dependen de precios mayoristas de electricidad, gas y regulación)",
      "Estabilidad táctica 2026–2028 por coberturas de precios y contratos de capacidad PJM asegurados hasta mayo de 2029",
      "Marca retail sólida en Texas (TXU Energy), aunque sujeta a competencia en mercados eléctricos desregulados",
    ],
    incertidumbre: "HIGH",
    conviccion: "LOW",
    clasificacionRgg: "Generadora Cíclica IA (Sobrevalorada / Sin Moat)",
    pesoSugeridoMinPct: 1,
    pesoSugeridoMaxPct: 3,
    beta: 1.28,

    sintesisTesis:
      "Vistra tiene alta visibilidad de EBITDA hasta 2028 (~USD 7.400–7.800M guiados por coberturas y contratos en PJM/Meta/Amazon), pero sigue siendo un generador eléctrico no regulado sin moat (ROIC superó el WACC en solo 4 de los últimos 11 períodos). A USD 140 el mercado ya descuenta contratos de data centers aún inexistentes; solo USD 74 o menos cumple 4/4 con margen para convicción Low.",
    puntosFuertesBull: [
      "Cerca del 50% del flujo está cubierto y capacidad PJM vendida hasta mayo 2029 (~USD 1.300M/año), suavizando la volatilidad hasta 2028.",
      "Contratos nucleares de 20 años con Meta y Amazon más adquisición pendiente de Cogentrix (~USD 3/acc extra en Morningstar).",
      "Recompras activas (~USD 1.000M/año planeados) y grado de inversión con meta de apalancamiento 2,3x Deuda Neta/EBITDA en fin 2027.",
    ],
    riesgosClaveBear: [
      "Sobrevaloración severa a USD 140: MoS de -53% sobre FV Base (USD 92), RTP de solo 1,5%–3,3% anual y EV/EBITDA arriba de media histórica.",
      "Sin moat económico: después de 2029 vencen los techos actuales de PJM quedando expuesta a precios futuros débiles en Texas y reformas regulatorias.",
      "Deuda de ~USD 20.500M más preferidas (USD 2.476M) crea riesgo elevado si el EBITDA cae junto con el precio de la energía.",
    ],
    alertasContables:
      "Las utilidades GAAP incluyen resultados no realizados de coberturas derivadas que distorsionan fuertemente el resultado trimestral, y el ROE (43%) está inflado por recompras previas; la métrica limpia es el ROCE (11,9%) vs. WACC (9,0%) con deuda neta + preferidas restadas en el puente.",
    cuandoNoComprar: [
      "No comprar por encima de USD 74: el precio actual de USD 140 descuenta tasas propias de utility regulada (WACC implícito 7,4%).",
      "Caída de precios mayoristas de energía/capacidad post-2029 o auditorías en Texas que frenen la demanda de data centers.",
      "Desborde de apalancamiento por encima de 3x EBITDA sin respaldo de contratos a largo plazo.",
    ],
    triggersMonitoreo: [
      "Resultados de subastas de capacidad PJM post-2029 y precios forwards en Texas (ERCOT).",
      "Auditoría de pedidos de conexión de data centers en Texas y cierre de compra de Cogentrix.",
      "Nuevos contratos PPA nucleares de largo plazo vs. supuestos ya descontados en precio.",
    ],
  },
  {
    tickerUsa: "ZTS",
    tickerCedear: null,
    ratioCedear: null,
    nombre: "Zoetis Inc.",
    sector: "Salud & Farmacéuticas",
    industria: "Salud Animal Global (Medicamentos, Vacunas y Diagnósticos Veterinarios)",
    pais: "United States",
    perfilValuacion: "OPERATIVA",

    fechaInforme: "2026-05-07",
    etiquetaFecha: "May 2026",
    tieneActualizacion: false,
    notaActualizacion: null,
    precioReferenciaInformeUsd: 88.64,

    metodoPrincipal: "DCF (Flujos Descontados Conservadores, Margen Neto 24%)",
    tasaDescuentoPct: 8.0,
    crecimientoTerminalPct: 2.0,
    fairValueConservadorUsd: 70.88,
    fairValueBaseUsd: 83.29,
    fairValueRangoMinUsd: 79.0,
    fairValueRangoMaxUsd: 87.0,
    fairValueOptimistaUsd: 96.54,
    fairValueMorningstarUsd: 158.0,
    consensoAnalistasUsd: null,

    rtp5yPrecioInformePct: 13.53,
    rtp10yPrecioInformePct: 10.06,
    rtp5yPrecioObjetivoPct: 13.53,
    rtp10yPrecioObjetivoPct: 10.06,
    dobleCheckPrecioInforme: 3,
    dobleCheckPrecioObjetivo: 3,
    dobleCheckTotal: 4,
    metodoCuartaCondicion:
      "Geraldine Weiss: dividend yield de 2,39% (dividendo USD 2,12 en 2026) en máximo histórico tras caer la acción desde +USD 200",
    dividendYieldInformePct: 2.39,

    veredictoInforme: "COMPRA_ESCALONADA",
    veredictoResumen:
      "Compra escalonada en USD 88,64 (Convicción Standard 3%–7%): cotiza con PER mínimo de 10 años (14,7x), yield récord, RTP CEDEAR >10% (10,06% a 10a) y descuento masivo frente a Morningstar (USD 158).",
    precioZonaRevisionUsd: null,
    precioObjetivoEntradaUsd: 88.64,
    tramosEntradaUsd: [88.64, 85.98, 83.4, 80.9, 78.47],
    intervaloTramosPct: 3,
    precioPromedioProtocoloUsd: 83.48,
    estrategiaSalida:
      "Combinado (Convicción Standard, 3%–7%): vender si supera >30% el FV Base (~USD 108,28) y existe alternativa superior, o ante pérdida sostenida del moat/ROIC por presión competitiva.",
    precioSalidaReferenciaUsd: 108.28,

    moat: "WIDE",
    fuentesMoat: [
      "Liderazgo global inigualable en salud de animales de compañía (70% ingresos) sin intermediarios de seguros/PBMs que presionen precios",
      "Fidelidad veterinaria y cartera de patentes biológicas y terapias monoclonales difíciles de replicar",
      "ROIC sostenido del 28,1% TTM (promedio decenal 25,5%, >3x su WACC del 8,0%) y asignación de capital Exemplary",
    ],
    incertidumbre: "MEDIUM",
    conviccion: "STANDARD",
    clasificacionRgg: "Líder Salud Animal Wide Moat (Activa Standard)",
    pesoSugeridoMinPct: 3,
    pesoSugeridoMaxPct: 7,
    beta: 0.9,

    sintesisTesis:
      "Zoetis cayó a múltiplos nunca vistos en una década (14,7x P/E) por la desaceleración guiada del Q1 2026 y presión competitiva puntual, pese a operar en un nicho de enorme pricing power sin aseguradoras ni PBMs y con ROIC del 28%. Aun con un DCF deliberadamente prudente (FV Base USD 83,29 vs. Morningstar USD 158), ya supera el 10% anual de RTP y activa compra escalonada Standard.",
    puntosFuertesBull: [
      "Divergencia masiva de upside: nuestra valuación Base prudente (USD 83,29, 24% margen) casi empata el precio, mientras Morningstar vale USD 158 (+78% upside).",
      "RTP neto supera 10% a 5 y 10 años desde el primer tramo (13,53% y 10,06% CEDEAR / 14,06% y 10,53% USD directo).",
      "Recompras oportunistas aceleradas (USD 3.246M en FY25; USD 2.400M autorizados equivalentes a ~6% adicional del float) + dividendo +6% en 2026.",
    ],
    riesgosClaveBear: [
      "Convicción Standard (en lugar de High) por dependencia estructural de la industria farmacéutica de renovar patentes frente a genéricos.",
      "Presión competitiva creciente de rivales en parasitarios y dermatología, más sensibilidad al gasto veterinario del consumidor en Q1 2026.",
      "Morningstar mantiene su Fair Value de USD 158 bajo revisión por incertidumbre de corto plazo (aunque ratificó explícitamente el Wide Moat).",
    ],
    alertasContables:
      "Presenta USD 10.685M de acciones en tesorería fruto de recompras sostenidas (-10,7% share count en 10 años), y el instrumento cotiza en bolsa estadounidense directa (ACCION_US, sin CEDEAR listado actualmente en BYMA).",
    cuandoNoComprar: [
      "Erosión comprobada y duradera de cuotas en Companion Animal o compresión de ROIC acercándose al WACC.",
      "Retrasos o fracasos clínicos en el pipeline de terapias monoclonales de cardiología, oncología y nefrología.",
      "Cierre inesperado de la divergencia por revisión drástica a la baja en la capacidad de crecimiento orgánico (<2%).",
    ],
    triggersMonitoreo: [
      "Estabilización de volúmenes y crecimiento orgánico en Companion Animal (guía 2%–5%) durante 2026.",
      "Velocidad de ejecución de los USD 2.400M en recompras autorizadas a múltiplos bajos.",
      "Revisión definitiva del Fair Value de Morningstar y lanzamientos del pipeline monoclonal.",
    ],
  },
];
