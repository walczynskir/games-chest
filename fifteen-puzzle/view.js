import { boards, neighbors, solved } from './engine.js';
import { dragFraction, releaseMotion, pullDuration } from './resistance.js';

function lines({ edges, points }) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '-.5 -.5 3 3');
  svg.setAttribute('aria-hidden', 'true');
  for (const [a,b] of edges) {
    const line = document.createElementNS(svg.namespaceURI, 'line');
    for (const [n,i] of [a,b].entries()) {
      line.setAttribute('x' + (n+1), points[i][0]);
      line.setAttribute('y' + (n+1), points[i][1]);
    }
    svg.append(line);
  }
  return svg;
}

export function paint(host, variant, tiles = boards[variant].goal, text) {
  const board = boards[variant];
  const { points, width, height, goal } = board;
  host.classList.add('tray');
  host.dataset.shape = variant;
  host.style.setProperty('--cols', width);
  host.style.setProperty('--rows', height);
  host.dir = 'ltr';
  const space = tiles.indexOf(null);
  const legal = text && !solved(variant, tiles) ? neighbors(variant, space) : [];
  const cells = points.map(([x,y], i) => {
    const cell = document.createElement(text ? 'button' : 'span');
    cell.className = 'cell';
    cell.style.setProperty('--x', x);
    cell.style.setProperty('--y', y);
    cell.textContent = tiles[i];
    if (i === space) cell.classList.add('space');
    if (text) {
      cell.type = 'button';
      cell.disabled = !legal.includes(i);
      cell.dataset.index = i;
      const correct = i !== space && tiles[i] === goal[i];
      cell.classList.toggle('correct', correct);
      cell.setAttribute('aria-label', i === space ? text.empty :
        text.piece + ' ' + tiles[i] + (correct ? ' · ' + text.correct : ''));
    }
    return cell;
  });
  if (variant === 'peter') cells.unshift(lines(board));
  host.replaceChildren(...cells);
}

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const translate = (dx, dy, fraction) => 'translate(' + dx*fraction + 'px,' + dy*fraction + 'px)';

export function settleTile(cell, dx, dy, fraction, level, returning = false) {
  if (reducedMotion.matches || fraction <= 0) return;
  cell.animate([{ transform: translate(dx, dy, fraction) }, { transform: 'none' }], releaseMotion(fraction, level, returning));
}

export function bindMoves(host, resistance, play) {
  let drag;
  const position = () => {
    const { cell, dx, dy, base, pull } = drag;
    const weight = pull * pull * (3 - 2 * pull);
    drag.fraction = base + (1 - base) * weight;
    cell.style.transform = translate(dx, dy, drag.fraction);
  };
  const advance = () => {
    const now = performance.now();
    const step = (now - drag.last) / pullDuration(drag.attracted ? resistance() : 0);
    drag.last = now;
    drag.pull = drag.attracted ? Math.min(1, drag.pull + step) : Math.max(0, drag.pull - step);
    position();
    drag.frame = drag.pull === Number(drag.attracted) ? null : requestAnimationFrame(advance);
  };
  const finish = () => {
    const current = drag;
    cancelAnimationFrame(current.frame);
    current.cell.style.removeProperty('transform');
    drag = null;
    return current;
  };
  const cancel = () => {
    if (!drag) return;
    const { cell, dx, dy, fraction } = finish();
    settleTile(cell, dx, dy, fraction, resistance(), true);
  };
  host.addEventListener('pointerdown', event => {
    const cell = event.target.closest('button:enabled');
    if (!cell || drag || !event.isPrimary || event.button !== 0) return;
    for (const animation of cell.getAnimations()) animation.cancel();
    const dest = host.querySelector('.space');
    const dx = dest.offsetLeft - cell.offsetLeft;
    const dy = dest.offsetTop - cell.offsetTop;
    drag = { cell, dx, dy, x: event.clientX, y: event.clientY, id: event.pointerId,
      fraction: 0, pull: 0, attracted: false, frame: null };
    cell.setPointerCapture(event.pointerId);
  });
  host.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    const { dx, dy, x, y } = drag;
    const a = event.clientX - x, b = event.clientY - y;
    if (Math.hypot(a,b) > 8) drag.moved = true;
    // Measure intent before applying resistance, so the release threshold stays the same.
    const travel = Math.max(0, (a*dx + b*dy) / (dx*dx + dy*dy));
    drag.accepted = travel >= .35;
    const level = reducedMotion.matches ? 0 : resistance();
    drag.base = dragFraction(travel, level);
    // Let the slot take over near halfway. A small dead band prevents
    // jitter near the midpoint from repeatedly reversing the pull.
    const attracted = level > 0 && travel >= (drag.attracted ? .4 : .48);
    if (attracted !== drag.attracted) {
      drag.attracted = attracted;
      drag.last = performance.now();
      if (drag.frame === null) drag.frame = requestAnimationFrame(advance);
    }
    position();
  });
  host.addEventListener('pointerup', event => {
    if (event.pointerId !== drag?.id) return;
    if (drag.moved && !drag.accepted) return cancel();
    const { cell, fraction } = finish();
    play(Number(cell.dataset.index), false, fraction);
  });
  host.addEventListener('lostpointercapture', cancel);
  host.addEventListener('pointercancel', cancel);
  host.addEventListener('click', event => {
    if (event.detail === 0 && event.target.matches('button:enabled')) play(Number(event.target.dataset.index), true);
  });
  host.addEventListener('keydown', event => {
    if (event.key === 'Escape') cancel();
  });
}

export function bindTrial(host, resistance) {
  const cell = host.querySelector('button');
  const gap = host.querySelector('.space');
  bindMoves(host, resistance, (_index, _keyboard, fraction = 0) => {
    host.toggleAttribute('data-end');
    settleTile(cell, gap.offsetLeft - cell.offsetLeft, 0, 1 - fraction, resistance());
  });
}
