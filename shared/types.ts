import type { Look, Point } from './light.ts';
import type { WeatherNote } from './outside.ts';
import type { Jacket, Wearer } from './jacket.ts';
import type { Points } from './points.ts';
import type { Floor } from './lights.ts';
import type { SkyKind, SkyTip } from './skytips.ts';
import type { Reminder } from './agenda.ts';
import type { BinDay } from './bins.ts';
import type { Tasks } from './tasks.ts';
import type { Next, Trip, TripNotice } from './trips.ts';
/** Where a number comes from. The UI always shows the difference. */
export type Quality = 'measured' | 'reported' | 'estimated';
export type Availability = 'live' | 'stale' | 'offline' | 'unlinked';
/** `offline`: the maker's service answers, but the device itself has no connection to it. */
export type Activity = 'offline' | 'on' | 'off' | 'standby' | 'running' | 'ready' | 'finished' | 'unknown';

export type Kind =
  | 'grid' | 'solar' | 'heatpump' | 'boiler' | 'airco' | 'dishwasher' | 'washer' | 'dryer' | 'lights'
  | 'oven' | 'tv' | 'oldtv' | 'mediaplayer' | 'syncbox' | 'console' | 'computer' | 'laptop' | 'airfryer' | 'other';

export interface Reading { value: number; quality: Quality }

export interface Room { id: string; name: string; on: boolean; lamps: number; watts: number; since: number | null }

/** One lamp that WattF may switch. */
export interface Lamp { id: string; name: string; on: boolean; /** false when the bridge has lost it, for example because its wall switch is off. */ reachable: boolean;
  /** Percent. Missing when the lamp does not tell. */
  brightness?: number;
  /** The least it can shine, in percent. */
  dimmest?: number;
  /** For lamps that make cold and warm white, in mirek: a higher number is warmer. `mirek` is null while it shows a colour. */
  white?: { mirek: number | null; cold: number; warm: number };
  /** For lamps that make colours. `gamut` holds the corners of what it can make, `along` the colours from one end to the other of a strip that shows several at once. */
  color?: { point: Point; gamut?: Point[]; along?: Point[] };
}

/** A zone or room as someone made it in the Hue app. A lamp can be in several zones. */
export interface LampGroup { id: string; name: string; type: 'zone' | 'room'; /** Ids of the lamps. */ lamps: string[]; /** Outside the house, such as a garden. */ outside?: boolean; /** The Hue app calls it downstairs. */ downstairs?: boolean; /** Where a room is, as far as WattF knows. */ floor?: Floor }

/** A theme from the Hue app that is on the bridge. */
export interface LampScene {
  id: string;
  name: string;
  /** The room or zone it belongs to. */
  group: string;
  active: boolean;
  /** Its colours are moving now. */
  moving: boolean;
  /** Whether its colours can move. */
  moves: boolean;
  /** Changes by itself with the time of the day, as set in the Hue app. */
  daily: boolean;
  /** Screen colours that give an idea of it. */
  colors: string[];
}

/** What an adapter may report about one device. Unknown values are left out, never zero. */
export interface Report {
  activity?: Activity;
  /** Watts. For the grid meter: import is positive, export negative. */
  power?: Reading;
  /** Grid meter only: watts per phase, when the meter tells. */
  phases?: number[];
  /** Lifetime counters in kWh. */
  importKwh?: number;
  exportKwh?: number;
  /** Solar panels that tell afterwards what they gave: `power` is the average of the quarter of an hour that ended then. Left out when `power` is about now. */
  upTo?: number;
  /** Solar panels only: kWh since midnight, as far as known. */
  today?: number;
  /** Solar panels only: kWh per quarter of an hour, by its start. Quarters that are not known are left out. Not sent to the screen. */
  quarters?: { start: number; kwh: number }[];
  /** Degrees Celsius. */
  temperature?: number;
  target?: number;
  outside?: number;
  /** Boiler only: when the heat pump heats the water by itself, always or at the hours of a schedule. */
  heats?: 'always' | 'schedule' | 'both';
  /** Air conditioner only: what it does while it is on. */
  mode?: 'heating' | 'cooling' | 'auto' | 'dry' | 'fanOnly';
  /** Air conditioner only: what it can do of the things WattF may ask. Left out when it does not tell. */
  modes?: AircoMode[];
  /** Air conditioner only, while it is on: how hard it blows, and what someone may choose. Left out when there is nothing to choose. */
  fan?: { now: Fan; can: Fan[] };
  /** Air conditioner only: whether it cleans the air while it is on. Left out for a model that cannot. */
  purifies?: boolean;
  /** Whether the device lets others change the target. Left out when it does not tell. */
  adjustable?: boolean;
  /** The targets someone may choose. Left out when it cannot be changed. */
  range?: { min: number; max: number; step: number };
  program?: string;
  minutesLeft?: number;
  /** How much of a running program is still to come, from 1 to 0. Left out when nobody knows. */
  partLeft?: number;
  door?: 'open' | 'closed';
  /** Someone pressed the button that allows a start from outside. Left out when the device does not tell. */
  remoteStart?: boolean;
  /** When a delayed start begins. */
  startsAt?: number;
  rooms?: Room[];
  /** Only when WattF may switch them. */
  lamps?: Lamp[];
  groups?: LampGroup[];
  scenes?: LampScene[];
  /** What it used yesterday in kWh, per two hours from midnight, as its maker tells. null for hours that are not known. */
  yesterday?: (number | null)[];
  /** What it used per month in kWh, as its maker tells: January to December of last year and then of this year. */
  months?: Partial<Record<Use, (number | null)[]>>;
}

