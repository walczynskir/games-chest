import { coinAwards } from './vendor/games-chest-ui/chest-coins.js?v=1.51.3-e3a428a6dd27';
import { connectCoins } from './vendor/games-chest-ui/chest-coins-view.js?v=1.51.3-e3a428a6dd27';
import { mountSolitaireClock } from './vendor/games-chest-ui/game-clock.js?v=1.51.3-e3a428a6dd27';
import { mountCardPileViewer } from './vendor/games-chest-ui/card-pile.js?v=1.51.3-e3a428a6dd27';
import { bindGamePageFullscreen, bindGamePageOrientation, mountGamePage } from './vendor/games-chest-ui/game-page.js?v=1.51.3-e3a428a6dd27';
import { mountGameHeader } from './vendor/games-chest-ui/game-header.js?v=1.51.3-e3a428a6dd27';
import { bindSettingsInfo, mountSettingsDialog } from './vendor/games-chest-ui/shared-settings.js?v=1.51.3-e3a428a6dd27';
import { renderUndoButtons, undoRedoText } from './vendor/games-chest-ui/shared-undo-redo.js?v=1.51.3-e3a428a6dd27';
import { mountHistoryOrder, mountHistoryPanel } from './vendor/games-chest-ui/history-panel.js?v=1.51.3-e3a428a6dd27';
import { cardName, copy } from './strings.js?v=1.0.1';
import {
  suits, suit, rank, columns, bases, STOCK, WASTE, canRecycle, baseSuit,
  deal, move, accepts, targets, collected, outcome, finishPlan,
} from './engine.js?v=1.0.1';
import { newMatch, resume, act, navigate } from './session.js?v=1.0.1';
import { mergeProgress, updateRewards } from './progress.js?v=1.0.1';
import { storageKey, schema, persist, restore, checkpoint, parseBackup } from './storage.js?v=1.8.0';

const byId = id => document.getElementById(id);
const root = document.documentElement;
const page = byId('game-page');
const board = byId('board');
const toolbar = byId('toolbar');
const gallery = GamesChestThemeGallery;
const { standardIds, scenicIds } = gallery.catalogue;
const themeIds = [...standardIds, ...scenicIds];
bindGamePageOrientation(document.body);
let { game, preferences, progress, timing, pendingGC, resumed } = restore();
let coins, creditedMove;
let previousCount = collected(game);
let stats = updateRewards(progress);
let selected = null;
let fullscreen = false;
let saveFailed = false;
const labels = () => copy[preferences.language];
const pending = () => game.moves.length > 0 && !progress.results[game.id];

function recordResult(result) {
  if (!result || !pending()) return;
  progress.results[game.id] = result;
  stats = updateRewards(progress);
}

const clock = mountSolitaireClock(board, {
  language: preferences.language, saved: timing,
  started: game.moves.length > 0, finished: Boolean(outcome(game)),
  onCheckpoint() {
    try { checkpoint(clock.snapshot()); } catch { saveFailed = true; }
  },
  onPauseChange(paused) {
    stack.reset();
    selected = null;
    render();
    if (!paused) transition('move');
  },
});
const clockHost = board.querySelector('.gc-game-clock');
const clockRow = clockHost.parentElement;

function save() {
  try {
    persist(game, preferences, progress, clock.snapshot(), pendingGC);
    saveFailed = false;
    if (pendingGC.length) coins?.sync();
  } catch { saveFailed = true; }
}
function changePreferences(changes) {
  preferences = { ...preferences, ...changes };
  save();
  render();
}

const shelf = byId('history');
mountGamePage(page, {
  header: byId('game-header'), progress: byId('my-progress'), toolbar, board,
  main: page.querySelector('main'), footer: page.querySelector('footer'),
});
const refreshHeader = mountGameHeader(byId('game-header'), {
  brand: byId('brand'), language: byId('language'), theme: byId('theme'),
  contrast: byId('contrast'), textSize: byId('text-size'),
});

