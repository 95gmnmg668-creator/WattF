// Links LG televisions for `npm run meter -- tv`, one after the other.
import { baseUrl, isHome } from './adapters/http.ts';
import { webos } from './adapters/webos.ts';
import type { TvAddress } from './adapters/webos-session.ts';
import { pairTv } from './connect.ts';
import { problemIn } from './problem.ts';
import type { TokenStore } from './tokens.ts';

/** `control`: someone may switch it off on the screen. */
export type Tv = TvAddress & { name: string; control: boolean };

interface Talk { ask: (question: string) => Promise<string>; say: (line: string) => void }

export const mayTurnOff = async (ask: Talk['ask']) => /^ja$/i.test((await ask('Mag je deze tv uitzetten vanaf het scherm van WattF? Typ ja, of druk op Enter voor alleen meekijken: ')).trim());

/** Asks for one television after another. The same address again replaces what was known about it. */
export async function linkTvs(known: Tv[], tokens: TokenStore, { ask, say }: Talk, pair = pairTv): Promise<Tv[]> {
  const tvs = [...known];
  for (let first = true; ; first = false) {
    const host = (await ask(first ? 'Zet je LG-tv aan. IP-adres van die tv: ' : 'Nog een LG-tv? Zet hem aan en vul het IP-adres in, of druk op Enter als je klaar bent: ')).trim();
    if (!host) return tvs;
    try {
      if (!isHome(new URL(baseUrl(host, 'https')).hostname)) throw new Error('dit adres ligt niet in je eigen netwerk');
      const index = tvs.findIndex((t) => t.host === host), before = tvs[index], address: TvAddress = { ...before, host };
      await pair(address, tokens);
      await webos(address, tokens).read();
      const suggestion = before?.name ?? `Tv ${tvs.length + 1}`, name = (await ask(`Hoe noem je deze tv? Enter voor ${suggestion}: `)).trim() || suggestion;
      const tv = { ...address, name, control: await mayTurnOff(ask) };
      if (before) tvs[index] = tv; else tvs.push(tv);
      say(`Gelukt. ${name} is gekoppeld${tv.control ? '. Uitzetten kan bij Apparaten, WattF doet dat nooit vanzelf.' : ' en WattF kijkt alleen mee.'}`);
    } catch (e) {
      const text = e instanceof Error ? e.message : '';
      say(`Niet gelukt: ${/netwerk|toestemming/.test(text) ? text : problemIn(e) ?? 'de tv antwoordt niet. Kijk of hij aanstaat, of het adres klopt en of je router hem op het thuisnetwerk toelaat'}.`);
    }
  }
}
