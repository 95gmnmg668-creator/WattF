import { complain, tell } from './complain.ts';
import type { Place } from '../shared/places.ts';
import { HOUR, localDate, localHour, nextLocalHour, startOfDay } from '../shared/time.ts';
import { applyContract, energyTax, findContract, isNetting, yearOf, type MarketSlot } from '../shared/tariff.ts';
import { estimatePrices } from '../shared/estimate.ts';
import { boilerLoad } from '../shared/boiler.ts';
import { boostOptions, boostQuestion, RAISE } from '../shared/boost.ts';
import { showerTip } from '../shared/shower.ts';
import { isOutsideRoom, placed } from '../shared/lights.ts';
import { weatherNotes } from '../shared/outside.ts';
import { rainNow, STEP } from '../shared/rain.ts';
import { jacketOf } from '../shared/jacket.ts';
import { clockChangeOf } from '../shared/clockchange.ts';
import { coldTip, frostTip, laundryTip, leaveTip, sunTip, windowsTip, type SkyTip } from '../shared/skytips.ts';
import { reminders } from '../shared/agenda.ts';
import { exampleAgenda, PEOPLE } from './sim/agenda.ts';
import { exampleBins } from './sim/bins.ts';
import { exampleTrips } from './sim/trips.ts';
import { BAND, endOf, planHeating, shiftAt } from '../shared/heating.ts';
import { costOf, makePlan, slotAt, type Forecast } from '../shared/plan.ts';
import { comparable, heatYear, monthAfter } from '../shared/heatyear.ts';
import type { Background, BoostOption, BoostState, Device, Dishes, HeatYear, HeatingShift, HeatingTip, Kind, LightNote, Load, Money, Plan, PriceSlot, RainStep, Recap, Saved, SourceStatus, State, Version, WeatherHour } from '../shared/types.ts';
import { compareOf, recapOf, type Passed } from '../shared/recap.ts';
import { answer, type Order, type Previous, type Reply } from '../shared/voice/answer.ts';
import type { Config } from './config.ts';
import { QUARTER, type History } from './history.ts';
import type { BoostRunner } from './control/boost.ts';
import type { HeatingRunner } from './control/heating.ts';
import type { Cheaper, StartButton } from './control/button.ts';
import type { Moment } from './control/dishwasher.ts';
import type { HueLamps } from './control/hue.ts';
import type { OnectaControl } from './control/onecta.ts';
import type { CommandLog } from './control/log.ts';
import type { Television } from './control/webos.ts';
import { BinBox } from './bins.ts';
import { PointBox } from './points.ts';
import { TaskBox } from './tasks.ts';
import { TripBox } from './trips.ts';
import type { Backup } from './backup.ts';
import type { CalendarBox } from './calendar.ts';
import type { FinishWatch } from './finish.ts';
import type { Hub } from './hub.ts';
import type { Logbook } from './logbook.ts';
import type { Months } from './months.ts';
import type { OwnBox } from './own.ts';
import type { Recogniser } from './recogniser.ts';
import type { Savings } from './savings.ts';
import type { SettingsStore } from './settings.ts';
import { EXAMPLES, PERFORMANCE, exampleMarket, exampleMidnight, exampleSun, exampleWeather, heating, houseAt, typicalUse, type HouseState } from './sim/house.ts';
import { exampleHeatYear } from './sim/heatyear.ts';
import { imaginedYesterday } from './sim/yesterday.ts';
import type { PriceResult } from './sources/prices.ts';
import { findPlace } from './towns.ts';
import type { Usage } from './usage.ts';

/** One run of an appliance. Typical amounts; set your own in data/config.json. */
const RUNS: Partial<Record<Kind, { kwh: number; hours: number }>> = {
  washer: { kwh: 0.9, hours: 2 }, dishwasher: { kwh: 1, hours: 2 }, dryer: { kwh: 1.8, hours: 2 }
};
const LIGHTS_TOO_LONG = 6;
/** Someone has hung out the laundry, or done something else with it, this long after the washing machine was done. */
const LAUNDRY_WAITS = 3 * HOUR;
/** Assumed for a room that is switched on in the imagined household. */
const LAMP_WATTS = 36;
/** How long the outcome of a boost stays on the screen. */
const OVER = 12 * HOUR;
/** The imagined household loads its dishwasher after dinner and waits for the tip on two days out of three. */
const AFTER_DINNER = 18, EARLIER_DAYS = ['gewoon', 'zon', 'regen', 'gewoon', 'mist', 'gewoon', 'zon'];
/** How often to ask for the rain per five minutes, and how long an answer holds. */
const RAIN_EVERY = 5 * 60_000, RAIN_LASTS = 20 * 60_000;
/** Hours that stay visible after they have passed. */
const LOOK_BACK = 3;

/** How long the screen waits at the start for prices and weather. A price source that hangs is given up after 6 seconds, and the others then still count. */
const PATIENCE = 8000;

type Source = 'prices' | 'weather' | 'rain';
export interface Sources { market(from: number, to: number): Promise<PriceResult>; weather(place: Place): Promise<WeatherHour[]>; /** The hours with thunder. */ thunder?(place: Place): Promise<number[]>; /** Rain per five minutes. */ rain?(place: Place, now: number): Promise<RainStep[]>; /** Average temperature of each day in a past month. */ month?(place: Place, month: string): Promise<number[]> }