export type Use = 'heating' | 'cooling';

export interface Device {
  id: string;
  kind: Kind;
  name: string;
  /** Name of the connection, for example "HomeWizard". */
  via: string;
  availability: Availability;
  simulated: boolean;
  /** Time of the last successful read. */
  seen: number | null;
  /** What someone can fix, such as a key that is no longer valid. null when the device simply does not answer. */
  problem: string | null;
  report: Report;
  /** Only for a device that WattF may operate, with the last thing it asked. */
  control?: { last: Command | null; /** Lately gone wrong, for each lamp or group of lamps. */ failed?: Command[]; /** The dishwasher has a start button on the screen. */ start?: boolean };
  /** Only for an appliance that WattF can learn to recognise in the readings of the meter. */
  recognise?: Recognition;
  /** Only for an appliance that someone added by name: what it takes while it is on, measured on the meter. null as long as nobody measured it. */
  own?: { watts: number | null };
  /** Only for a device whose maker may tell its use per month: the first month that WattF keeps, such as "2026-03". null when there is none. */
  monthsSince?: string | null;
}

export interface Recognition {
  /** Number of recorded runs. */
  recordings: number;
  /** Always an estimate. `likely` is false when another appliance or something unknown fits almost as well. */
  guess: { since: number; likely: boolean; busy: boolean; /** Expected end, only when a recording was ended by hand. */ ends: number | null } | null;
  recording: Recording | null;
  /** How the last recording ended: `mixed` when something else big came on at the start as well, `measured` when it was on too shortly or takes too little to recognise, `nothing` when there was too little to see. */
  result: 'learned' | 'mixed' | 'measured' | 'nothing' | null;
  /** What the meter showed during the last recording. Forgotten when WattF restarts. */
  last: Trace | null;
}

/** The meter during a recording. */
export interface Trace {
  /** Watts of the whole house, a limited number of points in which every peak is kept. */
  line: { at: number; watts: number }[];
  /** When the appliance itself was heating, as far as WattF can tell. */
  heats: { from: number; to: number }[];
  /** What the appliance adds while it heats, an estimate. null as long as WattF has not seen it. */
  watts: number | null;
}

/** A recording that is going on. */
export interface Recording extends Trace {
  /** null until the meter shows that the appliance is on. */
  begun: number | null;
  /** `waiting` for the appliance, `alone`: nothing else big should come on yet, `free`: anything may, `enough`: it can be stopped and kept. */
  stage: 'waiting' | 'alone' | 'free' | 'enough';
  /** From when anything may come on. */
  freeAt: number | null;
  heating: boolean;
  /** Something else big came on at the start as well. */
  doubt: boolean;
  /** Only for an appliance that someone added by name. `ready`: the meter was read long enough to see it come on. `seen`: something that came on, `off` again or not. */
  measuring: { ready: boolean; seen: { watts: number; off: boolean } | null } | null;
}

/** One program that the start button can start. */
export interface StartProgram {
  /** Belongs to exactly this program with these extras. */
  id: string;
  name: string;
  extras: string[];
  /** Whether it runs with extra dry. */
  dry: boolean;
  /** null when nobody knows. */
  hours: number | null;
  /** The machine itself told how long it takes, otherwise it is an estimate. */
  exact: boolean;
  /** A cheaper moment, only as a suggestion. */
  later: { at: number; gain: number } | null;
}

