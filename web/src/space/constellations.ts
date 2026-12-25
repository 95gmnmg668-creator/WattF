import lines from './constellations.json';

export interface Sign { id: string; name: string; text: string; lines: number[][][] }
const of = (id: keyof typeof lines, name: string, text: string): Sign => ({ id, name, text, lines: lines[id] });

/** The well-known ones that can be seen from the Netherlands. */
export const SIGNS: Sign[] = [
  of('Ori', 'Orion', 'De jager van de winterhemel. Linksboven gloeit Betelgeuze oranje. Onder de gordel hangt een nevel waarin nu sterren ontstaan.'),
  of('UMa', 'Grote Beer', 'De zeven felste sterren vormen de Steelpan. In Nederland gaat die nooit onder.'),
  of('UMi', 'Kleine Beer', 'Aan het eind van de staart staat de Poolster. De hele hemel draait om dat punt.'),
  of('Cas', 'Cassiopeia', 'Vijf sterren in de vorm van een W. Hij staat altijd tegenover de Steelpan en gaat hier nooit onder.'),
  of('Cyg', 'Zwaan', 'Een groot kruis dat langs de Melkweg vliegt. De felle ster in de staart is Deneb.'),
  of('Lyr', 'Lier', 'Klein, maar met Wega als een van de felste sterren van de hemel.'),
  of('Aql', 'Arend', 'De felle ster Altair vormt met Wega en Deneb de Zomerdriehoek.'),
  of('Leo', 'Leeuw', 'Zijn kop is een omgekeerd vraagteken, met de ster Regulus als punt. Hij hoort bij de lente.'),
  of('Tau', 'Stier', 'Het oranje oog is Aldebaran. Vlakbij staan de Plejaden, een groepje jonge sterren.'),
  of('Gem', 'Tweelingen', 'Castor en Pollux staan als twee hoofden naast elkaar. Half december lijken hier de Geminiden vandaan te komen.'),
  of('Peg', 'Pegasus', 'Het lijf van het paard is een groot, bijna leeg vierkant van vier sterren.'),
  of('Sco', 'Schorpioen', 'Het rode hart is Antares. In Nederland komt alleen de bovenkant boven de horizon.')
];