export class Engine {
  readonly demo: { day: string | null; hour: number | null } | null;
  readonly settings: SettingsStore;
  hub!: Hub;
  private config!: Config;
  private sources: Sources;
  private history: History | null;
  private market: MarketSlot[] = [];
  private weather: WeatherHour[] = [];
  private status: Record<Source, SourceStatus> = {
    prices: { id: 'prices', name: 'Stroomprijzen', ok: false, at: null, detail: 'Nog niet opgehaald' },
    weather: { id: 'weather', name: 'Weer', ok: false, at: null, detail: 'Nog niet opgehaald' },
    rain: { id: 'rain', name: 'Regen per 5 minuten', ok: false, at: null, detail: 'Nog niet opgehaald' }
  };
  private timer: NodeJS.Timeout | undefined;
  private tried = { prices: 0, weather: 0, rain: 0 };
  private rain: RainStep[] = [];
  /** The last run of the washing machine. `end` is an estimate unless `sure`. */
  private washed: { since: number; end: number; sure: boolean } | null = null;
  /** The town the last weather was asked for. */
  private weatherFrom: string | null | undefined;
  private clock: () => number;
  private shownAt = 0;
  /** What someone said to the question about the heating in the imagined household, and until when that holds. */
  private answer: { tip: HeatingTip; yes: boolean; from: number; until: number } | null = null;
  /** What someone switched in the imagined household, until the next morning. */
  private orders: (Order & { from: number; until: number })[] = [];
  private savings: Savings;
  /** Lamps that someone may switch on the screen, by device. Empty unless someone turned that on. */
  readonly lamps = new Map<string, HueLamps>();
  /** Daikin devices that someone can operate on the screen, once the setting for that is on. */
  readonly climate = new Map<string, OnectaControl>();
  /** The same for televisions that someone may switch off. */
  readonly tvs = new Map<string, Television>();
  /** Start buttons on the screen, by device. Empty unless someone turned that on. */
  readonly starts = new Map<string, StartButton>();
  private operated = new Set<string>();
  private commands: CommandLog | null = null;
  /** The dishwasher tip that is on the screen: what starting would have cost when it first appeared, and what it costs now. */
  private waiting: { from: number; first: number; at: number; last: number; seen: number } | null = null;
  private imagined: { key: string; month: number; since: number } | null = null;
  /** Learns and recognises appliances in the readings of the meter. Not in the imagined household. */
  recogniser: Recogniser | null = null;
  /** The appliances that someone added by name. null where nothing can be added. */
  own: OwnBox | null = null;
  /** What each device did, for looking back. Not in the imagined household. */
  usage: Usage | null = null;
  /** What Daikin told about each month. Only with readings of your own. */
  months: Months | null = null;
  /** Outside temperatures of the two months that are compared. */
  private seasons: { key: string; tried: number; days: number[]; daysBefore: number[] } | null = null;
  private lookedBack: { key: string; recap: Omit<Recap, 'compared'> | null; yesterday: Passed[]; price: (at: number) => PriceSlot | undefined } | null = null;
  /** Heats the water once at a moment that someone chose. Not in the imagined household. */
  boost: BoostRunner | null = null;
  /** Shifts the heating in the hours that someone agreed to. Not in the imagined household. */
  heater: HeatingRunner | null = null;
  private boosts: { key: string; options: BoostOption[] } | null = null;
  /** Remembers that the dishwasher is done. Not in the imagined household. */
  finish: FinishWatch | null = null;
  /** The family calendar. Not in the imagined household, which has one of its own. */
  calendar: CalendarBox | null = null;
  /** When the bins are emptied. Kept in memory only in the imagined household, which has days of its own. */
  bins = new BinBox(null);
  /** What the family must not forget. Kept in memory only in the imagined household. */
  tasks = new TaskBox(null);
  /** Who did which chore. Kept in memory only in the imagined household. */
  points = new PointBox(null);
  /** Who has to leave when. Not used in the imagined household, which has someone of its own. */
  trips = new TripBox(null);
  /** The day on which someone tapped the message in the imagined household. */
  private left: string | null = null;
  /** Reading on while no screen is open, when that is a choice. */
  background: ((now: number) => Background) | null = null;
  /** Which version of WattF this is. */
  version: () => Version | null = () => null;
  /** Only with readings of your own. */
  backup: Backup | null = null;
  /** What happened, for finding faults. Not in the imagined household. */
  logbook: Logbook | null = null;
  private momentFor: Moment = () => null;
  private cheaperFor: Cheaper = () => null;
  private heatingPlan: { key: string; tip: ReturnType<typeof planHeating> } | null = null;

  constructor(options: { demo: boolean; settings: SettingsStore; history: History | null; savings: Savings; sources: Sources; clock?: () => number }) {
    this.demo = options.demo ? { day: null, hour: null } : null;
    this.settings = options.settings;
    this.history = options.history;
    this.savings = options.savings;
    this.sources = options.sources;
    this.clock = options.clock ?? Date.now;
  }

  /** Shows on the screen which devices WattF may operate, and what it asked them. */
  operates(devices: string[], commands: CommandLog) {
    this.operated = new Set(devices);
    this.commands = commands;
  }

  attach(config: Config, hub: Hub) {
    this.config = config;
    this.hub = hub;
    hub.complement = (report) => (report.groups ? { ...report, groups: placed(report.groups, this.settings.current) } : report);
    hub.onRead((d) => { this.usage?.add(d, d.kind === 'dishwasher' ? config.devices.find((c) => c.id === d.id)?.run ?? RUNS.dishwasher : undefined); });
    hub.onRead((d) => { this.months?.add(d); });
    if (this.history) hub.onRead((d) => { if (d.report.quarters) this.history!.shine(d.report.quarters); if (d.kind !== 'grid') return; this.record(); this.recogniser?.add(d.seen!, d.report.phases ?? [d.report.power!.value]); });
  }

  /** Adds the appliances that someone named themselves. Later ones come in while WattF runs. */
  names(own: OwnBox) {
    this.own = own;
    if (this.recogniser) this.recogniser.measured = (id, watts) => own.measured(id, watts);
    for (const { id } of own.list) this.recogniser?.knows(id);
    this.ownChanged();
  }

  private ownChanged() {
    const devices = this.own!.devices;
    this.config.devices = [...this.config.devices.filter((d) => d.link || !d.id.startsWith('eigen-')), ...devices];
    this.hub.own(devices);
    this.logbook?.knows(this.config);
  }

  /** Begins to measure it at once, unless another appliance is being recorded. false when the name cannot be used. */
  addAppliance(name: string): boolean {
    const made = !this.taken(name) && this.own?.add(name);
    if (!made) return false;
    this.recogniser?.knows(made.id);
    this.ownChanged();
    this.recogniser?.start(made.id);
    return true;
  }

  renameAppliance(id: string, name: string): boolean {
    if (this.taken(name, id) || !this.own?.rename(id, name)) return false;
    this.ownChanged();
    return true;
  }

  removeAppliance(id: string): boolean {
    if (!this.own?.remove(id)) return false;
    this.recogniser?.drop(id);
    this.ownChanged();
    return true;
  }

  private taken(name: string, id?: string) { return this.config.devices.some((d) => d.id !== id && d.name.toLowerCase() === name.trim().toLowerCase()); }

  start() {
    this.timer = setInterval(() => { void this.refresh(); void this.trips.tick(this.clock()); this.saveHistory(); this.watch(); void this.boost?.tick(); void this.heater?.tick(); }, 60_000);
    void this.trips.tick(this.clock());
    // without internet it takes long to find out, and what is at home can be shown meanwhile
    return Promise.race([this.refresh(), new Promise<void>((go) => { setTimeout(go, PATIENCE).unref(); })]);
  }

  stop() { clearInterval(this.timer); this.saveHistory(); }

  /** Follows the dishwasher, also when no screen is open. */
  private watch() {
    try { this.state(); } catch (e) { console.warn(e); tell('Het scherm berekenen lukt niet', e); }
  }

  private saveHistory() {
    // a full disk must not stop the screen
    try { this.history?.save(); this.usage?.save(this.clock()); this.months?.save(); } catch (e) { complain('Metingen bewaren lukt niet', e); }
  }

  /** The town in the settings, or else the middle of the country. */
  get place(): Place { const town = this.settings.current.place; return (town && findPlace(town)) || this.config.location; }

