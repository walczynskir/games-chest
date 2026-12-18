import { boards } from './engine.js';

// Reverse a jump by exchanging pegs and holes. The target is reachable from
// some opening exactly when its holes can jump down to one remaining hole.
export function reachable(variant, target, opening = null) {
  // For a free finish, play forward from the actual board instead. The same
  // search now reduces the remaining pegs to one peg in any position.
  if (!target.length && opening !== null) return reachable(variant, [opening]);
  const { fields, full, paths, validTarget } = boards[variant];
  if (!target.length || !validTarget(target)) return false;
  const holes = full.filter(id => !target.includes(id));

  // Labels repeat every three squares. The XOR along any jump is zero,
  // so the XOR of all holes must equal the label of a single opening hole.
  const label = {}, weight = {}, radius = {}, low = {}, high = {};
  fields.forEach(({id,row,col}, i) => {
    const x = [1,2,3][col%3];
    label[id] = [x, x<<2, x^(x<<2)][row%3];
    const d = Math.abs(row-3) + Math.abs(col-3);
    weight[id] = d === 4 ? -1 : d%2;
    radius[id] = (row-3)**2 + (col-3)**2;
    low[id] = i < 32 ? 1 << i : 0;
    high[id] = i < 32 ? 0 : 1 << (i-32);
  });
  const signature = holes.reduce((sum,id) => sum ^ label[id],0);
  const openings = full.filter(id => (opening === null || id === opening) && label[id] === signature);
  if (!openings.length) return false;

  // Each jump can only decrease this sum or leave it unchanged. Keep at
  // least the weight of the lightest compatible opening.
  const minimum = Math.min(...openings.map(id => weight[id]));
  const budget = holes.reduce((sum,id) => sum + weight[id], -minimum);
  const jumps = paths.map(({from, over, to}) => ({
    mask: low[from] | low[over] | low[to], required: low[from] | low[over],
    highMask: high[from] | high[over] | high[to], highRequired: high[from] | high[over],
    cost: weight[from]+weight[over]-weight[to],
    priority: radius[from]+radius[over]-radius[to],
  }));

  // The pruning rules must hold for every legal jump on this geometry.
  if (jumps.some(j => j.cost < 0) ||
      paths.some(({from,over,to}) => (label[from] ^ label[over]) !== label[to])) {
    throw Error('Unsupported board geometry');
  }
  const startLo = holes.reduce((m,id) => m | low[id],0);
  const startHi = holes.reduce((m,id) => m | high[id],0);
  // Only fully exhausted positions are cached. Compare all bits on lookup:
  // a collision can cost time but cannot reject a valid solution.
  const indexBits = holes.length <= 8 ? 12 : 20;
  const dead = new Float64Array(1 << indexBits);
  let nodes = 0, stop;
  function search(lo,hi,n,left) {
    if (left < 0) return false;
    if (n === 1) return opening === null || (lo === low[opening] && hi === high[opening]);
    const key = hi * 2**32 + (lo >>> 0);
    const index = (Math.imul(lo,0x9e3779b1) ^ Math.imul(hi,0x85ebca6b)) >>> (32-indexBits);
    if (dead[index] === key) return false;
    if (nodes >= stop) return null;
    nodes++;
    for (const jump of jumps) {
      if ((lo & jump.mask) !== jump.required || (hi & jump.highMask) !== jump.highRequired) continue;
      const result = search(lo ^ jump.mask, hi ^ jump.highMask, n-1, left-jump.cost);
      if (result !== false) return result;
    }
    dead[index] = key;
    return false;
  }

  // Try different branch orders before committing to an exhaustive search.
  let seed = 42;
  for (const slice of [10000,10000,10000,10000, ...Array(24).fill(40000), Infinity]) {
    stop = nodes + slice;
    for (const j of jumps) {
      seed = Math.imul(seed,1664525) + 1013904223 >>> 0;
      // Cheap jumps help on the French board with its extra corners.
      const preferCheap = variant === 'french' || nodes > 0;
      j.rank = j.priority - (preferCheap ? 100*j.cost : 0) + (nodes ? seed/2**28 : 0);
    }
    jumps.sort((a,b) => b.rank - a.rank);
    const result = search(startLo, startHi, holes.length, budget);
    if (result !== null) return result;
  }
}