const renderProgress = GamesChestProgressOverview.mount({
  trigger: byId('my-progress'),
  dialog: byId('progress'),
  metricsList: byId('progress-metrics'),
});
const renderHelp = GamesChestHelpDialog.mount(byId('help-dialog'), {
  opener: byId('help'),
  restoreFocus: () => GamesChestToolbar.focus(byId('help')),
});
const settings = mountSettingsDialog(byId('settings'), {
  opener: byId('settings-button'),
  sharedWindow: true,
  restoreFocus: () => GamesChestToolbar.focus(byId('settings-button')),
  backupScope: language => copy[language].backupHint + ' ' + (coins?.scope() ?? ''),
  undoRedo: { read: () => preferences.undo, write: undo => changePreferences({ undo }),
    description: language => copy[language].undoHelp },
});
board.after(shelf);
const drawer = mountHistoryPanel(shelf, { layout: page });
const buttons = { undo: byId('undo'), redo: byId('redo') };

const felt = byId('felt');
const motion = GamesChestCardMotion.mount(felt);
const faces = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
function card(id) {
  const value = faces[rank(id) - 1];
  const index = indexName(value);
  return { id, rank: value, index, suit: suits[suit(id)], label: cardName(labels(), value, suit(id)) };
}

function indexName(value) {
  return preferences.language === 'pl' ? ({ J: 'W', Q: 'D' })[value] ?? value : value;
}

function pileName(i) {
  if (columns.includes(i)) return labels().column + ' ' + (i + 1);
  if (bases.includes(i)) return labels().base + ' ' + labels().suits.split(' ')[baseSuit(i)];
  return i === STOCK ? labels().stock : labels().waste;
}

function preview(entry) {
  const scene = document.createElement('span');
  scene.className = 'gc-theme-preview-scene klondike-preview';
  scene.dataset.gcPalette = entry.id;
  scene.dir = 'ltr';
  for (const [i, id] of [0, 35, 18, 38, 49, 5, 41].entries()) {
    const pile = document.createElement('span');
    const cards = [...Array(i).fill(null), card(id)];
    GamesChestSolitaireLayout.renderPile(pile, { cards, label: labels().column, backLabel: labels().back });
    scene.append(pile);
  }
  return scene;
}

const hosts = game.piles.map((_, i) => {
  const host = document.createElement('div');
  host.dataset.pile = i;
  return host;
});
byId('bases').append(...bases.map(i => hosts[i]));
byId('columns').append(...columns.map(i => hosts[i]));
byId('supply').append(hosts[STOCK], hosts[WASTE]);

const topCard = i => hosts[i].lastElementChild;
let lastFocus;
function focusCard(i, count = 1) {
  lastFocus = hosts[i].children[hosts[i].childElementCount - count] ?? topCard(i);
  if (lastFocus.disabled) lastFocus = felt.querySelector('button:enabled') ?? byId('new-game');
  lastFocus.focus({ preventScroll: true });
}

const stack = GamesChestCardStack.mount(felt, {
  key: ref => ref.pile + '/' + ref.count, motion, touchTarget: 'card',
  canDrop: (from, to) => !clock.paused && accepts(game, from.pile, to.pile, from.count),
  onSelect(ref, target) {
    selected = ref;
    draw();
    focusCard(target.pile, target.count);
  },
  onMove: (from, to, origins) => play(from, to.pile, origins),
  onDoubleTap(from) {
    const to = targets(game, from.pile).find(i => bases.includes(i));
    return to !== undefined && play(from, to);
  },
});
felt.addEventListener('keydown', event => {
  if (event.key === 'Escape' && selected) {
    const { pile, count } = selected;
    selected = null;
    stack.reset();
    draw();
    focusCard(pile, count);
  }
});

const columnView = mountCardPileViewer({
  id: 'column-view', labels, beforeOpen: () => stack.reset(),
  restoreFocus: host => focusCard(hosts.indexOf(host)),
});

// The stack controller lifts the chosen suffix. While it is in flight,
// show the newly exposed face in place of its narrow index.
let exposed;
new MutationObserver(() => {
  if (exposed?.button.isConnected) exposed.button.replaceChildren(exposed.edge);
  exposed = null;
  const button = felt.querySelector('[data-gc-stack-lifted]')?.previousElementSibling;
  if (!button?.hasAttribute('data-card')) return;
  exposed = { button, edge: button.firstElementChild };
  button.replaceChildren(GamesChestPlayingCard.face(card(Number(button.dataset.card)), 'solitaire'));
}).observe(felt, { subtree: true, attributeFilter: ['data-gc-stack-lifted'] });

