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

Real: the direction of every planet, the sunlight, the stars and the Milky Way. Not real: distances and sizes, which are squeezed so that there is something to see, and the side that Jupiter shows.

Measured: mountains, craters and the rings. Drawn on top of that when you are close: the smallest bumps and ringlets, the edges of the clouds, and the swirls and the drifting of the clouds on Venus and the large planets.
