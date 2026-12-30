import { mountCardPileViewer } from './vendor/games-chest-ui/card-pile.js?v=1.38.0-8b713c00dcc4';
import { suits, suit, rank, accepts, triples, outcome } from './engine.js?v=1.0.0';
import { cardName } from './strings.js?v=1.0.0';

const faces = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export function mountTable(felt, { labels, readGame, paused, collect }) {
  const hosts = readGame().piles.map((_, i) => {
    const host = document.createElement('div');
    host.dataset.pile = i;
    return host;
  });
  const goal = document.createElement('div');
  goal.id = 'collected';
  goal.setAttribute('data-gc-landscape-controls-target', '');
  felt.append(...hosts, goal);
  const motion = GamesChestCardMotion.mount(felt);
  const top = i => hosts[i].lastElementChild;
  const pileName = i => labels().column + ' ' + (i + 1);
  let selected = [];

  function card(id) {
    const value = faces[rank(id) - 1];
    const index = document.documentElement.lang === 'pl' ? ({ J: 'W', Q: 'D' })[value] ?? value : value;
    return { id, rank: value, index, suit: suits[suit(id)], label: cardName(labels(), value, suit(id)) };
  }

  function focus(i) {
    const target = top(i);
    const fallback = felt.querySelector('[data-gc-stack-source]') ?? document.getElementById('new-game');
    (target.disabled ? fallback : target).focus({ preventScroll: true });
  }

  const viewer = mountCardPileViewer({
    id: 'pile-view', labels, beforeOpen: () => stack.reset(),
    restoreFocus(host) {
      if (host === goal) goal.lastElementChild.focus();
      else if (hosts.includes(host)) focus(hosts.indexOf(host));
    },
  });

  function inspect(i) {
    if (paused() || !readGame().piles[i].length) return false;
    reset();
    draw();
    const trigger = document.createElement('button');
    viewer.bind(trigger, { host: hosts[i], label: pileName(i), first: true,
      cards: readGame().piles[i].map(card) });
    trigger.click();
    return true;
  }

  // Partial picks only select exposed cards. No card leaves a fan before
  // a complete triple passes the same check in the rules engine.
  function candidate(from, to) {
    if (paused() || from === to || (selected.includes(from) && selected.includes(to))) return null;
    const picks = [...new Set([...selected, from, to])];
    return accepts(readGame(), picks) ? picks : null;
  }

  const stack = GamesChestCardStack.mount(felt, {
    key: i => i, motion, touchTarget: 'card',
    canDrop: (from, to) => !!candidate(from, to),
    onSelect(ref, target) {
      if (paused()) return;
      if (ref == null) {
        // A drag starting outside the selection also calls onSelect(undefined).
        if (!selected.includes(target)) return;
        selected = selected.filter(i => i !== target);
      } else selected = [ref];
      draw();
      focus(target);
    },
    onMove(from, to, origins) {
      const picks = candidate(from, to);
      if (!picks) return false;
      if (picks.length === 3) return collect(picks, from, origins?.[0]);
      selected = picks;
      draw();
      focus(to);
      if (origins) motion.play([{ from: origins[0], to: top(from) }], 'return');
      return true;
    },
    onDoubleTap: inspect,
  });

  // Let the shared renderer expose the next face in place during a lift.
  // Keep the original edge and its viewer binding for cancellation.
  new MutationObserver(records => {
    for (const { target } of records) {
      const below = target.previousElementSibling;
      if (!below || !target.isConnected) continue;
      const i = Number(target.parentElement.dataset.pile);
      const edge = target.hasAttribute('data-gc-stack-lifted') ? 'center' : 'top';
      below.replaceChildren(GamesChestPlayingCard.face(card(readGame().piles[i].at(-2)), 'solitaire', { edge }));
    }
  }).observe(felt, { subtree: true, attributeFilter: ['data-gc-stack-lifted'] });

  felt.addEventListener('keydown', event => {
    const host = event.target.closest('[data-pile]');
    if (!host || paused()) return;
    const i = Number(host.dataset.pile);
    if (event.key.startsWith('Arrow') && !event.altKey && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      const vertical = ['ArrowUp', 'ArrowDown'].includes(event.key);
      const sign = ['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 1;
      const start = host.getBoundingClientRect();
      let nearest = Infinity, next = i;
      hosts.forEach((other, index) => {
        if (top(index).disabled) return;
        const rect = other.getBoundingClientRect();
        const dx = rect.x - start.x, dy = rect.y - start.y;
        const distance = sign * (vertical ? dy : dx);
        if (Math.abs(vertical ? dx : dy) < 1 && distance > 1 && distance < nearest) {
          nearest = distance;
          next = index;
        }
      });
      if (next !== i) top(next).focus();
    }
    if (event.key.toLowerCase() === 'i' && !event.ctrlKey && !event.metaKey && !event.altKey) inspect(i);
    if (event.key === 'Escape') {
      reset();
      draw();
      focus(i);
    }
  });

  function reset() {
    stack.reset();
    selected = [];
  }

  function draw() {
    const game = readGame();
    const text = labels();
    const result = outcome(game);
    const runs = triples(game);
    const available = new Set(runs.flat());
    const targets = new Set(runs.filter(run => selected.every(i => run.includes(i))).flat());
    for (const [i, pile] of game.piles.entries()) {
      GamesChestSolitaireLayout.renderPile(hosts[i], {
        cards: pile.map(card), label: pileName(i), preview: viewer,
        bind(button, { card, empty }) {
          if (empty || result) {
            button.disabled = true;
            return;
          }
          const active = selected.includes(i);
          const legal = selected.length > 0 && !active && targets.has(i);
          stack.bind(button, { ref: i, value: card.id, movable: true, legal,
            selected: active ? i : selected.at(-1) });
          button.toggleAttribute('data-playable', available.has(i));
          if (legal) button.setAttribute('aria-label', button.getAttribute('aria-label') + ' · ' + text.land);
        },
      });
    }
    const cards = game.removed.flat().map(card);
    GamesChestSolitaireLayout.renderPile(goal, {
      kind: 'foundation', cards, label: text.bases, marker: '✓', showCount: !!cards.length,
      bind(button, { empty }) {
        if (empty) button.disabled = true;
        else viewer.bind(button, { host: goal, cards, label: text.bases, first: true });
      },
    });
    document.getElementById('score').textContent = game.cursor + ' / 17';
    document.getElementById('meter').value = game.cursor;
    const hint = !targets.size ? 'blocked' : ['chooseCard', 'second', 'third'][selected.length];
    document.getElementById('instructions').textContent = text[result === 'won' ? 'win' : result === 'lost' ? 'noJumps' : hint];
  }

  function preview(entry) {
    const scene = document.createElement('span');
    scene.className = 'gc-theme-preview-scene trojaczki-preview';
    scene.dataset.gcPalette = entry.id;
    scene.dir = 'ltr';
    for (const ids of [[38,35,34],[17,15,14],[21,12,11],[26,44,43],[18,19],[8,24]]) {
      const pile = document.createElement('span');
      GamesChestSolitaireLayout.renderPile(pile, { cards: ids.map(card), label: labels().column });
      scene.append(pile);
    }
    return scene;
  }

  // Capture before the single redraw, including cards exposed by earlier
  // steps in a proven finish. Each flight keeps its own face at the shared goal.
  function animate(steps, mode, commit, effects, dragged, origin) {
    const undo = mode === 'undo';
    const depth = hosts.map(host => host.children.length);
    const under = motion.capture(goal.lastElementChild);
    const flights = steps.flat().map(i => {
      const source = hosts[i].children[--depth[i]];
      const from = undo ? under : i === dragged && origin ? origin : motion.capture(source);
      if (i === dragged) origin = null;
      return { from, i };
    });
    const result = commit();
    if (result === false) return;
    if (mode === 'move' && !result) focus(steps[0].at(-1));
    const end = motion.capture(goal.lastElementChild);
    motion.playSolitaire(flights.map(({ from, i }, index) => undo ? { from, to: top(i) } : {
      from, to: { ...end, copy: from.copy, target: goal.lastElementChild.firstElementChild },
      under: index === 0 ? under : undefined,
    }), mode, { result, ...effects });
  }

  return { draw, reset, preview, animate, card, deal: () => motion.dealSolitaire({ groups: [felt] }) };
}
