import type { Link } from '../config.ts';
import type { TokenStore } from '../tokens.ts';
import { daikin } from './daikin.ts';
import { homeassistant } from './homeassistant.ts';
import { homeconnect } from './homeconnect.ts';
import { homewizard } from './homewizard.ts';
import { hue } from './hue.ts';
import { huesync } from './huesync.ts';
import { onecta } from './onecta.ts';
import { playstation } from './playstation.ts';
import { solaredge } from './solaredge.ts';
import { solaredgeCloud } from './solaredge-cloud.ts';
import type { Adapter } from './types.ts';
import { webos } from './webos.ts';

export function createAdapter(link: Link, tokens: TokenStore): Adapter {
  switch (link.type) {
    case 'homewizard': return homewizard(link);
    case 'solaredge': return solaredge(link);
    case 'solaredge-cloud': return solaredgeCloud(link, tokens);
    case 'hue': return hue(link);
    case 'homeconnect': return homeconnect(link, tokens);
    case 'daikin': return daikin(link);
    case 'onecta': return onecta(link, tokens);
    case 'webos': return webos(link, tokens);
    case 'playstation': return playstation(link);
    case 'huesync': return huesync(link);
    case 'homeassistant': return homeassistant(link);
  }
}
