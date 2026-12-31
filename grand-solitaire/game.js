import { createClockStore, mountSolitaireClock } from './vendor/games-chest-ui/game-clock.js?v=1.49.0-504ced2603ab';
import { migrateSave } from './migration.js';
import { mountCardPileViewer } from './vendor/games-chest-ui/card-pile.js?v=1.49.0-504ced2603ab';
import { bindGamePageFullscreen, bindGamePageOrientation, mountGamePage } from './vendor/games-chest-ui/game-page.js?v=1.49.0-504ced2603ab';
import { mountGameHeader } from './vendor/games-chest-ui/game-header.js?v=1.49.0-504ced2603ab';
import { bindSettingsInfo, mountSettingsDialog } from './vendor/games-chest-ui/shared-settings.js?v=1.49.0-504ced2603ab';
import { renderUndoButtons, undoRedoText } from './vendor/games-chest-ui/shared-undo-redo.js?v=1.49.0-504ced2603ab';
import { mountHistoryOrder, mountHistoryPanel } from './vendor/games-chest-ui/history-panel.js?v=1.49.0-504ced2603ab';
import { cardName, copy, languages } from './strings.js?v=1.9.0';
import {
  suits, suit, rank, columns, bases, STOCK, WASTE, PASSES, baseSuit, canRecycle,
  deal, move, accepts, targets, collected, outcome, rulesFor, finishPlan,
} from './engine.js?v=1.9.0';
import { newMatch, resume, act, navigate, snapshot, validId } from './session.js?v=1.9.0';
import { mergeProgress, updateRewards } from './progress.js';

const storageKey = 'grand-solitaire';
const byId = id => document.getElementById(id);
const root = document.documentElement;
const page = byId('game-page');
const board = byId('board');
const toolbar = byId('toolbar');
const gallery = GamesChestThemeGallery;
const { standardIds, scenicIds } = gallery.catalogue;
const themeIds = [...standardIds, ...scenicIds];
const schema = {
  game: storageKey, languages,
  options: {
    showClock: value => typeof value === 'boolean',
    undo: value => typeof value === 'boolean',
    rules: value => typeof value?.kingsOnEmpty === 'boolean' &&
      typeof value.unlimitedPasses === 'boolean' &&
      (Object.hasOwn(value, 'easy')
        ? value.easy === true && !value.kingsOnEmpty && value.unlimitedPasses && Object.keys(value).length === 3
        : Object.keys(value).length === 2),
  },
  validProgress: data => data && typeof data.results === 'object' && data.results &&
    !Array.isArray(data.results) && Object.entries(data.results).every(([id, value]) =>
      validId(id) && ['won', 'lost', 'interrupted'].includes(value)) &&
    Object.keys(data).length === 2 && Array.isArray(data.unlocked) && data.unlocked.every(theme => scenicIds.includes(theme)),
};
function read(key) {
  try { return JSON.parse(localStorage.getItem(key)) ?? {}; }
  catch { return {}; }
}
await migrateSave();
bindGamePageOrientation(document.body);

const saved = read(storageKey);
const previous = saved.preferences ?? {};
let progress = read(storageKey + '.progress');
if (!schema.validProgress(progress)) progress = { results: {}, unlocked: [] };
let preferences = {
  language: languages.includes(previous.language) ? previous.language : 'pl',
  theme: [...standardIds, ...progress.unlocked].includes(previous.theme) ? previous.theme : 'classic',
  large: previous.large === true, contrast: previous.contrast === true,
  showClock: previous.showClock !== false,
  undo: previous.undo === true,
  rules: rulesFor(previous.rules),
};
let game = resume(saved.match);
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

const clockStore = createClockStore(storageKey);
const clock = mountSolitaireClock(board, {
  language: preferences.language, saved: game.id === saved.match?.id ? saved.timing : null,
  started: game.moves.length > 0, finished: Boolean(outcome(game)),
  onCheckpoint() {
    try { clockStore.checkpoint(clock.snapshot()); } catch { saveFailed = true; }
  },
  onPauseChange(paused) {
    stack.reset();
    selected = null;
    render();
    if (!paused) finishIfClear();
  },
});
const clockHost = board.querySelector('.gc-game-clock');
const clockRow = clockHost.parentElement;