function draw() {
  const text = labels();
  const possible = selected ? targets(game, selected.pile, selected.count) : [];
  const result = outcome(game);
  const count = collected(game);
  const recycle = canRecycle(game);
  felt.toggleAttribute('data-three', game.rules.draw === 3);
  byId('score').textContent = count + ' / 52';
  byId('meter').value = count;
  const prompt = selected ? (possible.length ? 'land' : 'blocked') :
    game.piles[STOCK].length ? 'choose' : recycle ? 'again' : 'chooseCard';
  byId('instructions').textContent = text[result === 'won' ? 'win' : result === 'lost' ? 'noJumps' : prompt];
  showAward();
  for (const [i, pile] of game.piles.entries()) {
    const column = columns.includes(i);
    const foundation = bases.includes(i);
    const stock = i === STOCK;
    const symbol = foundation ? suits[baseSuit(i)] : '';
    const label = stock && recycle ? text.recycle : stock && pile.length ? drawLabel(text) : pileName(i);
    const spread = i === WASTE && game.rules.draw === 3;
    const cards = stock ? [] : column ? pile.map((id, j) => j < game.hidden[i] ? null : card(id))
      : pile.slice(spread ? -3 : -1).map(card);
    GamesChestSolitaireLayout.renderPile(hosts[i], {
      kind: column ? 'tableau' : foundation ? 'foundation' : stock ? 'stock' : 'waste',
      direction: spread ? 'right' : column ? 'down' : 'stack',
      cards, count: pile.length, label, backLabel: text.back, redeal: stock && recycle,
      showCount: !column && !!pile.length,
      marker: foundation ? 'A' + symbol : column ? 'K' : '',
      bind(button, { card: face, index, top, empty }) {
        if (face) button.dataset.card = face.id;
        if (empty && foundation) {
          button.firstElementChild.dataset.gcSuit = symbol;
          button.setAttribute('aria-label', label + ' · ' + cardName(text, 'A', baseSuit(i)));
        }
        if (stock) {
          button.disabled = !!result || (!recycle && empty);
          button.addEventListener('click', () => play({ pile: STOCK, count: 1 }, WASTE));
          return;
        }
        // Keep every face-up edge available as a sequence handle.
        if ((column && !empty && !face) || (spread && !top)) {
          columnView.bind(button, { host: hosts[i], cards, label, backLabel: text.back, first: index === pile.length - cards.length });
          return;
        }
        if (result || (empty && i === WASTE)) {
          button.disabled = true;
          return;
        }
        const legal = top && possible.includes(i);
        const count = empty ? 1 : pile.length - index;
        const movable = !empty;
        if (!top) button.setAttribute('aria-label', button.getAttribute('aria-label') + ' · ' + text.sequence + ' × ' + count);
        const stockBelow = !column && !spread && pile.length > 1 ?
          { count: pile.length - 1, card: card(pile.at(-2)) } : undefined;
        stack.bind(button, { ref: { pile: i, count }, value: face?.id, selected, movable, stockBelow, count, legal });
        if (legal) button.setAttribute('aria-label', button.getAttribute('aria-label') + ' · ' + text.land);
        if (!movable && !legal) button.tabIndex = -1;
      },
    });
    hosts[i].title = label;
  }
}

function themes() {
  const text = labels();
  return themeIds.map(id => {
    const reward = stats.rewards[id];
    return { id, label: gallery.catalogue.name(id, preferences.language),
      available: !reward || progress.unlocked.includes(id),
      reward: reward && { goal: reward.goal, count: reward.count, description: text[reward.label],
        action: id === 'starry-sky' ? coins?.offer() : undefined } };
  });
}
const updateTheme = gallery.mountTrigger(byId('theme'), {
  dialog: byId('themes'),
  open: () => gallery.open(byId('themes'), {
    trigger: byId('theme'), current: preferences.theme, entries: themes(), preview,
    choose: theme => changePreferences({ theme }),
  }),
});

