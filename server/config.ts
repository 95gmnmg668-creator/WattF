import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

/** Local data: configuration, tokens, settings and history. Never committed. */
export const DATA_DIR = process.env.WATTF_DATA ?? join(import.meta.dirname, '..', 'data');

/** The middle of the Netherlands. Set your own location in data/config.json. */
export const DEFAULT_PLACE = { lat: 52.1, lon: 5.2 };

const host = z.string().min(1);
const link = z.discriminatedUnion('type', [
  z.object({ type: z.literal('homewizard'), host, token: z.string().optional() }),
  z.object({ type: z.literal('solaredge'), host, port: z.number().default(1502), unit: z.number().default(1) }),
  z.object({ type: z.literal('solaredge-cloud'), clientId: z.string(), clientSecret: z.string(), /** Number of the installation at SolarEdge. */ site: z.string(), base: z.string().default('https://monitoringapi.solaredge.com/v2'), connect: z.string().default('https://connect.solaredge.com') }),
  z.object({ type: z.literal('hue'), host, key: z.string(), rooms: z.array(z.string()).optional(), /** Someone may switch lamps on the screen. Off unless someone turns it on. */ control: z.boolean().default(false) }),
  z.object({ type: z.literal('homeconnect'), clientId: z.string(), clientSecret: z.string().optional(), appliance: z.string().default('Dishwasher'), base: z.string().default('https://api.home-connect.com'), /** WattF may start it by itself. Off unless someone turns it on. */ control: z.boolean().default(false), /** Someone may start it on the screen. Off unless someone turns it on. */ button: z.boolean().default(false) }),
  z.object({ type: z.literal('daikin'), host }),
  z.object({ type: z.literal('onecta'), part: z.enum(['tank', 'home', 'airco']).default('tank'), /** Which air conditioner. */ gateway: z.string().optional(), clientId: z.string(), clientSecret: z.string(), base: z.string().default('https://api.onecta.daikineurope.com'), login: z.string().default('https://idp.onecta.daikineurope.com/v1/oidc') }),
  z.object({ type: z.literal('webos'), host, port: z.number().optional(), secure: z.boolean().optional(), /** Someone may switch it off on the screen. Off unless someone turns it on. */ control: z.boolean().default(false) }),
  z.object({ type: z.literal('playstation'), host, port: z.number().default(9302) }),
  z.object({ type: z.literal('huesync'), host, token: z.string() }),
  z.object({
    type: z.literal('homeassistant'), url: z.string(), token: z.string(),
    entities: z.object({ state: z.string(), power: z.string(), temperature: z.string(), target: z.string(), importKwh: z.string(), exportKwh: z.string() }).partial()
  })
]);
export type Link = z.infer<typeof link>;

const kind = z.enum(['grid', 'solar', 'heatpump', 'boiler', 'airco', 'dishwasher', 'washer', 'dryer', 'lights', 'tv', 'oldtv', 'mediaplayer', 'syncbox', 'console', 'computer', 'laptop', 'airfryer', 'oven', 'other']);

const device = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/), kind, name: z.string(),
  link: link.optional(),
  /** Watts to assume when a device reports that it is on or in standby, but not how much it uses. */
  typical: z.object({ on: z.number(), standby: z.number() }).optional(),
  /** One run: energy and duration, used for advice. */
  run: z.object({ kwh: z.number().positive(), hours: z.number().positive() }).optional(),
  /** Size of a boiler. */
  litres: z.number().positive().optional()
});
export type DeviceConfig = z.infer<typeof device>;

const schema = z.object({
  location: z.object({ lat: z.number(), lon: z.number() }).default(DEFAULT_PLACE),
  /** Peak power of the solar panels, for the production forecast. */
  solarKwp: z.number().min(0).default(0),
  devices: z.array(device)
}).refine((c) => new Set(c.devices.map((d) => d.id)).size === c.devices.length, 'elk apparaat heeft een eigen id nodig');
export type Config = z.infer<typeof schema>;

export const parseConfig = (raw: unknown): Config => schema.parse(raw);

/** null when there is no configuration: WattF then runs on the simulated home. */
export function loadConfig(dir = DATA_DIR): Config | null {
  let text: string;
  try {
    text = readFileSync(join(dir, 'config.json'), 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
  const result = schema.safeParse(JSON.parse(text));
  if (!result.success) throw new Error(`data/config.json klopt niet:\n${z.prettifyError(result.error)}`);
  return result.data;
}