function save() {
  try {
    localStorage.setItem(storageKey + '.progress', JSON.stringify(progress));
    const match = snapshot(game);
    clockStore.write({ preferences, match }, clock.snapshot());
    saveFailed = false;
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
  backupScope: language => copy[language].backupHint,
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
  if (bases.includes(i)) return labels().base + ' ' + labels().suits.split(' ')[baseSuit(i)] + ' ' + (i < 16 ? 1 : 2);
  return i === STOCK ? labels().stock : labels().waste;
}

function preview(entry) {
  const scene = document.createElement('span');
  scene.className = 'gc-theme-preview-scene grand-solitaire-preview';
  scene.dataset.gcPalette = entry.id;
  scene.dir = 'ltr';
  for (const ids of [[38, 35, 34], [17, 15, 14], [21, 12, 11], [26, 44, 43], [18, 19, 20], [8, 24, 23]]) {
    const pile = document.createElement('span');
    GamesChestSolitaireLayout.renderPile(pile, { cards: ids.map(card), label: labels().column });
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
byId('supply').append(hosts[WASTE], hosts[STOCK]);

const topCard = i => hosts[i].lastElementChild;
let lastFocus;
function focusCard(ref) {
  lastFocus = topCard(ref);
  if (lastFocus.disabled) {
    lastFocus = felt.querySelector('button:enabled') ?? byId('new-game');
  }
  lastFocus.focus({ preventScroll: true });
}

const stack = GamesChestCardStack.mount(felt, {
  key: i => i, motion, touchTarget: 'card',
  canDrop: (from, to) => accepts(game, from, to),
  onSelect(ref, target) {
    selected = ref;
    draw();
    focusCard(target);
  },
  onMove: play,
  onDoubleTap(from) {
    const to = targets(game, from).find(i => bases.includes(i));
    return to !== undefined && play(from, to);
  },
});
felt.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    const i = selected;
    selected = null;
    stack.reset();
    draw();
    if (i != null) focusCard(i);
  }
});

const columnView = mountCardPileViewer({
  id: 'column-view', labels, beforeOpen: () => stack.reset(),
  restoreFocus: host => focusCard(hosts.indexOf(host)),
});

