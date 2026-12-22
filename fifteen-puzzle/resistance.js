export const defaultResistance = 3;
export const maxResistance = 10;
export const validResistance = value => Number.isInteger(value) && value >= 0 && value <= maxResistance;

// At 3/10 keep the original curve. At 10/10 the tile follows half a cell
// for a full cell of travel. The move threshold always uses raw travel.
export function dragFraction(travel, level) {
  const tension = level / 30;
  return Math.min(1, (1 - tension) * travel / (1 + tension * travel));
}

export function releaseMotion(fraction, level) {
  if (level === 0) return { duration: 145 * fraction, easing: 'ease-out' };
  // Increase the initial resistance and settling time while limiting overshoot
  // to the clearance between tiles. Level 3 reproduces the original animation.
  const pull = .18 + .03 * level;
  const rebound = 1 + Math.min(level, 3) * .06 + Math.max(0, level - 3) * .005;
  return {
    duration: 80 + 10 * level + 130 * Math.sqrt(fraction),
    easing: 'cubic-bezier(' + pull + ', .08, .23, ' + rebound + ')',
  };
}