const reset = byId('new-game-dialog');
const drawOptions = [...reset.querySelectorAll('input[name=draw]')];
bindSettingsInfo(reset);
const dealDialog = GamesChestNewGameDialog.mountSolitaire(reset, {
  pending,
  prepare() {
    for (const option of drawOptions) option.checked = Number(option.value) === preferences.rules.draw;
  },
  onDeal(action) {
    restart(action === 'new' ? { draw: Number(drawOptions.find(option => option.checked).value) } : undefined, action === 'replay');
  },
});
const updateNewGame = GamesChestNewGame.mount(byId('new-game-controls'), {
  startId: 'new-game', optionsId: 'new-game-options', dialog: reset,
  onOptions: dealDialog.onOptions,
  onStart: dealDialog.onStart,
});
reset.addEventListener('close', () => {
  // Rotation can hide the opener while the dialog is open.
  if (toolbar.inert) GamesChestToolbar.focus(byId('new-game'));
});
const refreshToolbar = GamesChestToolbar.mount(toolbar);

const defeat = byId('defeat');
const defeatWindow = GamesChestDialogWindow.mount(defeat, {
  accentHeader: true,
  restoreFocus() {
    (lastFocus?.isConnected ? lastFocus : byId('new-game')).focus({ preventScroll: true });
  },
});
byId('view-board').addEventListener('click', () => defeat.close());
byId('play-again').addEventListener('click', () => {
  defeat.close();
  restart();
});

function restart(rules = preferences.rules, repeat = false) {
  const next = repeat ? GamesChestNewGameDialog.replayMatch(game, resume) : newMatch(rules);
  const nextProgress = structuredClone(progress);
  const nextPreferences = { ...preferences, rules };
  if (pending()) nextProgress.results[game.id] = 'interrupted';
  try {
    persist(next, nextPreferences, nextProgress, null, pendingGC);
  } catch {
    saveFailed = true;
    byId('instructions').textContent = byId('save-note').textContent = labels().saveError;
    return;
  }
  game = next;
  previousCount = 0;
  preferences = nextPreferences;
  progress = nextProgress;
  stats = updateRewards(progress);
  clock.reset();
  drawer.reset();
  commit();
  showDeal();
}

function showDeal() {
  motion.dealSolitaire({
    stock: topCard(STOCK), groups: [byId('bases'), byId('columns')],
  });
}

function commit(mode) {
  stack.reset();
  selected = null;
  const result = outcome(game);
  if (game.moves.length) clock.start();
  if (result) clock.finish();
  const count = collected(game);
  creditedMove = null;
  if (mode === 'move' && ((previousCount < 26 && count >= 26) || result === 'won')) {
    // A replay creates a new statistics ID but retains the original cards and rules.
    const id = game.rules.draw + '/' + game.cards.join(',');
    const awards = coinAwards(storageKey, id, {progress:count, won:result === 'won'});
    pendingGC.push(...awards.filter(event => event.event !== 'milestone' || previousCount < 26));
  }
  previousCount = count;
  recordResult(result);
  save();
  render();
  GameVictory(false);
  return result;
}

// The engine has committed the move, while the DOM still holds its origins.
// A recycle and its undo reverse the normal direction of stock travel.
function transition(mode, [from, to, count] = [], origins) {
  const turn = from === STOCK || to === STOCK;
  if (turn && !game.piles[to].length) [from, to] = [to, from];
  const plan = game.cursor > 0 && game.cursor === game.moves.length ? finishPlan(game) : [];
  if (from === undefined && !plan.length) return;
  // Only cards represented by the fan need individual stock flights.
  if (turn && game.rules.draw === 3) {
    const before = Number(topCard(WASTE).dataset.gcCount ?? 0);
    count = Math.min(3, Math.abs(game.piles[WASTE].length - before));
  }
  const moved = from === undefined ? [] : game.piles[to].slice(-count);
  const starts = new Map(moved.map((id, i) => [id, origins?.[i] ??
    motion.capture(from === STOCK ? topCard(STOCK) : hosts[from].children[hosts[from].childElementCount - count + i])]));
  const flights = [];
  const covered = new Set();
  function add(id, dest, depth = 1, source = from) {
    const start = starts.get(id) ?? motion.capture(felt.querySelector('[data-card="' + id + '"]') ?? topCard(source));
    if (plan.length) {
      // The old DOM may still have the back of the last exposed card.
      start.copy = GamesChestPlayingCard.face(card(id), 'solitaire');
    }
    // The waste is re-rendered before the draw lands. Retain the old card
    // at each covered position, including the visible draw-three fan.
    let under;
    if (dest === WASTE) {
      const visible = Math.min(game.rules.draw, game.piles[WASTE].length);
      under = motion.capture(hosts[WASTE].children[visible - depth]);
    } else if (bases.includes(dest) && !covered.has(dest)) {
      under = motion.capture(topCard(dest));
    }
    covered.add(dest);
    flights.push({ from: start, dest, depth, under, flip: turn && !plan.length });
  }
  if (!plan.length || bases.includes(to)) moved.forEach((id, i) => add(id, to, count - i));
  for (const step of plan) {
    const [source, dest] = step;
    add(game.piles[source].at(-1), dest, 1, source);
    act(game, ...step);
  }
  const result = commit(mode);
  lastFocus = topCard(to ?? flights.at(-1).dest);
  if (mode === 'move' && !result) focusCard(turn ? STOCK : to);
  motion.playSolitaire(flights.map(({ from, dest, depth, under, flip }) => ({
    from, to: dest === STOCK ? topCard(STOCK) : hosts[dest].children[hosts[dest].childElementCount - depth], under, flip,
  })), mode, {
    result,
    onWin: () => GameVictory(true, labels().win, felt),
    onLoss() {
      byId('defeat-reason').textContent = labels().noJumps;
      defeatWindow.render({ heading: labels().defeat, closeLabel: labels().close });
      defeatWindow.open();
    },
  });
}

