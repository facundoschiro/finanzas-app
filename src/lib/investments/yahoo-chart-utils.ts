export interface YahooDailyChangeParams {
  price: number | null;
  previousClose?: number | null;
  chartPreviousClose?: number | null;
  isOneDayRange?: boolean;
  dailyCloses?: Array<number | null | undefined>;
}

function isPositiveFinite(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Calcula la variación diaria (%) desde una respuesta de Yahoo Chart v8.
 * En `range=5d`, Yahoo omite `meta.previousClose` y deja en `chartPreviousClose`
 * el cierre de hace 5 ruedas; por eso `chartPreviousClose` solo es válido con `range=1d`.
 */
export function computeYahooDailyChangePct(
  params: YahooDailyChangeParams
): number | null {
  if (!isPositiveFinite(params.price)) return null;

  let prev: number | null = null;
  if (isPositiveFinite(params.previousClose)) {
    prev = params.previousClose;
  } else if (
    params.isOneDayRange === true &&
    isPositiveFinite(params.chartPreviousClose)
  ) {
    prev = params.chartPreviousClose;
  } else if (!params.isOneDayRange && params.dailyCloses) {
    const validCloses = params.dailyCloses.filter(isPositiveFinite);
    if (validCloses.length >= 2) {
      prev = validCloses[validCloses.length - 2];
    }
  }

  if (!isPositiveFinite(prev)) return null;
  return Math.round(((params.price - prev) / prev) * 100 * 100) / 100;
}