  /** Fetches prices and weather when they are due. Tomorrow's prices appear from about 13:00. */
  async refresh() {
    const now = this.clock();
    const complete = this.market.some((s) => s.known && s.start >= startOfDay(now, 1) + 12 * HOUR), waiting = localHour(now) >= 12.9 && !complete;
    const due = (id: Source, minutes: number) => now - this.tried[id] >= (this.status[id].ok ? minutes : 2) * 60_000;
    const town = this.settings.current.place, moved = town !== this.weatherFrom;
    this.weatherFrom = town;
    // the rain of another town says nothing here
    if (moved) this.rain = [];
    await Promise.all([
      due('prices', waiting ? 10 : 60) && this.update('prices', now, async () => {
        const result = await this.sources.market(startOfDay(now, -14), startOfDay(now, 2));
        if (!result.slots.some((s) => s.end > now)) throw new Error('geen prijzen voor vandaag');
        this.market = result.slots;
        return `${result.used.join(', ')}${result.checked ? `. ${result.checked} uur vergeleken met ANWB, ${result.differs || 'geen'} afwijkend` : ''}`;
      }),
      (moved || due('weather', 60)) && this.update('weather', now, async () => {
        const place = this.place, [hours, thunder] = await Promise.all([
          this.sources.weather(place),
          // without it the rest of the weather still holds
          this.sources.thunder?.(place).catch((e: unknown) => { console.warn(`Onweer: ${e instanceof Error ? e.message : String(e)}`); return null; })
        ]);
        const struck = new Set(thunder), weather = hours.map((w) => (struck.has(w.start) ? { ...w, code: 95 } : w));
        // someone may have picked another town in the meantime
        if (town === this.weatherFrom) this.weather = weather;
        return thunder === null ? 'Open-Meteo. Onweer is nu niet op te halen' : 'Open-Meteo';
      }),
      this.sources.rain && (moved || now - this.tried.rain >= RAIN_EVERY) && this.update('rain', now, async () => {
        const rain = await this.sources.rain!(this.place, now);
        if (town === this.weatherFrom) this.rain = rain;
        return 'Buienradar.nl';
      }),
      this.lookUpMonths(now)
    ]);
  }

  /** The heating whose months WattF keeps, and the last month that can be compared. */
  private compared(now: number) {
    const id = this.config.devices.find((d) => d.kind === 'heatpump')?.id, used = (id && this.months?.heating(id)) || {}, month = comparable(used, localDate(now));
    return month && { month, used, key: `${month} ${this.place.lat} ${this.place.lon}` };
  }

  /** The weather of both months, which does not change any more once it is there. */
  private async lookUpMonths(now: number) {
    const wanted = this.sources.month && this.compared(now), had = this.seasons;
    if (!wanted || (had?.key === wanted.key && (had.days.length || now - had.tried < HOUR))) return;
    const season = this.seasons = { key: wanted.key, tried: now, days: [] as number[], daysBefore: [] as number[] }, { place } = this;
    try {
      const [days, daysBefore] = await Promise.all([this.sources.month!(place, wanted.month), this.sources.month!(place, monthAfter(wanted.month, -12))]);
      Object.assign(season, { days, daysBefore });
    } catch (e) { console.warn(`Weer van vorig jaar: ${e instanceof Error ? e.message : String(e)}`); }
  }

  private heatYear(now: number, devices: Device[]): HeatYear | null {
    if (this.demo) return exampleHeatYear(now);
    const wanted = this.compared(now), season = this.seasons;
    if (!wanted || !season?.days.length || season.key !== wanted.key || !devices.some((d) => d.kind === 'heatpump' && d.availability === 'live')) return null;
    const settings = this.settings.current, paid = findContract(settings.contract) ? this.market.filter((s) => s.known && s.end <= now).map((s) => applyContract(s, settings).buy) : [settings.fixedBuy];
    return heatYear({ month: wanted.month, used: wanted.used, days: season.days, daysBefore: season.daysBefore, price: paid.length ? paid.reduce((a, b) => a + b, 0) / paid.length : null, today: localDate(now) });
  }

  private async update(id: Source, now: number, work: () => Promise<string>) {
    this.tried[id] = now;
    try {
      const detail = await work();
      this.status[id] = { ...this.status[id], ok: true, at: now, detail };
      this.logbook?.works(id);
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      console.warn(`${this.status[id].name}: ${detail}`);
      this.status[id] = { ...this.status[id], ok: false, detail };
      this.logbook?.fails(id, e);
    }
  }

  private record() {
    const devices = this.hub.devices(), grid = devices.find((d) => d.kind === 'grid'), solar = devices.find((d) => d.kind === 'solar');
    if (grid?.report.importKwh == null || !grid.seen) return;
    this.history?.add({ at: grid.seen, imported: grid.report.importKwh, exported: grid.report.exportKwh ?? 0, sun: solar?.availability === 'live' ? solar.report.importKwh ?? null : null });
  }

  private example() { return this.demo?.day ? EXAMPLES[this.demo.day] : undefined; }

  /** Picks an example day and hour. From there the time runs on as usual. */
  show(day: string | null, hour: number | null) {
    if (!this.demo) return;
    const before = this.now(), same = day === this.demo.day;
    Object.assign(this.demo, { day, hour });
    this.shownAt = this.clock();
    // later on the same day everything someone did still stands
    if (same && hour != null && this.now() > before) return;
    this.answer = null;
    this.orders = [];
    this.waiting = null;
    this.left = null;
    this.savings.clear();
  }

  /**
   * Answers the question about the heating, or takes back a yes. A yes holds for exactly the hours in the question.
   * false when this is not, or no longer, the question on the screen.
   */
  answerHeating(id: string, yes: boolean): boolean {
    const { heater } = this, tip = this.state().heating, now = this.now(), shift = heater?.current;
    if (heater && !yes && shift?.id === id) {
      // whoever calls it off may still change their mind, so then the question comes back. Whoever read what went wrong is not asked the same again today
      if (shift.state === 'ended') heater.decline(Math.max(endOf(shift), nextLocalHour(now, 7)));
      heater.cancel(id);
      void heater.tick();
      return true;
    }
    if (!tip?.asks || tip.id !== id) return false;
    if (heater) {
      if (tip.answer) return yes;
      if (yes) return heater.plan(tip);
      heater.decline(Math.max(endOf(tip), nextLocalHour(now, 7)));
      return true;
    }
    if (!yes && tip.answer) { this.answer = null; return true; }
    this.answer = { tip: { ...tip, answer: yes ? 'yes' : null }, yes, from: now, until: yes ? endOf(tip) : Math.max(endOf(tip), nextLocalHour(now, 7)) };
    return true;
  }

  /** Plans heating the water once more, at one of the later moments on the screen, or begins at once. false when that is not possible, or no longer: a moment that has passed never begins. */
  planBoost(at: number | 'now'): boolean {
    const now = this.now(), option = this.state().boost?.options.find((o) => (at === 'now' ? o.at <= now : o.at === at && at > now));
    if (!option || !this.boost?.plan({ at: option.at, aim: option.aim, gain: option.gain, asked: false })) return false;
    void this.boost.tick();
    return true;
  }

