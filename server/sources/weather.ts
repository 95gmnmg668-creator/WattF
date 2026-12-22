import { z } from 'zod';
import type { WeatherHour } from '../../shared/types.ts';
import { getJson } from './http.ts';

const numbers = z.array(z.number().nullable());
const schema = z.object({
  hourly: z.object({ time: z.array(z.number()), temperature_2m: numbers, shortwave_radiation: numbers, wind_speed_10m: numbers, weather_code: numbers, is_day: numbers, cloud_cover_low: numbers.optional(), cloud_cover_mid: numbers.optional(), cloud_cover_high: numbers.optional() })
});

/** Part of the sky that looks covered, from the cover in percent per layer. The sun shines through high, thin cloud. */
export function coverFrom(low?: number | null, mid?: number | null, high?: number | null): number | undefined {
  if (low == null || mid == null || high == null) return undefined;
  return 1 - (1 - low / 100) * (1 - mid / 100) * (1 - (0.4 * high) / 100);
}

/** Weather by Open-Meteo.com, CC BY 4.0. Includes past days, used to estimate prices. */
export async function fetchWeather(place: { lat: number; lon: number }): Promise<WeatherHour[]> {
  const query = new URLSearchParams({
    latitude: String(place.lat), longitude: String(place.lon), hourly: 'temperature_2m,shortwave_radiation,wind_speed_10m,weather_code,is_day,cloud_cover_low,cloud_cover_mid,cloud_cover_high',
    past_days: '14', forecast_days: '3', timeformat: 'unixtime', timezone: 'UTC'
  });
  const { hourly } = schema.parse(await getJson(`https://api.open-meteo.com/v1/forecast?${query}`));
  return hourly.time.flatMap((t, i) => {
    const temperature = hourly.temperature_2m[i], radiation = hourly.shortwave_radiation[i], wind = hourly.wind_speed_10m[i], code = hourly.weather_code[i];
    if (temperature == null || radiation == null || wind == null || code == null) return [];
    const cover = coverFrom(hourly.cloud_cover_low?.[i], hourly.cloud_cover_mid?.[i], hourly.cloud_cover_high?.[i]);
    return [{ start: t * 1000, temperature, radiation, wind, code, isDay: hourly.is_day[i] === 1, ...(cover != null && { cover }) }];
  });
}
