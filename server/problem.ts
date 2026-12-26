import { z } from 'zod';

const SILENT = /ECONNREFUSED|ECONNRESET|EHOSTUNREACH|EHOSTDOWN|ETIMEDOUT|ENETUNREACH|EPIPE|hang up|timeout|timed out|geen antwoord|niet bereiken|verbroken/i;

/** Turns an error into something a person can act on. null when the device simply does not answer. */
export function problemIn(error: unknown): string | null {
  if (error instanceof z.ZodError || error instanceof SyntaxError) return 'Onbekend antwoord. Klopt het adres?';
  const text = error instanceof Error ? `${(error as NodeJS.ErrnoException).code ?? ''} ${error.message} ${error.cause instanceof Error ? error.cause.message : ''}` : String(error);
  if (/hangt op/.test(text)) return 'De omvormer verbreekt de verbinding. Kijk in docs/aansluiten.md bij SolarEdge.';
  if (/geen lokale verbinding/.test(text)) return 'Deze airco biedt geen lokale verbinding. Verbind hem via Home Assistant.';
  if (/daglimiet/.test(text)) return 'Daikin geeft even geen gegevens meer. WattF probeert het later vanzelf opnieuw.';
  if (/maandlimiet/.test(text)) return 'SolarEdge geeft deze maand geen gegevens meer. WattF probeert het later vanzelf opnieuw.';
  if (/gespaard/.test(text)) return 'WattF leest Daikin nu eens per uur, zodat er vandaag ruimte blijft om te bedienen.';
  if (SILENT.test(text)) return null;
  if (/ENOTFOUND|EAI_AGAIN/.test(text)) return 'Dit adres bestaat niet';
  if (/\b40[13]\b/.test(text)) return 'Geen toegang. Koppel het apparaat opnieuw.';
  if (/koppel/.test(text)) return text.includes('opnieuw') ? 'De koppeling is verlopen. Koppel het apparaat opnieuw.' : 'De koppeling is nog niet afgemaakt';
  return 'Uitlezen lukt niet';
}
