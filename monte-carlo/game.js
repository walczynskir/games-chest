import { createClockStore, mountSolitaireClock } from './vendor/games-chest-ui/game-clock.js?v=1.51.3-e3a428a6dd27';
import { mountCardPileViewer } from './vendor/games-chest-ui/card-pile.js?v=1.51.3-e3a428a6dd27';
import { bindGamePageFullscreen, bindGamePageOrientation, mountGamePage } from './vendor/games-chest-ui/game-page.js?v=1.51.3-e3a428a6dd27';
import { mountGameHeader } from './vendor/games-chest-ui/game-header.js?v=1.51.3-e3a428a6dd27';
import { bindSettingsInfo, mountSettingsDialog } from './vendor/games-chest-ui/shared-settings.js?v=1.51.3-e3a428a6dd27';
import { renderUndoButtons, undoRedoText } from './vendor/games-chest-ui/shared-undo-redo.js?v=1.51.3-e3a428a6dd27';
import { mountHistoryOrder, mountHistoryPanel } from './vendor/games-chest-ui/history-panel.js?v=1.51.3-e3a428a6dd27';
import { cardName, copy } from './strings.js?v=1.0.0';
import {
  suits, suit, rank, cells, accepts, targets, outcome, finishPlan, deal, move,
} from './engine.js?v=1.0.0';
import { newMatch, resume, act, navigate } from './session.js?v=1.0.0';
import { mergeProgress, updateRewards } from './progress.js';

import { load, saveSession, schema, storageKey } from './storage.js?v=1.0.0';
const byId = id => document.getElementById(id);
const root = document.documentElement;
const page = byId('game-page');
const board = byId('board');
const toolbar = byId('toolbar');
const gallery = GamesChestThemeGallery;
const { standardIds, scenicIds } = gallery.catalogue;
const themeIds = [...standardIds, ...scenicIds];
bindGamePageOrientation(document.body);

let { saved, preferences, progress, game } = load();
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

  },
});
const clockHost = board.querySelector('.gc-game-clock');
const clockRow = clockHost.parentElement;

