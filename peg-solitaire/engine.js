// Both boards keep the numbering of the 37-hole diagram, even in RTL.
const diagram = [];
for (const [row, width] of [3, 5, 7, 7, 7, 5, 3].entries()) {
  for (let i = 0; i < width; i++) diagram.push({ id: diagram.length + 1, row, col: i + (7 - width) / 2 });
}

function createBoard(fields) {
  const full = fields.map(f => f.id);
  const fieldAt = (row, col) => fields.find(f => f.row === row && f.col === col)?.id;
  const paths = [];
  for (const { id, row, col } of fields) {
    for (const [dy, dx] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const to = fieldAt(row + 2 * dy, col + 2 * dx);
      const over = fieldAt(row + dy, col + dx);
      if (to && over) paths.push({ from: id, over, to });
    }
  }

  function jumps(pegs) {
    const has = new Set(pegs);
    return paths.filter(({ from, over, to }) => has.has(from) && has.has(over) && !has.has(to));
  }

  function play(pegs, from, to) {
    if (pegs.length === full.length) {
      return from === null && full.includes(to) ? full.filter(id => id !== to) : null;
    }
    const jump = jumps(pegs).find(move => move.from === from && move.to === to);
    if (!jump) return null;
    return pegs.filter(id => id !== from && id !== jump.over).concat(to).sort((a,b) => a-b);
  }

  function outcome(pegs, target = []) {
    if (pegs.length === full.length) return null;
    if (!target.length && pegs.length === 1) return 'won';
    if (pegs.length === target.length && target.every(id => pegs.includes(id))) return 'won';
    if (pegs.length <= target.length || !jumps(pegs).length) return 'lost';
    return null;
  }

  function validTarget(value) {
    return Array.isArray(value) && value.length <= full.length - 2 && new Set(value).size === value.length &&
      value.every(id => full.includes(id));
  }
  return { fields, full, fieldAt, paths, jumps, play, outcome, validTarget };
}

export const boards = {
  english: createBoard(diagram.filter(f => ![4,8,30,34].includes(f.id))),
  french: createBoard(diagram),
};
export const validVariant = value => typeof value === 'string' && Object.hasOwn(boards, value);

// Before 0.2.0 every move and custom goal belonged to the French board.
// An untouched board saved by changing language or theme can use the new default.
export function initialVariant(preferences, match) {
  if (validVariant(preferences.variant)) return preferences.variant;
  if (validVariant(match?.variant)) return match.variant;
  return match?.started || match?.moves?.length || match?.history?.future?.length ||
    match?.target?.length || preferences.target?.length ? 'french' : 'english';
}