/** What the start button can start, or what someone has to do first. */
export type StartLook = { obstacle: string } | {
  obstacle: null;
  programs: StartProgram[];
  /** Id of the program that is proposed. */
  suggested: string;
  /** Id of the program for a cheaper moment at night, as long as nobody picked one. */
  tonight: string | null;
  /** Id of Auto with extra dry, for who wants no choice. null when the machine cannot do that now. */
  quick: string | null;
  /** Name of the program that is on the machine now. */
  machine: string | null;
};

/** `sent` means that the device accepted it, `confirmed` that the device itself reports the new state. */
export type CommandStatus = 'requested' | 'sent' | 'confirmed' | 'failed' | 'expired';

export interface Command {
  id: string;
  device: string;
  /** Which lamp or group of lamps, for a device with several. */
  part?: string;
  action: 'start' | 'stop' | 'on' | 'off' | 'set';
  /** The lamps it was about, when several were switched as one. */
  lamps?: string[];
  /** The temperature it asks for, with `set`. */
  value?: number;
  /** What an air conditioner has to do, with `on`. */
  mode?: AircoMode;
  /** How hard it has to blow, with `set`. */
  fan?: Fan;
  /** Whether it has to clean the air, with `set`. */
  purify?: boolean;
  /** How the lamps have to shine, with `set`. */
  look?: Look;
  /** With `stop`: whether it was already washing, or still waiting for its start. */
  washing?: boolean;
  /** When it has to happen. */
  start: number;
  by: 'person' | 'rule';
  at: number;
  /** After this moment it is not sent any more. */
  expires: number;
  status: CommandStatus;
  /** Why it failed, in words for a person. */
  reason?: string;
  /** Not sent, because just before that someone had chosen something else, or operating was no longer allowed. */
  kept?: 'changed' | 'off';
}

export interface PriceSlot {
  start: number;
  end: number;
  /** Market price per kWh including VAT. */
  market: number;
  /** What one more kWh from the grid costs. */
  buy: number;
  /** What one kWh fed back is worth. */
  sell: number;
  /** false: WattF's own estimate from the weather. */
  known: boolean;
}

export interface WeatherHour {
  start: number;
  temperature: number;
  /** Global radiation in W/m². */
  radiation: number;
  /** Wind at 10 m in km/h. */
  wind: number;
  /** WMO weather code. */
  code: number;
  /** Part of the sky that is covered, from 0 to 1. High, thin cloud counts for less. Unknown when left out. */
  cover?: number;
  /** Millimetres of rain, showers and melted snow in this hour. Unknown when left out, like the next two. */
  rain?: number;
  /** Strongest gust in this hour in km/h. */
  gusts?: number;
  /** How far someone can see, in metres. */
  sight?: number;
  /** Relative humidity in percent. */
  humidity?: number;
  isDay: boolean;
}

/** Five minutes of rain from `start` on, in mm per hour. */
export interface RainStep { start: number; mm: number }

/** What an air conditioner may do when WattF turns it on. */
export type AircoMode = 'heating' | 'cooling' | 'fanOnly';

/** How hard an air conditioner blows: by itself, as quietly as it can, or a level from 1. */
export type Fan = 'auto' | 'quiet' | number;

export interface Settings {
  /** Id from the contract catalogue, or 'fixed'. */
  contract: string;
  fixedBuy: number;
  fixedSell: number;
  home: boolean;
  /** Minimum saving in euros before waiting is worth it. */
  worthDay: number;
  worthNight: number;
  /** Local hour at which the dishwasher has to be done, or null. */
  dishwasherReady: number | null;
  /** Whether a start between 23:00 and 07:00 may be proposed. */
  dishwasherNight: boolean;
  /** Town the weather comes from, or null for the place in the configuration. */
  place: string | null;
  /** Goes on reading the meter and the Daikin while no screen is open. Only for a WattF that otherwise stops then. */
  keepReading: boolean;
  /** Keeps the Mac awake for that. */
  keepAwake: boolean;
  /** Someone may operate what is linked through Daikin. */
  operateDaikin: boolean;
  /** Tips about the weather that someone does not want to see. */
  tipsOff: SkyKind[];
  /** Who empties the dishwasher, or nothing. */
  unloader: string;
  /** Who gets advice of their own about a jacket. */
  wearers: Wearer[];
  /** Ids of the devices as someone put them on the screen. Devices that are not in it come last. */
  deviceOrder: string[];
  /** The floor per room with lamps, by its id. Empty as long as nobody placed them. */
  floors: Record<string, Floor>;
  /** What an earlier version kept: ids of the rooms downstairs. Only counts while `floors` is empty. */
  downstairs: string[] | null;
  /** Which round buttons stand on the first screen, or null as long as nobody chose. */
  shortcuts: string[] | null;
  /** Which of those only stand there from May to September. */
  summerShortcuts: string[];
  /** What the air conditioners do when someone turns them on, or null for what suits the season. */
  aircoMode: AircoMode | null;
  /** Of every screen except the first, which takes its colours from the sky. */
  look: 'dark' | 'light';
  /** Person per room id. */
  roomNames: Record<string, string>;
}