function save() {
  try {
    saveSession(clockStore, clock.snapshot(), game, preferences, progress);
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

const STOCK = 20, DISCARD = 21;
const hosts = [...cells, STOCK, DISCARD].map(i => {
  const host = document.createElement('div');
  host.dataset.pile = i;
  byId(i < STOCK ? 'table' : 'supply').append(host);
  return host;
});
const topCard = i => hosts[i].lastElementChild;
const position = i => (Math.floor(i / 5) + 1) + ', ' + (i % 5 + 1);
const cellName = i => labels().row + ' ' + (Math.floor(i / 5) + 1) + ' · ' + labels().column + ' ' + (i % 5 + 1);

function preview(entry) {
  const scene = document.createElement('span');
  scene.className = 'gc-theme-preview-scene monte-preview';
  scene.dataset.gcPalette = entry.id;
  scene.dir = 'ltr';
  for (const id of [31, 19, 0, 37, 46, 5, 14, 34, 11, 12]) {
    const host = document.createElement('span');
    GamesChestSolitaireLayout.renderPile(host, { cards: [card(id)], label: labels().title });
    scene.append(host);
  }
  return scene;
}

let lastFocus;
function focusCard(i) {
  lastFocus = topCard(i);
  if (lastFocus.disabled) lastFocus = felt.querySelector('#table button:enabled') ?? byId('new-game');
  lastFocus.focus({ preventScroll: true });
}

const stack = GamesChestCardStack.mount(felt, {
  key: i => i, motion, touchTarget: 'card',
  canDrop: (from, to) => !clock.paused && accepts(game, from, to),
  onSelect(ref, target) {
    selected = ref;
    draw();
    focusCard(target);
  },
  onMove: play,
  onDoubleTap(from) {
    const options = targets(game, from);
    if (options.length === 1) return play(from, options[0]);
    // Keep an ambiguous card selected for an explicit choice.
    return options.length > 1;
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

const viewer = mountCardPileViewer({
  id: 'pairs-view', labels, beforeOpen: () => stack.reset(),
  restoreFocus: () => focusCard(DISCARD),
});

function draw() {
  const text = labels();
  const possible = selected == null ? [] : targets(game, selected);
  const result = outcome(game);
  const count = game.removed.length;
  byId('score').textContent = count + ' / ' + game.cards.length;
  byId('meter').max = game.cards.length;
  byId('meter').value = count;
  const prompt = selected == null ? 'choose' : possible.length ? 'land' : 'blocked';
  byId('instructions').textContent = text[result === 'won' ? 'win' : result === 'lost' ? 'noJumps' : prompt];
  for (const i of cells) {
    const id = game.table[i];
    GamesChestSolitaireLayout.renderPile(hosts[i], {
      cards: id == null ? [] : [card(id)], label: cellName(i),
      bind(button, { empty }) {
        if (result || empty) {
          button.disabled = true;
          return;
        }
        const legal = possible.includes(i);
        stack.bind(button, { ref: i, value: id, selected, movable: true, count: 1, legal });
        button.toggleAttribute('data-pair', targets(game, i).length > 0);
        button.toggleAttribute('data-match', legal);
        if (legal) button.setAttribute('aria-label', button.getAttribute('aria-label') + ' · ' + text.land);
      },
    });
  }
  GamesChestSolitaireLayout.renderPile(hosts[STOCK], {
    kind: 'stock', count: game.stock.length, showCount: !!game.stock.length,
    label: text.stock, backLabel: text.stock, bind(button) { button.disabled = true; },
  });
  GamesChestSolitaireLayout.renderPile(hosts[DISCARD], {
    kind: 'foundation', cards: game.removed.slice(-1).map(card), label: text.bases,
    count, showCount: !!count,
    bind(button) {
      if (!count) button.disabled = true;
      else viewer.bind(button, { host: hosts[DISCARD], cards: game.removed.map(card), label: text.bases, first: true });
    },
  });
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
const variants = reset.querySelector('form').elements.decks;
bindSettingsInfo(reset);
const dealDialog = GamesChestNewGameDialog.mountSolitaire(reset, {
  pending,
  prepare() {
    variants.value = String(preferences.rules);
  },
  onDeal(action) {
    restart(action === 'new' ? Number(variants.value) : undefined, action === 'replay');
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
      saveSession(clockStore, null, next, nextPreferences, nextProgress);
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
    stock: topCard(STOCK), groups: [byId('table')],
  });
}

function coinCount() { return game.removed.length / 2; }
let previousCountGC = coinCount();

function commit(live = false) {
  stack.reset();
  selected = null;
  const result = outcome(game);
  if (game.moves.length) clock.start();
  if (result) clock.finish();
  const progressGC = coinCount();
  const milestoneGC = game.cards.length / 4;
  if (live && (result === 'won' || (previousCountGC < milestoneGC && progressGC >= milestoneGC))) {
    const receipt = JSON.stringify([game.cards, game.variant, game.rules]);
    window.GamesChestCoins?.submit(receipt, { progress:progressGC, won:result === 'won', fives:game.cards.length === 104 });
  }
  previousCountGC = progressGC;
  recordResult(result);
  save();
  render();
  GameVictory(false);
  return result;
}

// Match the pre-move and post-move slots by physical card ID. A single
// removal may also slide several rows, draw new cards or finish the deal.
function transition(before, mode, from, origins, stock = []) {
  const flights = [];
  for (const i of cells) {
    const id = before[i];
    if (id == null || id === game.table[i]) continue;
    const dest = game.table.indexOf(id);
    const start = i === from && origins?.[0] || motion.capture(topCard(i));
    const back = dest < 0 && mode === 'undo';
    flights.push({ from: start, dest: back ? STOCK : dest < 0 ? DISCARD : dest, flip: back });
  }
  for (const i of cells) {
    const id = game.table[i];
    if (id == null || before.includes(id)) continue;
    const flip = mode !== 'undo';
    const start = motion.capture(topCard(flip ? STOCK : DISCARD));
    if (!flip) start.copy = GamesChestPlayingCard.face(card(id), 'solitaire');
    flights.push({ from: start, dest: i, flip });
  }
  // The last refill may itself lead to a forced finish. Include the
  // newly drawn cards even when they never occupied a rendered slot.
  if (stock.length && !game.stock.length && outcome(game) === 'won') {
    for (const id of stock) {
      flights.push({ from: motion.captureBack(topCard(STOCK)), dest: DISCARD, reveal: card(id) });
    }
  }
  let previous = flights.some(item => item.dest === DISCARD) ? motion.capture(topCard(DISCARD)) : null;
  const result = commit(mode === 'move');
  if (mode === 'move' && !result) focusCard(from);
  motion.playSolitaire(flights.map(({ from, dest, flip, reveal }) => {
    const slot = topCard(dest);
    if (dest !== DISCARD) return { from, to: slot, flip };
    // Two different faces arrive at the same stack.
    const to = motion.capture(slot);
    to.copy = reveal ? GamesChestPlayingCard.face(reveal, 'solitaire') : from.copy;
    to.target = slot.querySelector('.gc-playing-card');
    const under = previous;
    previous = null;
    return { from, to, flip: !!reveal, under };
  }), mode, {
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
  const before = [...game.table];
  const stock = game.stock.slice(0,20);
  if (!act(game, from, to)) return false;
  for (const step of finishPlan(game)) act(game, ...step);
  transition(before, 'move', from, origins, stock);
  return true;
}

for (const [action, button] of Object.entries(buttons)) {
  button.addEventListener('click', () => {
    if (clock.paused) return;
    const before = [...game.table];
    if (navigate(game, action)) transition(before, action);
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
    const name = [from, to].map(i => card(replay.table[i]).label + ' (' + position(i) + ')').join(' + ');
    move(replay, from, to);
    return name;
  });
  for (let offset = 0; offset < game.cursor; offset++) {
    const i = order.index(offset);
    const row = document.createElement('li');
    row.dataset.gcHistoryAnchor = i;
    if (i === game.cursor - 1) row.setAttribute('aria-current', 'step');
    row.textContent = (i + 1) + '. ' + names[i];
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
  return (game.rules === 2 ? text.double : text.single) + '. ' + text.rules;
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
  byId('table').setAttribute('aria-label', text.title);
  byId('supply').setAttribute('aria-label', text.stock + ' · ' + text.bases);
  toolbar.setAttribute('aria-label', text.title);
  const help = { rules: introduction(text) };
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
    link.download = 'monte-carlo.json';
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
    imported = GamesChestBackup.parse(raw, schema);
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
