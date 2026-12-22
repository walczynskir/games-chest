// Keep the original integer units in saves and backups. One unit is now
// half a step on the displayed 0–10 scale, so all old settings are exact.
const previousMax = 10;
export const defaultResistance = previousMax;
export const maxResistance = 2 * previousMax;
export const validResistance = value => Number.isInteger(value) && value >= 0 && value <= maxResistance;
export const tightness = level => Math.min(1, Math.max(0, level - 3) / (previousMax - 3));
// Only the upper half adds weight to the pull. The original 0–5 stays intact.
const extraWeight = level => Math.max(0, level - previousMax) / (maxResistance - previousMax);
export const pullDuration = level => 145 + 210 * extraWeight(level);

export function resistanceLevels(language) {
  const numbers = new Intl.NumberFormat(language, { numberingSystem: 'latn' });
  return Array.from({ length: maxResistance + 1 }, (_, value) => ({
    value, label: numbers.format(value / 2) + ' / ' + maxResistance / 2,
  }));
}

// Position under the finger before the empty slot starts pulling the tile.
export function dragFraction(travel, level) {
  const tension = level / 30 + extraWeight(level) / 6;
  // Resist tiny motions at rest, then smoothly rejoin the full-stroke curve.
  travel *= 1 - tightness(level) * Math.max(0, 1 - travel) ** 4;
  return Math.min(1, (1 - tension) * travel / (1 + tension * travel));
}

export function releaseMotion(fraction, level, returning = false) {
  if (level === 0) return { duration: 145 * fraction, easing: 'ease-out' };
  // Keep cancellations responsive even at the heaviest setting.
  const weight = returning ? 0 : extraWeight(level);
  const base = Math.min(level, previousMax);
  const fit = tightness(level);
  const remaining = Math.sqrt(fraction);
  // At high resistance even a deliberate drag may only move the tile a few
  // pixels. Continue that stroke without winding up as for a fresh click.
  const sliding = Math.min(1, (6 + 22 * weight) * (1 - fraction));
  if (!returning && sliding === 1) {
    return {
      duration: pullDuration(level) * remaining,
      easing: `cubic-bezier(.22, ${.58 - .36 * weight}, ${.38 + .12 * weight}, 1)`,
    };
  }
  const pull = .18 + .03 * base + .12 * weight;
  const start = .08 * (1 - fit) + .4 * fit * sliding;
  const brake = .23 + .14 * fit + .15 * weight;
  const rebound = 1 + Math.min(level, 3) * .06 - .42 * fit;
  return {
    duration: (80 + 10 * base + 240 * weight) * (1 - fit * (1 - remaining)) + 130 * remaining,
    easing: `cubic-bezier(${pull}, ${start}, ${brake}, ${rebound})`,
  };
}
