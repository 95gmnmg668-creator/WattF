export async function getJson(url: string, headers: Record<string, string> = {}, patience = 15_000): Promise<unknown> {
  const res = await fetch(url, { headers: { accept: 'application/json', ...headers }, signal: AbortSignal.timeout(patience) });
  if (!res.ok) throw new Error(`${new URL(url).host} gaf status ${res.status}`);
  return res.json();
}