function draw() {
  const text = labels();
  const piles = game.piles;
  const possible = selected == null ? [] : targets(game, selected);
  const result = outcome(game);
  const count = collected(game);
  const recycle = canRecycle(game);
  byId('score').textContent = count + ' / 104';
  byId('meter').value = count;
  const limit = game.rules.unlimitedPasses ? '∞' : PASSES;
  const counter = document.createElement('bdi');
  counter.dir = 'ltr';
  counter.textContent = game.pass + '/' + limit;
  const stockLabel = document.createElement('span');
  stockLabel.textContent = text.stock + ' ';
  byId('pass').replaceChildren(stockLabel, counter);
  const prompt = selected != null ? (possible.length ? 'land' : 'blocked') :
    piles[STOCK].length ? 'choose' : recycle ? 'again' : 'chooseCard';
  byId('instructions').textContent = text[result === 'won' ? 'win' : result === 'lost' ? 'noJumps' : prompt];
  for (const [i, pile] of piles.entries()) {
    const column = columns.includes(i);
    const foundation = bases.includes(i);
    const stock = i === STOCK;
    const symbol = foundation ? suits[baseSuit(i)] : '';
    const label = stock && recycle ? text.recycle : stock && pile.length ? text.draw : pileName(i);
    GamesChestSolitaireLayout.renderPile(hosts[i], {
      preview: column ? columnView : undefined,
      kind: column ? 'tableau' : foundation ? 'foundation' : stock ? 'stock' : 'waste',
      cards: stock ? [] : (column ? pile : pile.slice(-1)).map(card),
      count: pile.length, label, backLabel: text.stock, redeal: stock && recycle,
      showCount: stock && !!pile.length,
      marker: foundation ? 'A' + symbol : '',
      bind(button, { card, top, empty }) {
        if (empty && foundation) {
          button.firstElementChild.dataset.gcSuit = symbol;
          button.setAttribute('aria-label', label + ' · ' + cardName(text, 'A', baseSuit(i)));
        }
        if (stock) {
          button.disabled = !!result || (!recycle && empty);
          button.addEventListener('click', () => play(STOCK, WASTE));
          return;
        }
        if (result || (empty && i === WASTE)) {
          button.disabled = true;
          return;
        }
        const legal = possible.includes(i);
        const movable = !foundation && !empty;
        const stockBelow = i === WASTE && pile.length > 1 ? { count: pile.length - 1 } : undefined;
        stack.bind(button, { ref: i, value: card?.id, selected, movable, stockBelow, count: 1, legal });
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
      reward: reward && { goal: reward.goal, count: reward.count, description: text[reward.label] } };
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
const easy = byId('easy-mode');
const kings = byId('kings-on-empty');
const unlimited = byId('unlimited-passes');
// Toggling the preset off restores any choices made in this dialog.
let customRules;
function showRules() {
  const rules = easy.checked ? rulesFor({ easy: true }) : customRules;
  kings.disabled = unlimited.disabled = easy.checked;
  kings.checked = rules.kingsOnEmpty;
  unlimited.checked = rules.unlimitedPasses;
}
easy.addEventListener('change', () => {
  if (easy.checked) customRules = { kingsOnEmpty: kings.checked, unlimitedPasses: unlimited.checked };
  showRules();
});
bindSettingsInfo(reset);
const dealDialog = GamesChestNewGameDialog.mountSolitaire(reset, {
  pending,
  prepare() {
    easy.checked = preferences.rules.easy === true;
    customRules = easy.checked ? rulesFor() : preferences.rules;
    showRules();
  },
  onDeal(action) {
    const rules = action === 'new' ? rulesFor({
      easy: easy.checked, kingsOnEmpty: kings.checked, unlimitedPasses: unlimited.checked,
    }) : undefined;
    restart(rules, action === 'replay');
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
  const nextPreferences = { ...preferences, rules };
  const nextProgress = structuredClone(progress);
  if (pending()) nextProgress.results[game.id] = 'interrupted';
  const progressKey = storageKey + '.progress';
  try {
    const previous = localStorage.getItem(progressKey);
    try {
      localStorage.setItem(progressKey, JSON.stringify(nextProgress));
      clockStore.write({ preferences: nextPreferences, match: snapshot(next) }, null);
    } catch (error) {
      if (previous === null) localStorage.removeItem(progressKey);
      else localStorage.setItem(progressKey, previous);
      throw error;
    }
  } catch {
    saveFailed = true;
    render();
    return;
  }
  game = next;
  previousCountGC = coinCount();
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

function coinCount() { return collected(game); }
let previousCountGC = coinCount();

function commit(live = false) {
  stack.reset();
  selected = null;
  const result = outcome(game);
  if (game.moves.length) clock.start();
  if (result) clock.finish();
  const progressGC = coinCount();
  const milestoneGC = 52;
  if (live && (result === 'won' || (previousCountGC < milestoneGC && progressGC >= milestoneGC))) {
    const receipt = JSON.stringify([game.cards, game.variant, game.rules]);
    window.GamesChestCoins?.submit(receipt, { progress:progressGC, won:result === 'won' });
  }
  previousCountGC = progressGC;
  recordResult(result);
  save();
  render();
  GameVictory(false);
  return result;
}

// Capture all sources before the single redraw. The triggering move is
// already in the history, but the DOM still shows the previous position.
function finishIfClear(trigger) {
  if (clock.paused || game.cursor !== game.moves.length) return false;
  const plan = finishPlan(game);
  if (!plan.length) return false;

  const flights = [];
  const covered = new Set();
  function addFlight(from, to) {
    const under = covered.has(to) ? null : motion.capture(topCard(to));
    covered.add(to);
    flights.push({ from, to, under });
  }
  if (trigger && bases.includes(trigger.to)) addFlight(trigger.start, trigger.to);
  for (const [from, to] of plan) {
    const pile = game.piles[from];
    const id = pile.at(-1);
    let start;
    if (id === trigger?.id) {
      start = trigger.start;
    } else if (from === WASTE) {
      // Only the top waste card has a DOM node.
      start = motion.capture(topCard(WASTE));
    } else {
      start = motion.capture(hosts[from].children[pile.length - 1]);
    }
    if (from === WASTE) start.copy = GamesChestPlayingCard.face(card(id), 'solitaire');
    addFlight(start, to);
    act(game, from, to);
  }

  const result = commit(true);
  motion.playSolitaire(flights.map(flight => ({ ...flight, to: topCard(flight.to) })), 'move', {
    result, onWin: () => GameVictory(true, labels().win, felt),
  });
  return true;
}

// Move the exposed card only. Recycling and undo can reverse the flight.
function transition(from, to, mode, origins) {
  const turn = from === STOCK || to === STOCK;
  if (turn) {
    to = game.piles[WASTE].length && (mode !== 'undo' || !game.piles[STOCK].length) ? WASTE : STOCK;
    from = to === STOCK ? WASTE : STOCK;
  }
  const start = origins?.[0] ?? motion.capture(topCard(from));
  if (mode === 'move' && finishIfClear({ start, to, id: game.piles[to].at(-1) })) return;
  const coversWaste = to === WASTE && topCard(to).querySelector('.gc-playing-card');
  const under = bases.includes(to) || coversWaste ? motion.capture(topCard(to)) : null;
  const result = commit(mode === 'move');
  lastFocus = topCard(to);
  if (mode === 'move' && result !== 'lost') focusCard(turn ? STOCK : to);
  motion.playSolitaire([{ from: start, to: topCard(to), flip: turn, under }], mode, {
    result,
    onWin: () => GameVictory(true, labels().win, felt),
    onLoss() {
      byId('defeat-reason').textContent = labels().noJumps;
      defeatWindow.render({ heading: labels().defeat, closeLabel: labels().close });
      defeatWindow.open();
    },
  });
}

function play(from, to, origins) {
  if (clock.paused) return false;
  if (!act(game, from, to)) {
    byId('instructions').textContent = labels().invalid;
    return false;
  }
  transition(from, to, 'move', origins);
  return true;
}

for (const [action, button] of Object.entries(buttons)) {
  button.addEventListener('click', () => {
    if (clock.paused) return;
    const path = navigate(game, action);
    if (path) transition(...path, action);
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
  const names = game.moves.slice(0, game.cursor).map(([from, to]) => {
    const pile = replay.piles[from];
    const name = from === STOCK ? (pile.length ? labels().drawn + ' · ' + card(pile.at(-1)).label : labels().recycled)
      : card(pile.at(-1)).label;
    move(replay, from, to);
    return name;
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

function introduction(text) {
  return text.rules + ' ' + (game.rules.unlimitedPasses ? text.unlimitedHelp : text.fourPasses);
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
  const manifest = document.querySelector('link[rel="manifest"]');
  const path = preferences.language === 'pl' ? 'manifest.webmanifest' : 'manifest-' + preferences.language + '.webmanifest';
  if (manifest.getAttribute('href') !== path) manifest.href = path;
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
  const help = {
    rules: introduction(text),
    easyHelp: text.anyCard + ' ' + text.unlimitedHelp,
    playHelp: text.playHelp + ' ' + (game.rules.easy ? text.anyCard : game.rules.kingsOnEmpty ? text.kingsHelp : text.wasteOnly),
    stockHelp: game.rules.unlimitedPasses ? text.stockHelp : text.stockHelp + ' ' + text.lastPass,
  };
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
  const next = themes().find(entry => !entry.available);
  renderProgress({
    language: preferences.language, primary: { kind: 'completed', count: stats.completed },
    solitaire: () => ({
      outcomes: Object.values(progress.results).map(result => result === 'won' ? 'win' : 'loss'),
      lossLabel: text.losses,
      extraMetrics: [[text.attempts, stats.completed]],
    }),
    rewards: { total: scenicIds.length, unlocked: progress.unlocked.length,
      next: next && { name: next.label, ...next.reward, detail: next.reward.description } },
  });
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
    link.download = 'grand-solitaire.json';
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
    // Preserve local choices absent from pre-0.2 or pre-1.0 backups.
    const options = JSON.parse(raw)?.configuration?.options;
    const validators = { ...schema.options };
    if (!Object.hasOwn(options, 'showClock')) delete validators.showClock;
    if (!Object.hasOwn(options, 'rules')) delete validators.rules;
    imported = GamesChestBackup.parse(raw, { ...schema, options: validators });
    if (![...standardIds, ...imported.progress.unlocked].includes(imported.preferences.theme)) throw Error();
    byId('backup-preview').textContent = labels().backupPreview.replace('{count}', Object.keys(imported.progress.results).length);
    confirmRestore({ opener: importButton, heading: labels().backupImport, closeLabel: labels().close });
  } catch (error) {
    showBackupMessage(({ game: 'backupGame', version: 'backupVersion' })[error.code] ?? 'backupError');
  } finally { file.value = ''; }
});
recordResult(outcome(game));
save();
render();
GamesChestWelcome.mount({
  game: storageKey,
  destination: byId('settings').querySelector('.settings-body'),
  getTitle: language => (copy[language] ?? copy.en).welcome,
  getContent: language => introduction(copy[language]),
});

if (saved.match?.id !== game.id) showDeal();
else if (pending()) finishIfClear();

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

window.GamesChestCoins?.configure({
  sky:()=>themes().find(entry=>entry.id==='starry-sky'),
  saved:()=>JSON.parse(localStorage.getItem(storageKey+'.progress'))?.unlocked?.includes('starry-sky'),
  grant() {
    if (!progress.unlocked.includes('starry-sky')) {
      progress.unlocked.push('starry-sky');
      save();
    }
  },
  use:()=>changePreferences({theme:'starry-sky',contrast:false}),
  units:()=>labels().bases || labels().base
});
