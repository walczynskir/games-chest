// One deck. A fan is stored bottom first, so only its last card is free.
export const suits = ['♣', '♦', '♠', '♥'];
export const rank = id => id % 13 + 1;
export const suit = id => Math.floor(id / 13);
export const deck = Array.from({ length: 52 }, (_, id) => id);
export const validDeck = cards => Array.isArray(cards) && cards.length === 52 &&
  new Set(cards).size === 52 && cards.every(id => Number.isInteger(id) && id >= 0 && id < 52);
export const rulesFor = mode => mode === 'manual' ? 'manual' : 'auto';

export function deal(cards, mode) {
  if (!validDeck(cards)) throw new TypeError('Invalid deck');
  const piles = Array.from({ length: 18 }, () => []);
  cards.forEach((card, i) => piles[i % 18].push(card));
  return { piles, removed: [], rules: rulesFor(mode) };
}

// Each run has exactly one starting rank on the ring Q K A 2 … J.
// Generate the Cartesian product to retain all choices of suit and source.
export function triples({ piles }) {
  const ranks = Array.from({ length: 13 }, () => []);
  piles.forEach((pile, i) => {
    if (pile.length) ranks[pile.at(-1) % 13].push(i);
  });
  const result = [];
  for (let r = 0; r < 13; r++) {
    for (const a of ranks[r]) for (const b of ranks[(r + 1) % 13]) {
      for (const c of ranks[(r + 2) % 13]) result.push([a, b, c]);
    }
  }
  return result;
}

export function shuffle(random = Math.random) {
  const cards = deck.slice();
  do {
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
  } while (!triples(deal(cards)).length);
  return cards;
}

export function accepts(game, picks) {
  return picks.length > 0 && picks.length <= 3 && new Set(picks).size === picks.length &&
    triples(game).some(run => picks.every(i => run.includes(i)));
}

export function move(game, picks) {
  if (!Array.isArray(picks) || picks.length !== 3 || !accepts(game, picks)) return false;
  game.removed.push(picks.map(i => game.piles[i].pop()));
  return true;
}

export function outcome(game) {
  if (game.removed.length === 17) return 'won';
  return triples(game).length ? null : 'lost';
}

// Never commit a prefix of a failed search. With ten cards or fewer, the
// complete search includes choices that expose another card in the same fan.
export function finishPlan(game) {
  if (game.rules !== 'auto' || game.removed.length < 14) return [];
  function search(state) {
    if (state.removed.length === 17) return [];
    for (const picks of triples(state)) {
      const next = structuredClone(state);
      move(next, picks);
      const rest = search(next);
      if (rest) return [picks, ...rest];
    }
    return null;
  }
  return search({ piles: game.piles, removed: game.removed }) ?? [];
}