  /** The answer to the question of this evening. Without a yes nothing happens. */
  answerBoost(id: string, yes: boolean): boolean {
    const question = this.state().boost?.question;
    if (!question || question.id !== id || !this.boost) return false;
    if (!yes) this.boost.decline(nextLocalHour(this.now(), 12));
    return !yes || this.boost.plan({ at: question.at, aim: question.aim, gain: question.gain, asked: true });
  }

  /** Someone is going, or stays at home today. */
  leave(id: number) {
    if (this.demo) this.left = localDate(this.now());
    else this.trips.leave(id, this.now());
  }

  /** A tip that was followed. */
  earned(id: string, amount: number) { this.savings.add({ at: this.now(), id, amount }); }

  stopBoost(id: string) { this.boost?.cancel(id); void this.boost?.tick(); }

  /** Heating the water once more: what is planned, what can be chosen and what WattF would like to ask. */
  private boostState(now: number, devices: Device[], prices: PriceSlot[], forecast: Forecast, sky: Map<number, WeatherHour>): BoostState | null {
    const { boost } = this, boiler = devices.find((d) => d.kind === 'boiler');
    // what already runs stays visible, also when someone turns operating off
    const last = boost?.current ?? null, current = last?.state === 'ended' && now - last.ended! > OVER ? null : last;
    if (!boost || !boiler || (!boiler.control && (!current || current.state === 'ended'))) return null;
    const { temperature, target, range } = boiler.report, going = current && current.state !== 'ended', sleeps = !!this.background && this.background(now).mac && !this.background(now).awake;
    if (!boiler.control || boiler.availability !== 'live' || temperature == null || target == null || !range || range.max < RAISE || (going && current.state !== 'planned')) return { current, question: null, options: [], sleeps };
    const key = JSON.stringify([Math.floor(now / 300_000), temperature, target, prices.length, prices.at(-1)?.known]);
    if (this.boosts?.key !== key) this.boosts = { key, options: boostOptions({ water: { temperature, target, litres: this.config.devices.find((d) => d.id === boiler.id)?.litres }, now, prices, forecast, outside: (ms) => sky.get(Math.floor(ms / HOUR) * HOUR)?.temperature ?? 7 }) };
    const { options } = this.boosts, question = going || now < boost.quiet || (last?.asked && last.ended != null && now - last.ended < OVER) ? null : boostQuestion(options, now, this.weatherNow());
    return { current, question, options, sleeps };
  }

  /** Answers a question in ordinary words. Orders reach the imagined household only, never a real device. Only a yes to the question about the heating does. */
  ask(text: string, previous: Previous = {}): Reply {
    const reply = answer(text, this.state(), this.weatherNow(), !!this.demo, previous), now = this.now();
    if (reply.consent != null && !this.answerHeating(reply.heating!, reply.consent)) return { ...reply, say: 'Die vraag geldt niet meer. De verwarming blijft zoals hij is.', heating: null };
    if (reply.task && !this.tasks.add(reply.task.texts, reply.task.from, now)) return { ...reply, say: 'Er staan al te veel taken. Tik er eerst een paar weg.', task: null };
    if (this.demo) for (const o of reply.orders) {
      const from = now + o.delay * 60_000;
      this.orders = [...this.orders.filter((x) => x.device !== o.device || x.room !== o.room), { ...o, from, until: o.kind === 'dishwasher' ? from + 2 * HOUR : nextLocalHour(from, 7) }];
    }
    return reply;
  }

  /** Switches off a television, after a tap. In the imagined household only the imagined one. false when WattF may not do that. */
  async turnOff(device: string): Promise<boolean> {
    if (this.demo) {
      const now = this.now(), tv = this.devices(now).find((d) => d.id === device && d.kind === 'tv' && d.control);
      if (tv?.report.activity === 'on') this.orders = [...this.orders.filter((o) => o.device !== device), { device, room: null, kind: 'tv', on: false, delay: 0, from: now, until: nextLocalHour(now, 7) }];
      return !!tv;
    }
    const tv = this.tvs.get(device);
    if (!tv) return false;
    if ((await tv.turnOff('person')).status === 'confirmed') await this.hub.refresh(device);
    return true;
  }

  /** The imagined device after what someone switched. */
  private switched(d: Device, now: number): Device {
    const orders = this.orders.filter((o) => o.device === d.id && now >= o.from && now < o.until);
    if (!orders.length) return d;
    if (d.kind !== 'lights') {
      const on = orders.at(-1)!.on;
      return { ...d, report: { ...d.report, activity: d.kind === 'dishwasher' ? 'running' : on ? 'on' : 'off', power: undefined } };
    }
    const rooms = d.report.rooms?.map((r) => {
      const o = orders.find((x) => x.room === r.id);
      return !o || o.on === r.on ? r : { ...r, on: o.on, watts: o.on ? LAMP_WATTS : 0, since: o.on ? o.from : null };
    }) ?? [];
    return { ...d, report: { ...d.report, activity: rooms.some((r) => r.on) ? 'on' : 'off', rooms, power: { value: rooms.reduce((n, r) => n + r.watts, 0), quality: 'estimated' } } };
  }

  private answered(now: number) {
    // an example day starts over at midnight
    const said = this.answer;
    if (said && (now >= said.until || now < said.from)) {
      this.answer = null;
      if (said.yes && now >= said.until) this.savings.add({ at: said.until, id: 'heating', amount: said.tip.gain });
    }
    return this.answer;
  }

  /** What became of a yes, as long as there is something to see or to tell. */
  private shift(now: number): HeatingShift | null {
    const s = this.heater?.current ?? null;
    return s?.state === 'ended' && now - s.ended! > OVER ? null : s;
  }

