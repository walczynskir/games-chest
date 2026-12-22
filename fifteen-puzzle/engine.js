// Positions are indexed in reading order, skipping the four cut-out corners.
// null is the only empty space. A zero is an ordinary movable piece.
function grid(width, goal) {
  const points = [];
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < width; x++) {
      if (width === 6 && (x === 0 || x === 5) && (y === 0 || y === 3)) continue;
      points.push([x, y]);
    }
  }
  const edges = [];
  points.forEach(([x, y], i) => {
    points.forEach(([u, v], j) => {
      if (j > i && Math.abs(x-u) + Math.abs(y-v) === 1) edges.push([i, j]);
    });
  });
  return { width, height: 4, points, edges, goal };
}

export const boards = {
  classic: grid(4, [1,2,3,4, 5,6,7,8, 9,10,11,12, 13,14,15,null]),
  even: grid(4, [2,4,6,8, 10,12,14,null, 1,3,5,7, 9,11,13,15]),
  spiral: grid(4, [1,2,3,4, 12,13,14,5, 11,null,15,6, 10,9,8,7]),
  diagonal: grid(4, [1,3,6,10, 2,5,9,13, 4,8,12,15, 7,11,14,null]),
  reverse: grid(4, [15,14,13,12, 11,10,9,8, 7,6,5,4, 3,2,1,null]),
  german: grid(6, [1,2,3,4, 0,5,6,7,8,0, 0,9,10,11,12,null, 13,14,15,16]),
  peter: {
    width: 3, height: 3,
    points: [[0,0],[1,0],[2,0], [.5,1],[1.5,1], [0,2],[1,2],[2,2]],
    edges: [[0,1],[1,2],[0,3],[2,4],[3,4],[3,5],[4,7],[5,6],[6,7]],
    goal: [1,2,3, null,4, 5,6,7],
  },
};
export const variants = Object.keys(boards);

export function neighbors(variant, space) {
  return boards[variant].edges.filter(pair => pair.includes(space))
    .map(([a,b]) => a === space ? b : a);
}

export function solved(variant, tiles) {
  return boards[variant].goal.every((value,i) => tiles[i] === value);
}

export function slide(variant, tiles, from) {
  const space = tiles.indexOf(null);
  if (!neighbors(variant, space).includes(from)) return false;
  tiles[space] = tiles[from];
  tiles[from] = null;
  return true;
}

// Keep the path as a compact certificate of reachability, including for
// the non-rectangular boards. Never immediately reverse a shuffle step.
export function shuffle(variant, random = Math.random) {
  const { goal } = boards[variant];
  const tiles = goal.slice();
  const path = [];
  let previous = -1;
  do {
    const space = tiles.indexOf(null);
    const options = neighbors(variant, space).filter(i => i !== previous);
    const from = options[Math.floor(random() * options.length)];
    slide(variant, tiles, from);
    path.push(from);
    previous = space;
  } while (path.length < goal.length * 8 || solved(variant, tiles));
  return path;
}
