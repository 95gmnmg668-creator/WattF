import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { draw, MOST_VIA, nearest, toPixel, toPoint, type Ground, type Point, type RoadMap, type Way } from '../../shared/map.ts';
import { findRoad } from './source.ts';

/** How near a finger has to come to a point to take it away, and to a road to choose it, in pixels. */
const FINGER = 22, REACH = 40;
const GROUND: Ground[] = ['town', 'wood', 'water'], WAYS: Way[] = ['road', 'main', 'motorway'];
const fine = (n: number) => Math.round(n * 1e5) / 1e5;
const mins = (seconds: number) => Math.round(seconds / 60);

/** The road that WattF counts with. Who drives another way taps where they pass. */
export function RouteMap({ from, to, via, setVia }: { from: string; to: string; via: Point[]; setVia: (via: Point[]) => void }) {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0), [road, setRoad] = useState<RoadMap | null>(null), [wrong, setWrong] = useState<string | null>(null), [answered, setAnswered] = useState<string | null>(null), [hint, setHint] = useState<string | null>(null);
  const height = Math.round(Math.max(260, Math.min(380, width * 0.55))), points = JSON.stringify(via), busy = answered !== points;
  useLayoutEffect(() => setWidth(Math.min(1200, Math.round(box.current!.clientWidth))), []);
  useEffect(() => {
    if (width < 240) return;
    const stop = new AbortController();
    void findRoad({ from, to, via: JSON.parse(points) as Point[], width, height }, stop.signal).then((found) => {
      if (stop.signal.aborted) return;
      setAnswered(points);
      if (typeof found === 'string') setWrong(found); else { setWrong(null); setRoad(found); }
    });
    return () => stop.abort();
  }, [from, to, points, width, height]);

  const tap = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!road) return;
    const { view, picture } = road, size = e.currentTarget.getBoundingClientRect(), at: [number, number] = [((e.clientX - size.left) / size.width) * view.width, ((e.clientY - size.top) / size.height) * view.height];
    const far = via.map((p) => { const [x, y] = toPixel(p, view); return Math.hypot(x - at[0], y - at[1]); }), hit = far.findIndex((d) => d <= FINGER && d === Math.min(...far));
    setHint(null);
    if (hit >= 0) return setVia(via.toSpliced(hit, 1));
    if (via.length >= MOST_VIA) return setHint(`Meer dan ${MOST_VIA} punten kan niet. Haal er eerst een weg.`);
    const spot = picture ? nearest([...WAYS.flatMap((w) => picture.ways[w]), road.fast.line, ...(road.own ? [road.own.line] : [])], at, REACH) : at;
    if (!spot) return setHint('Hier loopt geen weg. Tik op een weg.');
    const { lat, lon } = toPoint(spot, view);
    setVia([...via, { lat: fine(lat), lon: fine(lon) }]);
  };

  const own = via.length ? road?.own : null, main = own ?? road?.fast;
  return (
    <fieldset className="way">
      <legend>Is dit je weg?</legend>
      <p className="lead" role="status">{hint ?? (busy ? 'WattF zoekt de weg op.' : !road || wrong ? '' : own ? via.length < MOST_VIA ? 'WattF rekent met jouw weg. Klopt hij nog niet? Tik nog een punt aan.' : 'WattF rekent met jouw weg.' : 'Dit is de snelste. Rijd je anders? Tik op de kaart waar je langs komt.')}</p>
      <div ref={box} className="map" style={road ? undefined : { height }} aria-busy={busy}>
        {road && (
          <svg viewBox={`0 0 ${road.view.width} ${road.view.height}`} role="img" aria-label={`Kaart met ${own ? 'jouw weg' : 'de snelste weg'}, meestal ${mins(main!.seconds)} minuten`} onClick={tap}>
            <Background road={road} avoid={middle(main!.line)} />
            {own && <path className="other" d={draw(road.fast.line)} />}
            <path className="route" d={draw(main!.line)} />
            {[main!.line.slice(0, 2), main!.line.slice(-2)].map(([x, y], i) => <circle key={i} className="end" cx={x} cy={y} r="7" />)}
            {via.map((p) => { const [x, y] = toPixel(p, road.view); return <circle key={`${p.lat},${p.lon}`} className="via" cx={x} cy={y} r="8" />; })}
            <text className="time" x={middle(main!.line)[0]} y={middle(main!.line)[1] - 12}>{mins(main!.seconds)} min</text>
          </svg>
        )}
        {road?.picture && <small>Kaart: Kadaster</small>}
      </div>
      {road && !road.picture && !wrong && <p>De kaart zelf komt nu niet door. Je weg staat er wel.</p>}
      {wrong && <p role="alert">{wrong}</p>}
      {via.length > 0 && <div className="link"><button type="button" onClick={() => { setHint(null); setVia([]); }}>Toch de snelste</button><p>Tik op een punt om het weg te halen.</p></div>}
    </fieldset>
  );
}

/** The point halfway a line, kept away from the edges, for the time beside it. */
function middle(line: number[]): [number, number] {
  let length = 0;
  const parts = line.length / 2 - 1, size = (i: number) => Math.hypot(line[2 * i + 2]! - line[2 * i]!, line[2 * i + 3]! - line[2 * i + 1]!);
  for (let i = 0; i < parts; i++) length += size(i);
  let i = 0;
  for (let gone = 0; i < parts - 1 && gone + size(i) < length / 2; i++) gone += size(i);
  return [line[2 * i]!, Math.max(32, line[2 * i + 1]!)];
}

function Background({ road: { picture }, avoid: [ax, ay] }: { road: RoadMap; avoid: [number, number] }) {
  const lines = useMemo(() => picture && (
    <>
      {GROUND.map((g) => <path key={g} className={g} d={picture.ground[g].map((rings) => rings.map((r) => draw(r, true)).join('')).join('')} />)}
      {WAYS.map((w) => <path key={w} className={w} d={picture.ways[w].map((l) => draw(l)).join('')} />)}
    </>
  ), [picture]);
  return <>{lines}{picture?.names.filter((n) => Math.abs(n.x - ax) > n.text.length * 4 + 36 || Math.abs(n.y - ay + 12) > 20).map((n) => <text key={`${n.text}${n.x}`} className={n.road ? 'number' : undefined} x={n.x} y={n.y}>{n.text}</text>)}</>;
}