  private heating(now: number, prices: PriceSlot[], forecast: Forecast, sky: Map<number, WeatherHour>): HeatingTip | null {
    const said = this.answered(now);
    if (said) return said.yes ? said.tip : null;
    const { heater } = this, shift = this.shift(now);
    if (shift) {
      const { id, target, warm, rest, usual, cost, gain, price } = shift;
      return shift.state === 'agreed' ? { id, target, warm, rest, usual, cost, gain, price, asks: true, answer: 'yes' } : null;
    }
    if (heater && now < heater.quiet) return null;
    const pump = this.hub.devices().find((d) => d.kind === 'heatpump');
    if (pump?.availability !== 'live' || pump.report.temperature == null || pump.report.target == null) return null;
    const first = Math.floor(now / HOUR) * HOUR + HOUR, slots = [];
    for (let at = first; at < first + 24 * HOUR; at += HOUR) {
      const slot = slotAt(prices, at), weather = sky.get(at);
      if (!slot?.known || !weather) break;
      slots.push({ slot, weather, at });
    }
    const hours = slots.map(({ slot, weather, at }) => { const flow = forecast(at); return { start: at, buy: slot.buy, sell: slot.sell, use: Math.max(0.1, flow.use - heating(weather.temperature)), sun: flow.sun }; });
    const input = { hours, outside: slots.map((s) => s.weather.temperature), radiation: slots.map((s) => s.weather.radiation), inside: pump.report.temperature, target: pump.report.target };
    const key = JSON.stringify(input);
    if (this.heatingPlan?.key !== key) this.heatingPlan = { key, tip: planHeating(input) };
    const { tip } = this.heatingPlan, { range, target } = pump.report;
    // the usual temperature has to be within reach too, otherwise WattF could not put it back
    const reach = !!heater && !!range && [target, ...(tip?.warm ? [target + BAND] : []), ...(tip?.rest ? [target - BAND] : [])].every((t) => t >= range.min && t <= range.max && Math.abs((t - range.min) / range.step - Math.round((t - range.min) / range.step)) < 1e-6);
    const on = this.settings.current.operateDaikin;
    return tip && { ...tip, asks: !!this.demo || (reach && on), ...(reach && !on && { off: true }), answer: null };
  }

  /** When a dishwasher run of this many hours should start. Now when waiting gains nothing, null when nobody can tell. */
  dishwasherMoment(hours: number): number | null {
    this.state();
    return this.momentFor(hours);
  }

  /** Someone says something about the clean dishes. The machine itself hears nothing of it. */
  dishes(tap: Dishes) {
    if (tap.action === 'seen') this.finish?.know(tap.at);
    else if (tap.action === 'emptied') this.finish?.emptied(tap.at);
    else this.finish?.full(this.config.devices.find((d) => d.kind === 'dishwasher')?.name ?? 'Vaatwasser', this.clock());
  }

  /** A cheaper moment for a dishwasher run of this many hours, when that saves enough to mention. */
  dishwasherCheaper(hours: number): ReturnType<Cheaper> {
    this.state();
    return this.cheaperFor(hours);
  }

  /** Who belongs to the household. */
  household(): string[] {
    const typed = [...new Set(this.settings.current.wearers.map((w) => w.name).filter(Boolean))];
    return typed.length || !this.demo ? typed : PEOPLE;
  }

  now(): number {
    const day = this.example();
    if (!day) return this.clock();
    const start = (this.demo?.hour ?? day.hour) * HOUR;
    return exampleMidnight() + ((start + this.clock() - this.shownAt) % (24 * HOUR));
  }

  /** Rain from now on. null on an example day, and when it was fetched too long ago to trust. */
  private rainAhead(now: number): RainStep[] | null {
    const { at } = this.status.rain, ahead = this.rain.filter((s) => s.start + STEP > now);
    return this.example() || at == null || now - at > RAIN_LASTS || ahead.length < 6 ? null : ahead;
  }

  private skyAt(ms: number): WeatherHour | undefined { return this.weatherNow().find((w) => ms >= w.start && ms < w.start + HOUR); }

  private weatherNow(): WeatherHour[] {
    const day = this.example();
    return day ? exampleWeather(day, exampleMidnight()) : this.weather;
  }

  /** The imagined household behind the imitated devices. */
  house(): HouseState {
    const now = this.now(), hour = localHour(now), day = this.example(), sky = this.skyAt(now);
    const sun = day ? exampleSun(day, hour) : ((sky?.radiation ?? 0) / 1000) * (this.config?.solarKwp ?? 0) * PERFORMANCE;
    return houseAt(hour, { temperature: day?.temperature ?? sky?.temperature ?? 7, sun });
  }

  /** Prices from local midnight until the end of tomorrow. Hours that are not published yet are estimated. */
  private prices(now: number): PriceSlot[] {
    const settings = this.settings.current, midnight = startOfDay(now), end = startOfDay(now, 2), day = this.example();
    if (day) return exampleMarket(day, midnight, now, findContract(settings.contract)?.markup(yearOf(now)) ?? 0).map((s) => applyContract(s, settings));
    const known = this.market.filter((s) => s.end > midnight && s.start < end), last = known.at(-1)?.end ?? midnight;
    if (!findContract(settings.contract)) {
      const hours = Array.from({ length: (end - midnight) / HOUR }, (_, i) => ({ start: midnight + i * HOUR, end: midnight + (i + 1) * HOUR, market: 0, known: true }));
      return hours.map((s) => applyContract(s, settings));
    }
    return [...known, ...estimatePrices(last, end, this.market, this.weather)].map((s) => applyContract(s, settings));
  }

  private past(now: number, prices: PriceSlot[], forecast: Forecast): State['past'] {
    const hour = Math.floor(now / HOUR) * HOUR, settings = this.settings.current, day = this.example();
    return Array.from({ length: LOOK_BACK }, (_, i) => hour - (LOOK_BACK - i) * HOUR).flatMap((start) => {
      // before midnight: an example day follows a day just like it, and a fixed tariff has no market price
      const slot = slotAt(prices, start) ?? (day ? slotAt(prices, start + 24 * HOUR) : undefined);
      const market = findContract(settings.contract) ? this.market.find((s) => start >= s.start && start < s.end) : { start, end: start + HOUR, market: 0, known: true };
      const price = slot ?? (market && applyContract(market, settings));
      if (!price) return [];
      const { use, sun } = forecast(start);
      return [{ start, end: start + HOUR, price: use < sun ? price.sell : price.buy }];
    });
  }