function play({ pile: from, count }, to, origins) {
  if (clock.paused || outcome(game)) return false;
  if (!act(game, from, to, count)) {
    byId('instructions').textContent = labels().invalid;
    return false;
  }
  transition('move', [from, to, count], origins);
  return true;
}

for (const [action, button] of Object.entries(buttons)) {
  button.addEventListener('click', () => {
    if (clock.paused) return;
    const path = navigate(game, action);
    if (path) transition(action, path);
  });
}

const order = mountHistoryOrder(byId('log-sort'), {
  list: byId('log'),
  onChange: renderMoves
});

function renderMoves() {
  const log = byId('log');
  byId('empty-log').hidden = game.cursor > 0;
  order.update(game.cursor, preferences.language);
  log.replaceChildren();
  const replay = deal(game.cards, game.rules);
  const names = game.moves.slice(0, game.cursor).map(([from, to, count]) => {
    const pile = replay.piles[from];
    const drawing = from === STOCK ? pile.slice(-game.rules.draw).reverse() : [];
    const name = from === STOCK ? labels().recycled :
      card(pile.at(-count)).label + (count > 1 ? ' × ' + count : '');
    move(replay, from, to, count);
    return drawing.length ? labels().drawn + ' · ' + drawing.map(id => card(id).label).join(', ') : name;
  });
  for (let offset = 0; offset < game.cursor; offset++) {
    const i = order.index(offset);
    const [from, to] = game.moves[i];
    const row = document.createElement('li');
    row.dataset.gcHistoryAnchor = i;
    if (i === game.cursor - 1) row.setAttribute('aria-current', 'step');
    row.textContent = (i + 1) + '. ' + names[i] + (from === STOCK ? '' :
      ' · ' + pileName(from) + (root.dir === 'rtl' ? ' ← ' : ' → ') + pileName(to));
    log.append(row);
  }
}

function renderHelpText(element, text) {
  const parts = text.split(/([A0-9]+[♥♦♣♠])/u);
  element.replaceChildren(...parts.map((part, i) => {
    if (i % 2 === 0) return part;
    const symbol = part.at(-1);
    const example = document.createElement('bdi');
    example.dir = 'ltr';
    example.dataset.gcSuit = symbol;
    example.setAttribute('role', 'img');
    example.setAttribute('aria-label', cardName(labels(), part.slice(0, -1), suits.indexOf(symbol)));
    example.textContent = part;
    return example;
  }));
}

function drawLabel(text) {
  return game.rules.draw === 3 ? text.drawThree : text.draw;
}

function drawSentence(text) {
  const punctuation = { hi: '।', 'zh-Hans': '。' };
  return drawLabel(text) + (punctuation[preferences.language] ?? '.');
}

function introduction(text) {
  return [text.rules, text.playHelp, drawSentence(text), text.unlimitedHelp].join(' ');
}

