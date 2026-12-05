/** Open-Meteo's WMO weather codes in plain words. */
export function weatherWords(code: number): string {
  if (code === 0) return "clear skies";
  if (code <= 2) return "partly cloudy";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "foggy";
  if (code >= 51 && code <= 57) return "drizzle";
  if ((code >= 61 && code <= 65) || (code >= 80 && code <= 82)) return code === 61 || code === 80 ? "light rain" : "rain";
  if (code === 66 || code === 67) return "freezing rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95 && code <= 99) return "thunderstorms";
  return "";
}

/** "9° · light rain" from Open-Meteo's current block, or null. */
export function weatherLine(j: unknown): string | null {
  const cur = (j as { current?: { temperature_2m?: unknown; weather_code?: unknown } } | null)?.current;
  const t = cur?.temperature_2m;
  if (typeof t !== "number" || !Number.isFinite(t)) return null;
  const words = weatherWords(Number(cur?.weather_code));
  return `${Math.round(t)}°${words ? ` · ${words}` : ""}`;
}