  state(): State {
    const now = this.now(), settings = this.settings.current, prices = this.prices(now), devices = this.devices(now);
    const grid = devices.find((d) => d.kind === 'grid'), solar = devices.find((d) => d.kind === 'solar');
    const net = grid?.availability === 'live' && grid.report.power ? grid.report.power.value / 1000 : null;
    // power that goes back to the grid comes from panels, also when WattF cannot read them
    const panels = !!solar || this.config.solarKwp > 0 || (net ?? 0) < 0 || (grid?.report.exportKwh ?? 0) > 1;
    // what they gave a while ago says nothing about now: one cloud and the sum is wrong
    // after dark panels give nothing, so nothing is unknown then
    const dark = this.skyAt(now)?.isDay === false && this.skyAt(now)!.radiation < 1 && (net ?? 0) >= 0;
    const sunNow = !panels ? 0 : !solar ? (dark ? 0 : null) : solar.availability === 'live' && solar.report.power && solar.report.upTo == null ? solar.report.power.value / 1000 : null;

    const pattern = this.history?.pattern(now, this.config.solarKwp > 0), sky = new Map(this.weatherNow().map((w) => [w.start, w])), hourEnd = Math.floor(now / HOUR) * HOUR + HOUR;
    const forecast: Forecast = (ms) => {
      // costs depend on what passes the meter, so an unknown production does not matter here
      if (net != null && ms >= now && ms < hourEnd) return { use: net + (sunNow ?? 0), sun: sunNow ?? 0 };
      const hour = localHour(ms), w = sky.get(Math.floor(ms / HOUR) * HOUR);
      return { use: pattern?.[Math.floor(hour)] ?? typicalUse(hour, w?.temperature ?? 7), sun: ((w?.radiation ?? 0) / 1000) * this.config.solarKwp * PERFORMANCE };
    };

    const runs = new Map(this.config.devices.map((d) => [d.id, d.run])), litres = new Map(this.config.devices.map((d) => [d.id, d.litres]));
    const order = [...Object.keys(RUNS), 'boiler'], rank = (d: Device) => (order.indexOf(d.kind) + 1 || 99);
    const loads: Load[] = [...devices].sort((a, b) => rank(a) - rank(b)).flatMap((d): Load[] => {
      if (d.kind === 'boiler') {
        const { temperature, target, activity } = d.report;
        // without a fresh temperature nobody knows how long the hot water lasts, so there is no advice
        if (d.availability !== 'live' || temperature == null || target == null || activity === 'running') return [];
        const heat = boilerLoad({ temperature, target, litres: litres.get(d.id) }, now, (ms) => sky.get(Math.floor(ms / HOUR) * HOUR)?.temperature ?? 7);
        return heat ? [{ id: 'boiler', name: d.name.toLowerCase(), ...heat, ready: true }] : [];
      }
      const run = runs.get(d.id) ?? RUNS[d.kind];
      // WattF starts Eco at night and Auto by day, and those have to be done in time as well
      const hours = run && this.starts.has(d.id) ? Math.max(run.hours, settings.dishwasherNight ? 4 : 2.5) : run?.hours;
      return run && d.report.activity !== 'running' ? [{ id: d.kind === 'dishwasher' ? 'dishwasher' : d.id, name: d.name.toLowerCase(), ...run, hours: hours!, awake: d.kind === 'dryer', ready: d.availability === 'live' && d.report.activity === 'on' && d.report.door !== 'open' }] : [];
    });

    const current = slotAt(prices, now), powers = devices.filter((d) => d.kind !== 'grid' && d.kind !== 'solar').map((d) => (d.availability === 'live' || d.recognise?.guess ? d.report.power?.value ?? 0 : 0));
    const contract = findContract(settings.contract), year = yearOf(now), plan = makePlan(now, prices, forecast, loads, settings);
    const heat = this.heating(now, prices, forecast, sky);
    const boiler = devices.find((d) => d.kind === 'boiler' && d.availability === 'live'), water = boiler?.report;
    // someone who lets the water warm up at another hour pays that hour's price, whenever they shower
    const shower = plan.tips.some((t) => t.id === 'boiler') || !boiler || water?.temperature == null || water.target == null || water.heats === 'schedule' ? null
      : showerTip({ temperature: water.temperature, target: water.target, litres: litres.get(boiler.id) }, now, prices, forecast, (ms) => sky.get(Math.floor(ms / HOUR) * HOUR)?.temperature ?? 7);
    const boost = this.boostState(now, devices, prices, forecast, sky);
    // one voice about the boiler: someone who agreed to a moment needs no other advice
    if (boost?.question || (boost?.current && boost.current.state !== 'ended')) plan.tips = plan.tips.filter((t) => t.id !== 'boiler');
    this.follow(now, devices, plan);
    const agenda = this.demo ? reminders(exampleAgenda(now), PEOPLE, now) : reminders(this.calendar?.appointments(now) ?? [], [], now);
    const forDishwasher = (hours: number, night = settings.dishwasherNight) => {
      const machine = this.config.devices.find((d) => d.kind === 'dishwasher');
      return makePlan(now, prices, forecast, [{ id: 'dishwasher', name: 'vaatwasser', ...(runs.get(machine?.id ?? '') ?? RUNS.dishwasher!), hours, ready: true }], { ...settings, dishwasherNight: night });
    };
    // someone confirms this moment, so it may be at night
    this.cheaperFor = (hours) => { const tip = forDishwasher(hours, true).tips[0]; return tip ? { at: tip.at, gain: tip.gain } : null; };
    this.momentFor = (hours) => {
      const { advice, tips } = forDishwasher(hours), hour = localHour(now);
      if (tips[0]) return tips[0].at;
      // without a price nobody knows, and at night it only starts for someone who wants that
      return !advice.length || (!settings.dishwasherNight && (hour < 7 || hour >= 23)) ? null : now;
    };
    const here = this.skyAt(now), rain = this.rainAhead(now), outlook = this.weatherNow().filter((w) => w.start > now - HOUR && w.start < now + 24 * HOUR);
    return {
      now, demo: this.demo, settings,
      contract: { id: settings.contract, name: contract?.name ?? 'Vast tarief', dynamic: !!contract, markup: contract?.markup(year) ?? 0, tax: energyTax(year), netting: isNetting(year) },
      prices, past: this.past(now, prices, forecast), weather: here ? (rain ? rainNow(here, rain, now) : here) : null, outlook, rain, outside: weatherNotes(outlook, now, rain),
      money: this.money(now, prices, forecast, net != null && current ? costOf(net, current) : null, (net ?? 0) < 0),
      saved: this.saved(now, devices), recap: this.recap(now, devices, prices, forecast, plan, loads),
      agenda, calendar: this.calendar?.status(now) ?? null, bins: this.bins.status(now, this.demo ? exampleBins(now) : undefined), tasks: this.tasks.status(now), points: this.points.status(this.household(), now), trips: this.demo ? exampleTrips(now, this.left === localDate(now)) : this.trips.status(now), sky: this.skyTips(now, devices, prices, forecast, plan, panels, agenda[0]?.start),
      clockChange: clockChangeOf(now),
      jacket: jacketOf(this.weatherNow(), rain, now, settings.wearers, settings.tipsOff.includes('jacket')),
      // with sun to spare there is something better to say
      plan, shower, heating: plan.mood === 'use' && !heat?.answer ? null : heat, shift: this.shift(now), heatYear: this.heatYear(now, devices), boost, finish: this.finish?.done ?? null, devices,
      net: net == null ? null : net * 1000,
      use: net == null || sunNow == null ? null : Math.max(0, (net + sunNow) * 1000),
      rest: net == null || sunNow == null ? null : Math.max(0, (net + sunNow) * 1000 - powers.reduce((a, b) => a + b, 0)),
      lights: this.lights(now, devices, prices),
      background: this.background?.(now) ?? null, climate: this.climate.size > 0,
      sources: [...Object.values(this.status).filter((s) => s.id !== 'rain' || this.sources.rain), ...(this.trips.traffic ? [this.trips.traffic] : [])], version: this.version(), backup: this.backup && { at: this.backup.at }, adds: !!this.own, logbook: !!this.logbook
    };
  }

