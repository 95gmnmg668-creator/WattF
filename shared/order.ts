/** The devices in the order someone gave them. What nobody has placed yet comes last. */
export function arrange<T extends { id: string }>(items: T[], order: string[]): T[] {
  const place = new Map(order.map((id, i) => [id, i]));
  return [...items].sort((a, b) => (place.get(a.id) ?? order.length) - (place.get(b.id) ?? order.length));
}

/** Devices that someone can operate through WattF come first. The others can only be looked at, for now or for good. */
export const split = <T extends { control?: unknown }>(items: T[]) => ({ operate: items.filter((d) => d.control), look: items.filter((d) => !d.control) });

/** The order after `id` moved to position `to` among `shown`. What is not on the screen now, such as a device that is not linked for a while, keeps its place. */
export function moved(order: string[], shown: string[], id: string, to: number): string[] {
  const all = [...order, ...shown.filter((x) => !order.includes(x))].filter((x) => x !== id), others = shown.filter((x) => x !== id);
  const next = others[to], last = others.at(-1);
  all.splice(next != null ? all.indexOf(next) : last != null ? all.indexOf(last) + 1 : 0, 0, id);
  return all;
}