function paintProgress() {
  const text = labels();
  const next = themes().find(entry => !entry.available);
  renderProgress({
    coins: coins?.render(),
    language: preferences.language, primary: { kind: 'completed', count: stats.completed },
    solitaire: () => ({
      outcomes: Object.values(progress.results).map(result => result === 'won' ? 'win' : 'loss'),
      lossLabel: text.losses,
      extraMetrics: [[text.attempts, stats.completed]],
    }),
    rewards: { total: scenicIds.length, unlocked: progress.unlocked.length,
      next: next && { name: next.label, ...next.reward, detail: next.reward.description } },
  });
}

function render() {
  const text = labels();
  root.lang = preferences.language;
  clock.setLanguage(preferences.language);
  byId('show-clock').checked = preferences.showClock;
  // Detach only the display. Always keep Resume reachable while paused.
  if (!preferences.showClock && !clock.paused) clockHost.remove();
  else if (!clockHost.isConnected) clockRow.append(clockHost);
  root.dir = preferences.language === 'ar' ? 'rtl' : 'ltr';
  document.title = text.title + ' · Games Chest';
  document.querySelector('meta[name="apple-mobile-web-app-title"]').content = text.title;
  GamesChestPwaIdentity.setManifest(preferences.language);
  root.dataset.theme = root.dataset.gcPalette = preferences.contrast ? 'contrast' : preferences.theme;
  if (scenicIds.includes(root.dataset.theme)) root.dataset.scenicReward = root.dataset.theme;
  else delete root.dataset.scenicReward;
  root.toggleAttribute('data-large-text', preferences.large);
  root.classList.toggle('larger', preferences.large);
  byId('language').value = preferences.language;
  byId('language').setAttribute('aria-label', text.language);
  byId('contrast').setAttribute('aria-pressed', preferences.contrast);
  byId('contrast').setAttribute('aria-label', text.highContrast);
  byId('large').checked = preferences.large;
  board.setAttribute('aria-label', text.title);
  byId('columns').setAttribute('aria-label', text.columns);
  byId('supply').setAttribute('aria-label', text.stock + ' · ' + text.waste);
  byId('bases').setAttribute('aria-label', text.bases);
  toolbar.setAttribute('aria-label', text.title);
  const help = { stockHelp: [drawSentence(text), text.stockHelp, text.unlimitedHelp].join(' ') };
  for (const element of document.querySelectorAll('[data-copy]')) {
    const key = element.dataset.copy;
    const value = help[key] ?? text[key];
    if (element.closest('#help-dialog')) renderHelpText(element, value);
    else element.textContent = value;
  }
  byId('fullscreen').setAttribute('aria-pressed', fullscreen);
  byId("fullscreen").setAttribute("aria-label", fullscreen ? text.exitFullscreen : text.fullscreen);
  byId("help").setAttribute("aria-label", text.help);
  byId('fullscreen').querySelector('[data-gc-toolbar-label]').textContent = fullscreen ? text.exitFullscreen : text.fullscreen;
  updateTheme(gallery.catalogue.name(preferences.theme, preferences.language), text.theme);
  byId('theme').querySelector('.gc-theme-swatch').dataset.gcPalette = preferences.theme;
  updateNewGame({ label: text.newGame, optionsLabel: text.gameOptions, confirmStart: pending() });
  renderHelp({ heading: text.help, closeLabel: text.close });
  paintProgress();
  settings.render(preferences.language);
  if (backupMessage) status.textContent = text[backupMessage];
  settings.showSaveResult(!saveFailed, { scroll: false });
  byId('save-note').textContent = saveFailed ? text.saveError : '';
  for (const [key, button] of Object.entries(buttons)) {
    button.querySelector('[data-gc-toolbar-label]').textContent = undoRedoText(key, preferences.language);
    button.setAttribute("aria-label", undoRedoText(key, preferences.language));
  }
  renderUndoButtons(buttons, game.history, preferences.undo, clock.paused);
  shelf.querySelector('[data-gc-history-close]').setAttribute('aria-label', text.close);
  drawer.update('moves', () => renderMoves());
  refreshHeader();
  draw();
  refreshToolbar();
}
byId('show-clock').addEventListener('change', event => changePreferences({ showClock: event.target.checked }));
byId('language').addEventListener('change', event => changePreferences({ language: event.target.value }));
byId('contrast').addEventListener('click', () => changePreferences({ contrast: !preferences.contrast }));
byId('large').addEventListener('change', event => changePreferences({ large: event.target.checked }));
bindGamePageFullscreen(page, {
  useNative: () => false,
  onChange(active) {
    fullscreen = active;
    render();
  },
});