  /** The tips about the weather that someone has not switched off, what cannot wait first. */
  private skyTips(now: number, devices: Device[], prices: PriceSlot[], forecast: Forecast, plan: Plan, panels: boolean, appointment: number | undefined): SkyTip[] {
    const weather = this.weatherNow(), off = this.settings.current.tipsOff, wash = this.wash(now, devices), known = prices.filter((p) => p.known);
    const run = (kind: 'washer' | 'dryer') => { const d = devices.find((x) => x.kind === kind); return d && (this.config.devices.find((c) => c.id === d.id)?.run ?? RUNS[kind]); };
    const busy = (kind: Kind) => devices.some((d) => d.kind === kind && (d.report.activity === 'running' || (d.recognise?.guess?.likely && d.recognise.guess.busy)));
    const washer = run('washer'), dryer = run('dryer');
    // how much panels give is unknown here, so by day the dryer may well run on them: rather too low a saving than too high
    const plenty: Forecast = (ms) => ({ ...forecast(ms), sun: (weather.find((w) => ms >= w.start && ms < w.start + HOUR)?.radiation ?? 0) > 50 ? 99 : 0 });
    const tips = [
      windowsTip(now, weather),
      frostTip(now, weather),
      leaveTip(appointment, now, weather),
      wash && dryer && !busy('dryer') ? laundryTip(wash, dryer, now, weather, known, panels && !this.config.solarKwp ? plenty : forecast) : null,
      // with sun to spare now there is no reason to wait for tomorrow
      washer && !wash && plan.mood !== 'use' ? sunTip(dryer ? [washer, dryer] : [washer], now, weather, prices, forecast) : null,
      devices.some((d) => d.kind === 'heatpump') ? coldTip(heating, now, weather, prices) : null
    ];
    return tips.filter((t) => t != null && !off.includes(t.id)).sort((a, b) => Number(b!.urgent) - Number(a!.urgent)) as SkyTip[];
  }

  /** The laundry in the machine, or that has just come out of it. Only when it is likely enough that it ran. */
  private wash(now: number, devices: Device[]) {
    const usual = RUNS.washer!.hours * HOUR, day = this.example();
    if (day) {
      const [from, to] = day.wash ?? [], midnight = exampleMidnight();
      return from != null && to != null && now >= midnight + from * HOUR && now < midnight + to * HOUR + LAUNDRY_WAITS ? { since: midnight + from * HOUR, end: midnight + to * HOUR, sure: false } : null;
    }
    const washer = devices.find((d) => d.kind === 'washer'), guess = washer?.recognise?.guess, last = this.washed;
    if (washer?.availability === 'live' && washer.report.activity != null) {
      const running = washer.report.activity === 'running';
      if (running) this.washed = last && !last.sure ? { ...last, end: Math.max(last.end, now) } : { since: now, end: now + usual, sure: false };
      else if (last && !last.sure) this.washed = { ...last, end: now, sure: true };
    } else if (guess?.likely) this.washed = { since: guess.since, end: guess.ends ?? guess.since + usual, sure: false };
    // doubt is no reason to say anything; without any guess the run may simply be too long ago to see
    else if (guess || (last && now < last.end)) this.washed = null;
    if (this.washed && now >= this.washed.end + LAUNDRY_WAITS) this.washed = null;
    return this.washed;
  }

  /** A dishwasher that does not tell how far it is: then what WattF saw itself counts. */
  private counted(d: Device): Device {
    if (d.kind !== 'dishwasher' || d.report.activity !== 'running' || d.report.partLeft != null || d.seen == null) return d;
    const partLeft = this.finish?.partLeft(d.report.minutesLeft, d.seen);
    return partLeft == null ? d : { ...d, report: { ...d.report, partLeft } };
  }

  private devices(now: number): Device[] {
    // these stay on this computer, a screen has no use for them
    const devices = this.hub.devices().map((d) => (d.report.quarters || d.report.months ? { ...d, report: { ...d.report, quarters: undefined, months: undefined } } : d)).map((d) => (this.months && d.via === 'Daikin Onecta' ? { ...d, monthsSince: this.months.since(d.id) } : d));
    if (!this.demo) return this.recognised(devices, now).map((d) => this.counted(d)).map((d) => (this.commands && (this.operated.has(d.id) || (this.settings.current.operateDaikin && this.climate.has(d.id))) ? { ...d, control: { last: this.commands.last(d.id), ...(d.report.lamps && { failed: this.commands.failed(d.id, now - 60_000) }), ...(this.starts.has(d.id) && { start: true }) } } : d));
    // the imagined household knows since when its lamps are on, a real bridge does not tell
    const said = this.answered(now), shift = said?.yes ? shiftAt(said.tip, now) : 0;
    const since = new Map(this.house().rooms.map((r) => [r.name, r.since]));
    return devices.map((d) => this.switched({ ...d, ...(d.kind === 'tv' && d.availability !== 'unlinked' && { control: { last: null } }), seen: d.seen && now, report: { ...d.report, ...(d.kind === 'heatpump' && d.report.target != null && { target: d.report.target + shift }), rooms: d.report.rooms?.map((r) => {
      const hour = since.get(r.name);
      return { ...r, since: r.on && hour != null ? startOfDay(now) + hour * HOUR : null };
    }) } }, now));
  }

  /** Adds what the meter tells about appliances without a link. A linked appliance tells for itself whether it is on. */
  private recognised(devices: Device[], now: number): Device[] {
    const { recogniser } = this;
    if (!recogniser || !devices.some((d) => d.kind === 'grid' && d.availability !== 'unlinked')) return devices;
    const fresh = devices.some((d) => d.kind === 'grid' && d.availability === 'live');
    const matches = fresh ? recogniser.matches(now) : [];
    if (fresh) this.usage?.recognised(matches, now);
    return devices.map((d) => {
      if (!recogniser.learns(d.id)) return d;
      const match = matches.find((m) => m.id === d.id), likely = !!match && match.share >= 0.8;
      const own = this.own?.list.find((a) => a.id === d.id), recognise = { ...recogniser.status(d.id), guess: match ? { since: match.since, likely, busy: match.busy, ends: match.ends } : null };
      return { ...d, recognise, ...(own && { own: { watts: own.watts } }), report: likely && match.heating ? { ...d.report, power: { value: match.watts, quality: 'estimated' as const } } : d.report };
    });
  }

  private money(now: number, prices: PriceSlot[], forecast: Forecast, perHour: number | null, exporting: boolean): Money {
    const midnight = startOfDay(now), end = startOfDay(now, 1);
    const measured = new Map((this.history?.quarters(localDate(now)) ?? []).map((q) => [q.start, q]));
    let soFar = 0, rest = 0, complete = true;
    for (let at = midnight; at < end; at += QUARTER) {
      const price = slotAt(prices, at);
      if (!price) return { perHour, exporting, soFar: null, today: null, measured: false };
      const flow = forecast(at), expected = costOf(flow.use - flow.sun, price) / 4, q = measured.get(at);
      const past = Math.max(0, Math.min(1, (now - at) / QUARTER));
      if (past > 0 && (!q || q.gap)) complete = false;
      if (past > 0) soFar += q ? q.imported * price.buy - q.exported * price.sell : expected * past;
      rest += expected * (1 - past);
    }
    return { perHour, exporting, soFar, today: soFar + rest, measured: complete && !!this.history };
  }

