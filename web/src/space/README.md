The solar system behind the small picture on the Nu screen. It is loaded only after a tap.

- `maps/` and `maps/fine/`. The first are loaded for all planets at once, the sharp ones only for the planet you are looking at. All were made smaller; the credits on the screen must stay visible.
  - Venus, Jupiter, Saturn, Uranus, Neptune, the sun, and the clouds and water of the earth: [Solar System Scope](https://www.solarsystemscope.com/textures), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), taken from the examples of Qt 3D 6.4.2. The poles of Mercury come from there too.
  - `mars*`: USGS Astrogeology, colour mosaic of the Viking orbiters and heights of MOLA (NASA), public domain. Changed: the false blue of the dark plains became brown, heights nine times too steep.
  - `mercury*`: USGS Astrogeology, mosaic and heights of MESSENGER (NASA), public domain. Changed: tinted, heights five times too steep.
  - `moon-relief`: heights of LOLA (NASA) through USGS Astrogeology, public domain. Three times too steep.
  - `moon.webp`: by Ruslan Kabatsayev from pictures of LROC WAC (NASA), taken from Stellarium, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Changed: more contrast and a warmer tint. The changed pictures, here and in `fine/`, fall under the same licence and not under the MIT licence of WattF.
  - `earth.webp`, `earth-night.webp`, `earth-relief.jpg`: NASA Blue Marble, city lights and heights, public domain, taken from three-globe 2.45.7. Changed: the bottom of the sea is made less visible, of the lights only the brightest are left.
  - `rings.png`: one line through the rings, 74,794 to 137,035 km from the middle, from a Cassini mosaic of NASA / JPL / Space Science Institute, public domain, measured out by the makers of wakusei-planets 1.5.1 (MIT).
- `stars.json`: 5,044 stars from [d3-celestial](https://github.com/ofrohn/d3-celestial) 0.7.35, © Olaf Frohn, BSD 3-Clause (`stars.LICENSE`). Each is right ascension, declination, magnitude, colour.
- `constellations.json`: the lines of twelve constellations, from the same source and under the same licence. Only the well-known ones that can be seen from the Netherlands were kept.

- `far/`: photographs of nebulae and galaxies, with their place in the sky. The sharp ones, made smaller and with faded edges, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/):
  - `orion-hubble` ([heic0601a](https://esahubble.org/images/heic0601a/)), `crab` ([heic0515a](https://esahubble.org/images/heic0515a/)), `ring` ([heic1310a](https://esahubble.org/images/heic1310a/)) and `pillars` ([heic1501a](https://esahubble.org/images/heic1501a/), shown upright instead of as it stands in the sky): NASA, ESA/Hubble; the full credit of each is in `far.ts` and on the screen.
  - `horsehead-sharp` ([noao0126a](https://noirlab.edu/public/images/noao0126a/)), `rosette-sharp` ([noirlab2424a](https://noirlab.edu/public/images/noirlab2424a/)), `pleiades-sharp` ([noao-m45](https://noirlab.edu/public/images/noao-m45/)) and `andromeda-sharp` ([noao-m31](https://noirlab.edu/public/images/noao-m31/)): NOIRLab, credits in `far.ts`. Changed: the empty sky made black; of `andromeda-sharp` only the detail was kept, on top of the colours of the wide picture (`andromeda`, CC BY 3.0).
  - `helix` ([eso0907a](https://www.eso.org/public/images/eso0907a/)): ESO.

  `carina`: [Carina Nebula Complex](https://science.nasa.gov/asset/roman/carina-nebula-complex/), one of the first pictures of the Roman space telescope. NASA, STScI, Caltech/IPAC; image processing Joseph DePasquale, Alyssa Pagan (STScI), Robert Hurt (Caltech/IPAC), Dario Fadda (STScI), Maxime Rizzo (NASA Goddard). Not under copyright in the United States according to the [guidelines of NASA](https://www.nasa.gov/nasa-brand-center/images-and-media/), which ask for the credit. Infrared light, shown upright. Its place was measured with six catalogue stars in the picture.

  The others were all taken from [Stellarium](https://github.com/Stellarium/stellarium) (`nebulae/default`, `CREDITS.md`). Changed: saved as webp, edges faded; `small/` holds round cut-outs. They fall under their own licences and not under the MIT licence of WattF, and the name of the maker must stay on the screen.
  - `orion`, `pleiades`, `triangulum`: HG731GZ, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). `andromeda`: LEE ang HG731GZ, CC BY 3.0.
  - `horsehead`: Manuel Peitsch, edited by Sun Shuwei, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  - `eagle`: Sun Gang, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The changed pictures here fall under the same licences.
  - `veil`: Jose Mtanous, `bode`: Kees Scherer, edited by Sun Shuwei: public domain. `needle`: Ken Crawford, free for any purpose.

- `small/`: portraits of the sun, the planets and the moon for the row at the bottom, drawn by this app itself from the maps in `maps/`.
- `craft/`: ten of the eleven spacecraft, made from models in [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources), free and without copyright; NASA must be named as the source ([guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/)). Used: Parker Solar Probe, International Space Station (D, IGOAL), Hubble Space Telescope (A), James Webb Space Telescope (B), Nancy Grace Roman Space Telescope (B), Mars Reconnaissance Orbiter (C), Juno (A), Cassini-Huygens (A, without Huygens) and Voyager Probe (B). Changed: fewer triangles for the station and Webb, all pictures of one model packed into one, soft shadows reckoned out beforehand, some colours, and the logos and most lettering of agencies painted over, because logos do not fall under that. `small/` holds portraits of the same models.
- `craft/orion.json`: Orion, drawn by ourselves for WattF. The capsule that NASA offers is for 3D printing and has no service module or wings.
- The orbit of the ISS comes from [CelesTrak](https://celestrak.org) through the server (`server/sources/station.ts`), at most every eight hours and only when someone opens the sky ([usage policy](https://celestrak.org/usage-policy.php)). Your town is not in the question. The place is reckoned out with [satellite.js](https://github.com/shashwatak/satellite-js) (MIT) in `shared/station.ts`.
- `artemis.json`: the path of Artemis II, from the ephemeris file (CCSDS OEM, created 2 April 2026 by NASA/JSC/FOD/FDO) that NASA published during the flight, taken over through the copy in [orion-watch](https://github.com/abhi183/orion-watch). Only NASA's numbers were used, none of that project's code. The path was still partly a prediction then; its farthest point is 5 km from what NASA reported afterwards. The reconstructed path is at [NAIF](https://naif.jpl.nasa.gov/pub/naif/ARTEMIS/kernels/spk/): `node scripts/artemis.mjs EM2_FODNAVBET_revF_PUBLIC.oem` puts that one in.
  - The Voyagers (`voyager.ts`): the directions are those of heavens-above and theskylive. Voyager 1 is reckoned on from 18 November 2026, when it was one light-day away; Voyager 2 from the table of heavens-above. The dish points at the earth, as in reality.
  - The others stand next to their planet, but not where they are at this moment. Webb and Roman stand beyond the earth, seen from the sun, much closer than in reality. Cassini no longer exists.
  - Not real for any of them: the size, how much light there is to see them by, and how they are turned.

Real: the direction of every planet, the sunlight, the stars and the Milky Way. Not real: distances and sizes, which are squeezed so that there is something to see, and the side that Jupiter shows.

The sky above you (`overhead.ts`) is reckoned for the middle of the Netherlands. Real: the place of every star, planet and constellation, the light on the moon, and where the horizon is. Not real: the hills, and the size of the moon, which is drawn more than six times too large. A planet next to it moves over, so that it keeps its real distance to the edge of the moon. When something is shown in one line (a conjunction), the directions from the earth are real, and the planets stand somewhere else than in the solar system.

Measured: mountains, craters and the rings. Drawn on top of that when you are close: the smallest bumps and ringlets, the edges of the clouds, and the swirls and the drifting of the clouds on Venus and the large planets.

## Which file does what

- `space.ts`: the scene, the flights and the loop. `overhead.ts` is the sky above you, `house.ts` the landscape in it.
- `maps.ts` brings in pictures and cleans them up, `backdrop.ts` draws the stars and the Milky Way, `shaders.ts` everything that shines.
- `angles.ts` chooses a good side to look from, `momentum.ts` keeps turning fluent, `hands.ts` listens to fingers and mouse, `names.ts` places the names.
- `bodies.ts`, `craft.ts`, `far.ts` and `constellations.ts` hold the data and the Dutch words. How a spacecraft stands is in `craft.ts`; `berths.ts` works it out and `hangar.ts` draws it.
