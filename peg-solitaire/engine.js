// Fields are numbered left to right, including in RTL languages.
export const fields = [];
for (const [row, width] of [3, 5, 7, 7, 7, 5, 3].entries()) {
  for (let i = 0; i < width; i++) fields.push({ id: fields.length + 1, row, col: i + (7 - width) / 2 });
}
export const fieldAt = (row, col) => fields.find(f => f.row === row && f.col === col)?.id;
export const full = fields.map(f => f.id);
const paths = [];
for (const { id, row, col } of fields) {
  for (const [dy, dx] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const to = fieldAt(row + 2 * dy, col + 2 * dx);
    if (to) paths.push({ from: id, over: fieldAt(row + dy, col + dx), to });
  }
}

export function jumps(pegs) {
  const has = new Set(pegs);
  return paths.filter(({ from, over, to }) => has.has(from) && has.has(over) && !has.has(to));
}

export function play(pegs, from, to) {
  if (pegs.length === 37) {
    return from === null && full.includes(to) ? full.filter(id => id !== to) : null;
  }
  const jump = jumps(pegs).find(move => move.from === from && move.to === to);
  if (!jump) return null;
  return pegs.filter(id => id !== from && id !== jump.over).concat(to).sort((a,b) => a-b);
}

export function outcome(pegs, target = []) {
  if (pegs.length === 37) return null;
  if (!target.length && pegs.length === 1) return 'won';
  if (pegs.length === target.length && target.every(id => pegs.includes(id))) return 'won';
  if (pegs.length <= target.length || !jumps(pegs).length) return 'lost';
  return null;
}

export function validTarget(value) {
  return Array.isArray(value) && value.length < 36 && new Set(value).size === value.length &&
    value.every(id => full.includes(id));
}