  /**
   * A tip for the dishwasher counts when the machine starts around the advised moment. The saving is what starting would have
   * cost when the tip appeared, minus what it cost when it really started. The boiler and the washer also start for other
   * reasons, so nobody can tell whether a tip was followed there.
   */
  private follow(now: number, devices: Device[], plan: Plan) {
    const machine = devices.find((d) => d.kind === 'dishwasher'), tip = plan.tips.find((t) => t.id === 'dishwasher'), advice = plan.advice.find((a) => a.id === 'dishwasher');
    if (machine?.availability !== 'live') return;
    let w = this.waiting;
    if (w && (now > w.at + HOUR || now < w.from)) w = null;
    if (machine.report.activity === 'running') {
      if (w && now >= w.at - QUARTER && now - w.seen <= QUARTER && w.first - w.last >= 0.01) this.savings.add({ at: now, id: 'dishwasher', amount: w.first - w.last });
      w = null;
    } else {
      if (tip) w = { from: now, first: tip.now, ...w, at: tip.at, last: tip.now, seen: now };
      if (w && advice) w = { ...w, last: advice.costNow, seen: now };
    }
    this.waiting = w;
  }

  /** What yesterday cost and why. The calculation is done again every quarter of an hour, for the advice in it. */
  private recap(now: number, devices: Device[], prices: PriceSlot[], forecast: Forecast, plan: Plan, loads: Load[]): Recap | null {
    const { recap, yesterday, price } = this.lookBack(now, devices, prices, plan, loads), midnight = startOfDay(now), today: Passed[] = [];
    if (!recap) return null;
    // the imagined household has no meter, so today follows the expected use, as in `money`
    if (this.demo) for (let at = midnight; at < now; at += QUARTER) {
      const { use, sun } = forecast(at), part = Math.min(1, (now - at) / QUARTER) / 4, net = (use - sun) * part;
      today.push({ start: at, imported: Math.max(0, net), exported: Math.max(0, -net), sun: sun * part, gap: false });
    }
    return { ...recap, compared: compareOf({ now, today: this.demo ? today : this.history?.quarters(localDate(now)) ?? [], yesterday, price: (at) => (at < midnight ? price(at) : slotAt(prices, at)) }) };
  }

  private lookBack(now: number, devices: Device[], prices: PriceSlot[], plan: Plan, loads: Load[]) {
    const settings = this.settings.current, key = JSON.stringify([Math.floor(now / QUARTER), this.demo?.day, this.market.length, plan.advice.length, settings]);
    if (this.lookedBack?.key === key) return this.lookedBack;
    const from = startOfDay(now, -1), hours = new Map<number, PriceSlot>(), fixed = !findContract(settings.contract), day = this.example();
    if (!day) for (const s of this.market) if (s.known && s.end > from && s.start < startOfDay(now)) hours.set(s.start, applyContract(s, settings));
    const price = (at: number) => {
      const start = Math.floor(at / HOUR) * HOUR;
      // an example day follows a day just like it
      if (day) return slotAt(prices, startOfDay(now) + (at - from));
      return fixed ? applyContract({ start, end: start + HOUR, market: 0, known: true }, settings) : hours.get(start);
    };
    const past = this.demo ? imaginedYesterday(now, this.demo.day, devices)
      : { from, passed: this.history?.quarters(localDate(from)) ?? [], devices: this.usage?.of(from, devices, settings.roomNames) ?? [] };
    const recap = recapOf({ now, ...past, price, advice: plan.advice, loads });
    return (this.lookedBack = { key, recap, yesterday: past.passed, price });
  }

  private saved(now: number, devices: Device[]): Saved | null {
    if (!devices.some((d) => d.kind === 'dishwasher' && d.availability !== 'unlinked')) return null;
    const first = startOfDay(now, 1 - Number(localDate(now).slice(8))), today = this.savings.between(startOfDay(now), now), earlier = this.demo && this.imagine(now, first);
    return { today, month: this.savings.between(first, now) + (earlier?.month ?? 0), since: earlier?.since ?? Math.max(first, startOfDay(this.savings.since)) };
  }

  /** The days of this month before today in the imagined household, with the same advice at the prices of those days. */
  private imagine(now: number, first: number) {
    const settings = this.settings.current, key = JSON.stringify([startOfDay(now), this.demo!.day, this.market.length, settings]);
    if (this.imagined?.key === key) return this.imagined;
    const contract = findContract(settings.contract), load: Load = { id: 'dishwasher', name: 'vaatwasser', ...RUNS.dishwasher!, ready: true };
    let month = 0, since = startOfDay(now);
    for (let d = 1; startOfDay(now, -d) >= first; d++) {
      const midnight = startOfDay(now, -d), at = midnight + AFTER_DINNER * HOUR, date = Number(localDate(midnight).slice(8));
      const market = this.demo!.day ? exampleMarket(EXAMPLES[EARLIER_DAYS[date % EARLIER_DAYS.length]!]!, midnight, at, contract?.markup(yearOf(at)) ?? 0) : this.market.filter((s) => s.known && s.end > at && s.start < startOfDay(midnight + 12 * HOUR, 2));
      if (!market.some((s) => at >= s.start && at < s.end)) break;
      since = midnight;
      if (date % 3 === 0) continue;
      const tip = makePlan(at, market.map((s) => applyContract(s, settings)), (ms) => ({ use: typicalUse(localHour(ms), 7), sun: 0 }), [load], settings).tips[0];
      month += tip?.gain ?? 0;
    }
    return (this.imagined = { key, month, since });
  }

  private lights(now: number, devices: Device[], prices: PriceSlot[]): LightNote | null {
    const names = this.settings.current.roomNames;
    const rooms = devices.filter((d) => d.kind === 'lights' && d.availability === 'live').flatMap((d) => (d.report.rooms ?? []).filter((r) => !isOutsideRoom(r, d.report.groups)))
      .filter((r) => r.since != null && now - r.since >= LIGHTS_TOO_LONG * HOUR);
    if (!rooms.length) return null;
    const from = Math.min(...rooms.map((r) => r.since!)), kw = rooms.reduce((n, r) => n + r.watts, 0) / 1000;
    let cost = 0;
    for (const p of prices) cost += (Math.max(0, Math.min(now, p.end) - Math.max(from, p.start)) / HOUR) * kw * p.buy;
    return { roomIds: rooms.map((r) => r.id), names: rooms.map((r) => names[r.id]?.trim() || r.name), hours: Math.floor((now - from) / HOUR), cost };
  }
}