export interface Load {
  id: string;
  name: string;
  kwh: number;
  hours: number;
  /** Stands ready to be started. */
  ready?: boolean;
  /** Only while someone is awake to notice trouble: it has to run between 07:00 and 23:00. */
  awake?: boolean;
  /** Last moment at which it may start. */
  latest?: number;
  /** Energy it takes when started at another moment, compared with now. */
  effort?: (at: number) => number;
}

/** The cheapest moment for a device that has something to do. Starting right away always remains possible. */
export interface Tip { id: string; name: string; now: number; later: number; at: number; price: number; gain: number }

/**
 * A question about the heating: a little warmer in one period, a little cooler in a later one. Nothing changes until
 * someone says yes, and a yes only holds for exactly these hours.
 */
export interface HeatingTip {
  id: string;
  /** Temperature the thermostat is set to. */
  target: number;
  warm: { start: number; end: number } | null;
  rest: { start: number; end: number } | null;
  /** Expected cost of heating until the last known price, as usual and with this plan. */
  usual: number;
  cost: number;
  gain: number;
  /** Average price per kWh of heating as usual. */
  price: number;
  /** false when WattF cannot operate the heating, so that it is only advice. */
  asks: boolean;
  /** WattF could ask, once someone turns on operating in the settings. */
  off?: boolean;
  answer: 'yes' | null;
}

/** The hours that someone agreed to, and what WattF itself did to the thermostat. */
export interface HeatingShift extends Omit<HeatingTip, 'asks' | 'off' | 'answer'> {
  /** What Daikin last reported of what WattF set, or `target`. */
  held: number;
  /** A command that Daikin has not confirmed yet. */
  sent?: { to: number; at: number };
  /** Start of the hours for which WattF has already asked once. */
  tried?: number;
  /** Start of the hours that were carried out. */
  did: number[];
  /** `ending`: the thermostat may still have to go back. */
  state: 'agreed' | 'ending' | 'ended';
  outcome?: 'done' | 'stopped' | 'missed';
  /** Why it went differently, in words for a person. */
  reason?: string;
  ended?: number;
  /** Going back has failed at least once. */
  stuck?: boolean;
}

/** An hour at which the boiler can heat once more. `gain` is what that saves until the last known price, below zero when it costs more. */
export interface BoostOption { at: number; /** How warm the water gets. */ aim: number; gain: number; /** false when the water is probably still too warm for the heat pump to start. */ starts: boolean }

/** Asked in the evening, when heating the water at night saves enough. Without a yes nothing happens. */
export interface BoostQuestion { id: string; at: number; aim: number; gain: number; /** The weather behind it, or an empty text. */ why: string }

/** Heating the water once, at a moment that someone chose or agreed to. */
export interface Boost {
  id: string;
  at: number;
  aim: number;
  gain: number;
  /** WattF proposed it, instead of someone choosing the moment. */
  asked: boolean;
  /** `ending`: the boiler still has to go back to the temperature of before. */
  state: 'planned' | 'heating' | 'ending' | 'ended';
  outcome?: 'done' | 'stopped' | 'missed' | 'failed';
  /** Why it went differently, in words for a person. */
  reason?: string;
  /** What the boiler was set to, and goes back to. */
  before?: number;
  started?: number;
  /** How warm the water was at the start. */
  water?: number;
  command?: string;
  ended?: number;
  /** Someone stopped it, and that is on its way. Not kept. */
  stopping?: boolean;
  /** Going back has failed at least once. */
  stuck?: boolean;
}

/** null in State when WattF may not operate the boiler. */
export interface BoostState { current: Boost | null; question: BoostQuestion | null; options: BoostOption[]; /** The computer may be asleep at the chosen moment. */ sleeps: boolean }

export interface Advice {
  id: string;
  name: string;
  /** Extra cost of starting now, in euros. */
  costNow: number;
  bestAt: number | null;
  costBest: number;
  gain: number;
  wait: boolean;
}

