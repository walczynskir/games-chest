export const defaultResistance = 3;
export const maxResistance = 10;
export const validResistance = value => Number.isInteger(value) && value >= 0 && value <= maxResistance;
export const tightness = level => Math.max(0, level - defaultResistance) / (maxResistance - defaultResistance);

// At 3/10 keep the original curve. At 10/10 the tile follows half a cell
// for a full cell of travel. The move threshold always uses raw travel.
export function dragFraction(travel, level) {
  const tension = level / 30;
  // Resist tiny motions at rest, then smoothly rejoin the full-stroke curve.
  travel *= 1 - tightness(level) * Math.max(0, 1 - travel) ** 4;
  return Math.min(1, (1 - tension) * travel / (1 + tension * travel));
}

export function releaseMotion(fraction, level) {
  if (level === 0) return { duration: 145 * fraction, easing: 'ease-out' };
  // A tight tile builds pressure on click and brakes inside the slot.
  // A drag already in motion needs neither a second wind-up nor a long tail.
  const fit = tightness(level);
  const pull = .18 + .03 * level;
  const start = .08 * (1 - fit) + .4 * fit * Math.min(1, 6 * (1 - fraction));
  const brake = .23 + .34 * fit;
  const rebound = 1 + Math.min(level, 3) * .06 - .42 * fit;
  const remaining = Math.sqrt(fraction);
  return {
    duration: (80 + 10 * level) * (1 - fit * (1 - remaining)) + 130 * remaining,
    easing: `cubic-bezier(${pull}, ${start}, ${brake}, ${rebound})`,
  };
}
