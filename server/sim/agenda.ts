import type { Appointment } from '../../shared/agenda.ts';
import { HOUR, startOfDay } from '../../shared/time.ts';

/** The calendar of the imagined household, the same every day. The people do not exist. */
export const PEOPLE = ['Robin', 'Sam', 'Kim'];
const DAY: [hour: number, title: string][] = [[10, 'Tandarts Sam'], [14.5, 'Kapper Robin'], [16.5, 'Voetbaltraining Sam'], [19, 'Yoga Kim']];

export const exampleAgenda = (now: number): Appointment[] => DAY.map(([hour, title]) => ({ start: startOfDay(now) + hour * HOUR, title }));