export interface Peak { start: number; end: number; top: number; active: boolean }

export interface Slice {
  start: number;
  end: number;
  price: number;
  known: boolean;
  /** Expected euros per hour with the expected use and sun; negative when you earn. */
  cost: number;
  exporting: boolean;
  /** Expected use inside the house in kW. */
  use: number;
}

/** Now is a good moment to shower: what warming the water up again costs now, and at the dearest hour ahead. */
export interface ShowerTip { now: number; later: number; at: number }

export type Mood = 'use' | 'wait' | 'fine';

export interface Plan {
  mood: Mood;
  advice: Advice[];
  /** Devices to wait for together, or everything when now is a good time. */
  group: { names: string[]; now: number; later: number | null; laterAt: number | null; laterPrice: number | null };
  /** For the dishwasher when it stands ready and for the boiler when the water has cooled down, if another moment is cheaper. */
  tips: Tip[];
  peak: Peak | null;
  /** Cost of one extra kWh per slot, for the next 24 hours. */
  ring: Slice[];
}

export interface Money {
  /** Euros per hour at this moment; negative when you earn. null when the meter is not reachable. */
  perHour: number | null;
  exporting: boolean;
  /** Euros since midnight, and the expected total for today. */
  soFar: number | null;
  today: number | null;
  /** false when part of `soFar` is filled in with an estimate. */
  measured: boolean;
}

/** Euros saved by following tips, always an estimate. `since` is where counting starts: the first of the month, or later. */
export interface Saved { today: number; month: number; since: number }

/** One line of what a day cost. `cost` is an estimate, or what the maker of the device tells, times the price. */
export interface RecapRow { id: string; name: string; /** Times it ran, hours it was on, or the energy. */ how: string; cost: number; /** What the title is about. */ top: boolean }

/** Today so far next to yesterday up to the same time on the clock. */
export interface Compared {
  /** Until when today counts. */
  until: number;
  /** Euros for what passed the meter, and kWh. */
  today: { cost: number; kwh: number };
  yesterday: { cost: number; kwh: number };
  /** true when the kWh are what the house used, false when they are only what came from the grid. */
  home: boolean;
  /** What went back to the grid is taken off the euros. */
  fedBack: boolean;
  /** false when the moments of use are partly a guess, and with them the euros. */
  measured: boolean;
  text: string;
}

/** A look back at yesterday. */
export interface Recap {
  /** 'missed' when the meter was not read at a moment that matters, null when it is too early to tell. */
  compared: Compared | 'missed' | null;
  /** YYYY-MM-DD */
  date: string;
  /** Euros for everything that passed the meter; negative when it brought in money. */
  total: number;
  /** false when part of the day was not read, so that the moments of use are a guess. */
  measured: boolean;
  title: string;
  text: string;
  /** Dearest first. */
  rows: RecapRow[];
  /** What the panels saved, below zero. null without panels, or when WattF cannot read them. */
  sun: number | null;
  /** What no device accounts for. */
  rest: { name: string; cost: number } | null;
  tip: string | null;
  /** What was on for long. */
  long: string | null;
  /** WattF did not follow every device all day. */
  partial: boolean;
}

/** The dishwasher is done and still full of clean dishes, as far as anyone told. `sure` is false when it stopped answering and only the expected end is known. */
export interface Finish {
  name: string;
  /** When it was done, or when someone said that it is still full. Says which message a tap is about. */
  at: number;
  sure: boolean;
  /** Someone knows that it is done, so a small reminder is enough. */
  seen: boolean;
  /** Someone said that it is still full, so nobody knows since when. */
  told: boolean;
}

/** What someone taps about the dishes: I know, they are out, or they are still in. */
export type Dishes = { at: number; action: 'seen' | 'emptied' } | { action: 'full' };

export interface LightNote { roomIds: string[]; names: string[]; hours: number; cost: number }

export interface SourceStatus { id: string; name: string; ok: boolean; at: number | null; detail: string }

/** `mac`: whether WattF can keep this computer awake. `awake`: whether it does so now. */
export interface Background { missed: number; mac: boolean; awake: boolean }

/** The last seven days of the logbook, the oldest first. `days`: whether something went wrong, null before there was a logbook. */
export interface LogbookWeek { days: number[]; rows: { name: string; how: string; days: (boolean | null)[] }[]; title: string; text: string; /** Everything that Claude needs to find out more. Without names and addresses. */ copy: string }

