import { z } from 'zod';
import type { Place } from '../../shared/places.ts';
import { HOUR } from '../../shared/time.ts';
import type { WeatherHour } from '../../shared/types.ts';
import { getJson } from './http.ts';

const numbers = z.array(z.number().nullable());
const schema = z.object({
  hourly: z.object({ time: z.array(z.number()), temperature_2m: numbers, shortwave_radiation: numbers, wind_speed_10m: numbers, weather_code: numbers, is_day: numbers, cloud_cover_low: numbers.optional(), cloud_cover_mid: numbers.optional(), cloud_cover_high: numbers.optional(), precipitation: numbers.optional(), wind_gusts_10m: numbers.optional(), visibility: numbers.optional(), relative_humidity_2m: numbers.optional() })
});

/** Part of the sky that looks covered, from the cover in percent per layer. The sun shines through high, thin cloud. */
export function coverFrom(low?: number | null, mid?: number | null, high?: number | null): number | undefined {
  if (low == null || mid == null || high == null) return undefined;
  return 1 - (1 - low / 100) * (1 - mid / 100) * (1 - (0.4 * high) / 100);
}

/** Sine of the height of the sun above the horizon. */
function sunHeight(ms: number, { lat, lon }: Place): number {
  const rad = Math.PI / 180, date = new Date(ms), day = (ms - Date.UTC(date.getUTCFullYear(), 0, 1)) / (24 * HOUR), b = 2 * Math.PI * (day - 80) / 364;
  const tilt = -23.44 * rad * Math.cos(2 * Math.PI * (day + 11) / 365), minutes = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  const turn = ((ms % (24 * HOUR)) / HOUR + lon / 15 + minutes / 60 - 12) * 15 * rad;
  return Math.sin(lat * rad) * Math.sin(tilt) + Math.cos(lat * rad) * Math.cos(tilt) * Math.cos(turn);
}

/**
 * Light cloud can cover the whole sky while the sun still shines through. When more sunlight gets through than the
 * cover suggests, the sky counts as less covered. Radiation of a clear sky after Haurwitz, cloud after Kasten and Czeplak.
 */
export function letSunThrough(weather: WeatherHour[], place: Place): WeatherHour[] {
  return weather.map((w, i) => {
    // the radiation of an hour is given at its end
    const next = weather[i + 1];
    if (w.cover == null || next?.start !== w.start + HOUR) return w;
    const clear = [5, 15, 25, 35, 45, 55].reduce((sum, minute) => {
      const height = sunHeight(w.start + minute * 60_000, place);
      return sum + (height > 0 ? 1098 * height * Math.exp(-0.057 / height) : 0) / 6;
    }, 0);
    // around sunrise and sunset there is too little light to tell
    if (clear < 60) return w;
    const missing = Math.max(0, 1 - next.radiation / clear);
    return { ...w, cover: Math.min(w.cover, (missing / 0.75) ** (1 / 3.4)) };
  });
}

const falls = (code: number | null | undefined) => code != null && code >= 51;

/**
 * Rain and snow, also in the weather code, and gusts are given at the end of the hour in which they fall.
 * Clouds and fog are given at its start.
 */
export function codeOf(atStart: number, atEnd: number | null | undefined): number {
  if (falls(atEnd)) return atEnd!;
  return falls(atStart) ? 3 : atStart;
}

const thunderSchema = z.object({ hourly: z.object({ time: z.array(z.number()), weather_code: numbers }) });

/**
 * The hours with thunder, by the German model ICON through Open-Meteo.com, CC BY 4.0. The model of the KNMI that the
 * rest of the weather comes from never gives thunder.
 */
export async function fetchThunder(place: Place): Promise<number[]> {
  const query = new URLSearchParams({ latitude: String(place.lat), longitude: String(place.lon), hourly: 'weather_code', models: 'icon_seamless', forecast_days: '3', timeformat: 'unixtime', timezone: 'UTC' });
  const { hourly } = thunderSchema.parse(await getJson(`https://api.open-meteo.com/v1/forecast?${query}`));
  return thunderFrom(hourly.time, hourly.weather_code);
}

/** Like rain, thunder is given at the end of its hour. */
export const thunderFrom = (time: number[], codes: (number | null)[]): number[] => time.flatMap((t, i) => ((codes[i + 1] ?? 0) >= 95 ? [t * 1000] : []));

/** Weather by Open-Meteo.com, CC BY 4.0. Includes past days, used to estimate prices. */
export async function fetchWeather(place: Place): Promise<WeatherHour[]> {
  const query = new URLSearchParams({
    latitude: String(place.lat), longitude: String(place.lon), hourly: 'temperature_2m,shortwave_radiation,wind_speed_10m,weather_code,is_day,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation,wind_gusts_10m,visibility,relative_humidity_2m',
    past_days: '14', forecast_days: '4', timeformat: 'unixtime', timezone: 'UTC'
  });
  const { hourly } = schema.parse(await getJson(`https://api.open-meteo.com/v1/forecast?${query}`));
  const weather = hourly.time.flatMap((t, i): WeatherHour[] => {
    const temperature = hourly.temperature_2m[i], radiation = hourly.shortwave_radiation[i], wind = hourly.wind_speed_10m[i], code = hourly.weather_code[i];
    if (temperature == null || radiation == null || wind == null || code == null) return [];
    const cover = coverFrom(hourly.cloud_cover_low?.[i], hourly.cloud_cover_mid?.[i], hourly.cloud_cover_high?.[i]);
    const rain = hourly.precipitation?.[i + 1], gusts = hourly.wind_gusts_10m?.[i + 1], sight = hourly.visibility?.[i], humidity = hourly.relative_humidity_2m?.[i];
    return [{ start: t * 1000, temperature, radiation, wind, code: codeOf(code, hourly.weather_code[i + 1]), isDay: hourly.is_day[i] === 1, ...(cover != null && { cover }), ...(rain != null && { rain }), ...(gusts != null && { gusts }), ...(sight != null && { sight }), ...(humidity != null && { humidity }) }];
  });
  return letSunThrough(weather, place);
}
