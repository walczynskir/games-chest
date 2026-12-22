// Keep the original integer units in saves and backups. One unit is now
// half a step on the displayed 0–10 scale, so all old settings are exact.
const previousMax = 10;
export const defaultResistance = previousMax;
export const maxResistance = 2 * previousMax;
export const validResistance = value => Number.isInteger(value) && value >= 0 && value <= maxResistance;
export const tightness = level => Math.min(1, Math.max(0, level - 3) / (previousMax - 3));

export function resistanceLevels(language) {
  const numbers = new Intl.NumberFormat(language, { numberingSystem: 'latn' });
  return Array.from({ length: maxResistance + 1 }, (_, value) => ({
    value, label: numbers.format(value / 2) + ' / ' + maxResistance / 2,
  }));
}

// Position under the finger before the empty slot starts pulling the tile.
export function dragFraction(travel, level) {
  const tension = level / 30;
  // Resist tiny motions at rest, then smoothly rejoin the full-stroke curve.
  travel *= 1 - tightness(level) * Math.max(0, 1 - travel) ** 4;
  return Math.min(1, (1 - tension) * travel / (1 + tension * travel));
}

export const pullDuration = 145;

export function releaseMotion(fraction, level, returning = false) {
  if (level === 0) return { duration: 145 * fraction, easing: 'ease-out' };
  // A tight tile builds pressure on click and brakes inside the slot.
  // A drag already in motion needs neither a second wind-up nor a long tail.
  const fit = tightness(level);
  const pull = .18 + .03 * level;
  // Stronger resistance leaves the tile closer to its starting point
  // at the same finger travel. Keep the quick release for a full drag.
  const sliding = Math.min(1, (6 + Math.max(0, level - previousMax)) * (1 - fraction));
  const start = .08 * (1 - fit) + .4 * fit * sliding;
  const brake = .23 + .14 * fit;
  const rebound = 1 + Math.min(level, 3) * .06 - .42 * fit;
  const remaining = Math.sqrt(fraction);
  const duration = (80 + 10 * level) * (1 - fit * (1 - remaining)) + 130 * remaining;
  // Releasing midway through the pull should finish it without another slow start.
  if (!returning && sliding === 1) {
    return { duration: pullDuration * remaining, easing: 'cubic-bezier(.22, .58, .38, 1)' };
  }
  return {
    duration,
    easing: `cubic-bezier(${pull}, ${start}, ${brake}, ${rebound})`,
  };
}