/** The version of WattF itself. `newest` is null while nobody knows whether there is a newer one. */
export interface Version { at: number; newest: boolean | null; /** When the newer version was made. */ next: number | null; /** null when this computer cannot install one by itself. */ update: Update | null }
export interface Update { phase: 'ready' | 'busy' | 'failed'; /** Why the last attempt failed. */ problem: string }

/** `at`: when a phone last delivered the list. `count`: appointments still to come. `problem`: why the last delivery was refused. */
export interface Calendar { linked: boolean; at: number | null; count: number; age: 'fresh' | 'old' | 'expired'; problem: string | null }

/** `count`: collections still to come. `until`: the last day in the list, null without a list. `notice`: what has to be put outside now. `back`: what stands empty at the street. */
export interface Bins { count: number; next: BinDay | null; until: string | null; notice: BinDay | null; back: BinDay | null }

/** `key`: whether there is a key for the traffic. `notices`: who has to leave soon or now, the first to go first. */
export interface Trips { key: boolean; list: (Omit<Trip, 'from' | 'to' | 'once'> & { from: string; to: string; next: Next | null })[]; notices: TripNotice[] }

/** The heating in the last finished month, next to the same month a year earlier. */
export interface HeatYear {
  /** Such as "2026-11". */
  month: string;
  /** kWh that the maker tells. */
  kwh: number;
  /** kWh of a year earlier, converted to the weather of this year. An estimate. */
  before: number;
  /** 0.2 is a fifth more than a year earlier. */
  share: number;
  /** Euros that the difference costs. null without prices. */
  extra: number | null;
  /** `same` when the difference is no larger than chance. */
  verdict: 'more' | 'less' | 'same';
  /** Clear and recent enough for a message. */
  tell: boolean;
}

export interface State {
  now: number;
  demo: { day: string | null; hour: number | null; /** The example stands on a real date, so the sky is that of that date. */ dated?: boolean } | null;
  settings: Settings;
  contract: { id: string; name: string; dynamic: boolean; markup: number; tax: number; netting: boolean };
  prices: PriceSlot[];
  /** What one more kWh cost in the last hours, oldest first. */
  past: Pick<Slice, 'start' | 'end' | 'price'>[];
  weather: WeatherHour | null;
  /** The weather for the next 24 hours. */
  outlook: WeatherHour[];
  /** Rain and bad weather ahead, the most important first. */
  outside: WeatherNote[];
  /** What to do because of the weather, the most urgent first. */
  sky: SkyTip[];
  /** What happens to the clock tonight, on the day before it changes. */
  clockChange: string | null;
  /** Whether to wear a jacket today. null without a forecast. */
  jacket: Jacket | null;
  money: Money;
  /** null when no device can show whether a tip was followed. */
  saved: Saved | null;
  /** null as long as the meter or the prices do not cover the whole of yesterday. */
  recap: Recap | null;
  plan: Plan;
  shower: ShowerTip | null;
  /** What the family calendar says about the coming hours. */
  agenda: Reminder[];
  /** The calendar that a phone delivers. null in the imagined home. */
  calendar: Calendar | null;
  bins: Bins;
  /** What the family must not forget. */
  tasks: Tasks;
  /** Who did which chore. */
  points: Points;
  /** When someone has to leave to be on time. */
  trips: Trips;
  heating: HeatingTip | null;
  /** What became of a yes to that question. null in the imagined household. */
  shift: HeatingShift | null;
  /** null without a comparable month, or without the weather of both. */
  heatYear: HeatYear | null;
  boost: BoostState | null;
  finish: Finish | null;
  devices: Device[];
  /** Watts through the meter: from the grid is positive, back to the grid negative. */
  net: number | null;
  /** Watts used inside the house. null when the solar production is unknown. */
  use: number | null;
  /** Watts that no device accounts for. */
  rest: number | null;
  lights: LightNote | null;
  /** null when WattF does not choose between reading on and stopping. `missed`: minutes of today without readings. */
  background: Background | null;
  /** There are Daikin devices that WattF can operate, if someone turns that on in the settings. */
  climate: boolean;
  /** Rain per five minutes for the next two hours. null when that is not known. */
  rain: RainStep[] | null;
  sources: SourceStatus[];
  /** null when WattF does not know its own version. */
  version: Version | null;
  /** When someone last fetched a copy of the readings. null where there is nothing to keep. */
  backup: { at: number | null } | null;
  /** Whether someone can add an appliance by name. */
  adds: boolean;
  /** Whether this WattF keeps a logbook. */
  logbook: boolean;
}
