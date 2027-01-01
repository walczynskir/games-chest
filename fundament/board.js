import { accepts, BASE, columns, outcome, STOCK } from './engine.js';
import { mountCardPileViewer } from './vendor/games-chest-ui/card-pile.js?v=1.51.2-02b19e0e5213';

export function mountBoard({ felt, current, labels, card, move, motion }) {
  const meter = document.getElementById('meter');
  const prompt = document.getElementById('instructions');
  const hosts = current().piles.map((_, i) => {
    const host = document.createElement('div');
    host.dataset.pile = i;
    return host;
  });
  const tableau = document.getElementById('columns');
  tableau.append(...columns.map(i => hosts[i]));
  const base = document.createElement('div');
  base.append(hosts[BASE]);
  document.getElementById('supply').append(base, hosts[STOCK]);

  const top = i => hosts[i].lastElementChild;
  const canDrop = (from, to) => accepts(current(), from, to);
  let selected;
  function focus(i) {
    const target = top(i);
    const next = target.disabled ? felt.querySelector('[data-playable]') : target;
    next?.focus({ preventScroll: true });
  }
  function reset() {
    stack.reset();
    selected = undefined;
  }
  const stack = GamesChestCardStack.mount(felt, {
    key: i => i, motion, touchTarget: 'card', canDrop,
    onSelect(ref, target) {
      if (ref === STOCK) return move(STOCK, BASE);
      selected = ref;
      render();
      focus(target);
    },
    onMove: move,
    onDoubleTap: from => canDrop(from, BASE) && move(from, BASE),
  });
  felt.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const i = selected;
    reset();
    render();
    if (i != null) focus(i);
  });

  // A covered card normally renders just its exposed index. During a lift
  // show the whole face in its own slot without moving the remaining column.
  new MutationObserver(records => {
    for (const { target } of records) {
      const below = target.previousElementSibling;
      if (!below || !target.isConnected) continue;
      const pile = current().piles[Number(target.parentElement.dataset.pile)];
      const edge = target.hasAttribute('data-gc-stack-lifted') ? 'center' : 'top';
      below.replaceChildren(GamesChestPlayingCard.face(card(pile.at(-2)), 'solitaire', { edge }));
    }
  }).observe(tableau, { subtree: true, attributeFilter: ['data-gc-stack-lifted'] });

  const viewer = mountCardPileViewer({
    id: 'column-view', labels, beforeOpen: reset,
    restoreFocus: host => { render(); focus(hosts.indexOf(host)); },
  });
  function pileName(i) {
    if (i === BASE) return labels().base;
    if (i === STOCK) return labels().stock;
    return labels().column + ' ' + (i + 1);
  }

  function render() {
    const text = labels();
    const game = current();
    const result = outcome(game);
    const draw = canDrop(STOCK, BASE);
    const hint = selected != null ? (canDrop(selected, BASE) ? 'land' : 'blocked') :
      draw ? 'draw' : 'choose';
    prompt.textContent = text[result === 'won' ? 'win' : result === 'lost' ? 'noJumps' : hint];
    meter.value = game.piles[BASE].length;
    document.getElementById('score').textContent = meter.value + ' / 52';
    for (const [i, pile] of game.piles.entries()) {
      const stock = i === STOCK, foundation = i === BASE;
      const playable = canDrop(i, BASE);
      const label = stock && draw ? text.draw : pileName(i);
      GamesChestSolitaireLayout.renderPile(hosts[i], {
        preview: columns.includes(i) ? viewer : undefined,
        kind: stock ? 'stock' : foundation ? 'foundation' : 'tableau',
        cards: stock ? [] : (foundation ? pile.slice(-1) : pile).map(card),
        count: pile.length, label, backLabel: text.stock, showCount: stock && !!pile.length,
        bind(button, { card: face, empty }) {
          if (empty || result || (stock && !draw)) {
            button.disabled = true;
            return;
          }
          button.toggleAttribute('data-playable', playable);
          const legal = selected == null ? playable : canDrop(selected, i);
          stack.bind(button, {
            ref: i, value: face?.id, selected, movable: !foundation, legal,
            stockBelow: stock ? { count: pile.length - 1 } : undefined,
          });
          if (foundation && !legal) button.tabIndex = -1;
          if (legal && !stock) button.setAttribute('aria-label', button.getAttribute('aria-label') + ' · ' + text.land);
        },
      });
    }
  }

  function deal() {
    motion.dealSolitaire({ stock: top(STOCK), groups: [tableau, base] });
  }
  return { render, reset, hosts, top, focus, deal, pileName };
}