const { exportButton, importButton, file, status } = settings.backup;
let backupMessage;
function showBackupMessage(key) {
  backupMessage = key;
  status.textContent = labels()[key];
}
exportButton.addEventListener('click', () => {
  try {
    const backup = GamesChestBackup.stringify(preferences, progress, schema);
    const url = URL.createObjectURL(new Blob([backup], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'klondike.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { showBackupMessage('exportError'); }
});
let imported;
const confirmRestore = GamesChestDialogWindow.mountConfirmation(byId('restore'), {
  beforeConfirm() {
    mergeProgress(progress, imported.progress);
    stats = updateRewards(progress);
    changePreferences(imported.preferences);
    showBackupMessage(saveFailed ? 'saveError' : 'backupDone');
  },
});
importButton.addEventListener('click', () => file.click());
file.addEventListener('change', async () => {
  const source = file.files[0];
  if (!source) return;
  try {
    if (source.size > GamesChestBackup.maxBytes) throw Error();
    const raw = await source.text();
    imported = parseBackup(raw);
    byId('backup-preview').textContent = labels().backupPreview.replace('{count}', Object.keys(imported.progress.results).length);
    confirmRestore({ opener: importButton, heading: labels().backupImport, closeLabel: labels().close });
  } catch (error) {
    showBackupMessage(({ game: 'backupGame', version: 'backupVersion' })[error.code] ?? 'backupError');
  } finally { file.value = ''; }
});
const sky = 'starry-sky';
coins = connectCoins({
  game:storageKey, progress:byId('progress'), trigger:byId('my-progress'),
  settingsAnchor:document.querySelector('[data-gc-settings-undo]'),
  storageOK:()=>!saveFailed, repaint:paintProgress,
  applySky:()=>changePreferences({theme:sky,contrast:false}),
  freeSky:()=>progress.unlocked.includes(sky) ||
    JSON.parse(localStorage.getItem(storageKey+'.progress'))?.unlocked?.includes(sky),
  grantSky() { if (!progress.unlocked.includes(sky)) progress.unlocked.push(sky); },
  pending:()=>pendingGC,
  acknowledge(batch, credited) {
    pendingGC = pendingGC.filter(item=>!batch.includes(item));
    const key = game.rules.draw + '/' + game.cards.join(',');
    const earned = credited.filter(item=>item.id===key).reduce((sum,item)=>sum+item.amount,0);
    if (earned) {
      creditedMove = {cursor:game.cursor, earned};
      showAward();
    }
  },
  read() {
    const text = labels();
    const reward = stats.rewards[sky];
    const n = value => new Intl.NumberFormat(preferences.language).format(value);
    return {
      language:preferences.language, gameName:text.title,
      rules:[[text.bases+' · '+n(26),75],[text.wins,125]],
      sky:{name:gallery.catalogue.name(sky,preferences.language), owned:progress.unlocked.includes(sky),
        active:preferences.theme===sky && !preferences.contrast,
        goal:text.wins+' '+n(Math.min(reward.count,reward.goal))+'/'+n(reward.goal)}
    };
  }
});
function showAward() {
  if (!creditedMove || creditedMove.cursor !== game.cursor) return;
  const amount = new Intl.NumberFormat(preferences.language).format(creditedMove.earned);
  byId('instructions').append(' · +'+amount+' GC');
}
recordResult(outcome(game));
save();
render();
coins.sync();
GamesChestWelcome.mount({
  game: storageKey,
  destination: byId('settings').querySelector('.settings-body'),
  getTitle: language => (copy[language] ?? copy.en).welcome,
  getContent: language => introduction(copy[language]),
});

if (!resumed) showDeal();
else if (!clock.paused) transition('move');

// These classic scripts insert their panels before <main>, so start them after mountGamePage.
const { pwaInstall, pwaUpdate } = byId('game-entry').dataset;
for (const url of [pwaInstall, pwaUpdate]) {
  const script = document.createElement('script');
  script.src = url;
  if (url === pwaUpdate) script.dataset.versionUrl = 'version.json';
  document.head.append(script);
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    console.warn('Games Chest: could not register the service worker.');
  });
}
