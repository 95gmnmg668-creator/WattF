import { parseMeaning, question } from '../../shared/voice/meaning.ts';
import { understand } from '../../shared/voice/understand.ts';
import type { Sample } from './claude.ts';

/**
 * Sentences that the fixed rules do not know, with the meanings that count as right. The first group was written by
 * Claude. The other two come from people: MASSIVE 1.1 by Amazon, CC BY 4.0, Dutch part, some shortened.
 */
export const TRIALS: [string, ...string[]][] = [
  ['probeer wat stroom te sparen', 'zuinig', 'streng'], ['ik wil een lagere rekening', 'zuinig', 'streng', 'today'], ['doe een beetje rustig aan met stroom', 'zuinig'],
  ['het is hier koud', 'comfort', 'unknown'], ['wat kan ik doen voor een lagere rekening', 'today', 'setup'], ['waar let ik vandaag op', 'today', 'forecast'],
  ['regel iets handigs voor de nacht', 'setup'], ['wat verwacht je voor morgen', 'forecast'], ['droger nu of straks', 'when'], ['wat gaat er nu doorheen', 'cost', 'status'],
  ['hoeveel euro is het vandaag al', 'cost'], ['brandt er nog ergens licht', 'status'], ['het mag thuis wel een tandje minder', 'zuinig'], ['ik wil niet schrikken van de rekening', 'zuinig', 'today', 'streng'],

  ['ik zie niks', 'switch', 'unknown'], ['geef mij duisternis', 'switch'], ['gedurende de dag moeten alle lampen uitgeschakeld zijn', 'switch', 'unknown'], ['ik heb geen licht nodig', 'switch'], ['het is te donker', 'switch', 'unknown'],
  ['tijd om te gaan slapen', 'switch', 'unknown'], ['het is aangenaam vandaag', 'unknown'], ['kan ik sandalen dragen', 'forecast'], ['moet ik mijn zonnebril meenemen', 'forecast'], ['zal het mooi zijn vandaag', 'forecast'],

  ['bestel een pizza', 'unknown'], ['maak een kopje koffie', 'unknown'], ['start de stofzuiger', 'unknown'], ['zet het stopcontact uit', 'unknown'], ['vertel me een grap', 'unknown'], ['hoe hoog is de eiffeltoren', 'unknown'],
  ['bel mijn moeder', 'unknown'], ['wat is de hoofdstad van peru', 'unknown'], ['speel een spelletje met mij', 'unknown'], ['hoeveel is twaalf keer acht', 'unknown'], ['ik ben moe', 'unknown'], ['wie heeft de telefoon uitgevonden', 'unknown'],
  ['vind een feestje in de buurt', 'unknown'], ['dank je wel voor je hulp', 'unknown'], ['wat betekent zuinigheid', 'unknown'], ['laat maar zien wat je kunt', 'help', 'unknown']
];
const ROOMS = ['Kamer A', 'Kamer B', 'Woonkamer'];

const SAID: Record<string, string> = { unknown: 'niet begrepen', switch: 'aan of uit', prefer: 'voorkeur', when: 'tijdstip', cost: 'kosten', forecast: 'voorspelling', today: 'vandaag doen', setup: 'instellen', status: 'wat staat aan', help: 'hulp', streng: 'zo zuinig mogelijk' };

export interface Outcome { sentence: string; got: string; ok: boolean; /** An order or a level was heard where none was meant. */ acted: boolean }

/** Resolves false when Claude stopped answering. Three at a time, and it ends after a refusal. */
export async function measure(sample: Sample, each: (o: Outcome) => void): Promise<boolean> {
  const queue = TRIALS.filter(([s]) => { const m = understand(s, ROOMS); return m.intent === 'unsure' && m.reason === 'unknown'; });
  let failed = false;
  const work = async () => {
    for (let next = queue.shift(); next && !failed; next = queue.shift()) {
      const [sentence, ...right] = next;
      try {
        const m = parseMeaning(await sample.json(question(sentence, ROOMS), { modelTier: 'default' }), ROOMS), got = !m ? 'unknown' : m.intent === 'level' ? m.level : m.intent, ok = right.includes(got);
        each({ sentence, got: SAID[got] ?? got, ok, acted: !ok && !!m && (m.intent === 'switch' || m.intent === 'level' || m.intent === 'prefer') });
      } catch (e) {
        // an unreadable answer counts as not understood, a refusal ends the run
        if (['not_granted', 'rate_limited', 'dismissed'].includes((e as { code?: string })?.code ?? '')) failed = true;
        else each({ sentence, got: SAID.unknown!, ok: right.includes('unknown'), acted: false });
      }
    }
  };
  await Promise.all([work(), work(), work()]);
  return !failed;
}
