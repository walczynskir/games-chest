import { mountSolitaireClock } from './vendor/games-chest-ui/game-clock.js?v=1.51.0-305997c5930b';
import { mountCardPileViewer } from './vendor/games-chest-ui/card-pile.js?v=1.51.0-305997c5930b';
import { bindGamePageFullscreen, bindGamePageOrientation, mountGamePage } from './vendor/games-chest-ui/game-page.js?v=1.51.0-305997c5930b';
import { mountGameHeader } from './vendor/games-chest-ui/game-header.js?v=1.51.0-305997c5930b';
import { mountSettingsDialog } from './vendor/games-chest-ui/shared-settings.js?v=1.51.0-305997c5930b';
import { renderUndoButtons, undoRedoText } from './vendor/games-chest-ui/shared-undo-redo.js?v=1.51.0-305997c5930b';
import { mountHistoryOrder, mountHistoryPanel } from './vendor/games-chest-ui/history-panel.js?v=1.51.0-305997c5930b';
import { cardName, copy } from './strings.js?v=1.2.0';
import {
  suits, suit, rank, columns, bases, bouquet, baseSuit, runLength,
  deal, move, accepts, targets, collected, outcome, finishPlan,
} from './engine.js?v=1.1.0';
import { newMatch, resume, act, navigate } from './session.js?v=1.1.0';
import { mergeProgress, updateRewards } from './progress.js?v=1.0.0';
import { storageKey, schema, persist, restore, checkpoint, parseBackup } from './storage.js?v=1.2.0';

const byId = id => document.getElementById(id);
const root = document.documentElement;
const page = byId('game-page');
const board = byId('board');
const toolbar = byId('toolbar');
const gallery = GamesChestThemeGallery;
const { standardIds, scenicIds } = gallery.catalogue;
const themeIds = [...standardIds, ...scenicIds];
bindGamePageOrientation(document.body);
let { game, preferences, progress, timing, resumed } = restore();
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
    persist(game, preferences, progress, clock.snapshot());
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
  if (bases.includes(i)) return labels().base + ' ' + labels().suits.split(' ')[baseSuit(i)];
  return labels().bouquet + ' ' + (bouquet.indexOf(i) + 1);
}

function preview(entry) {
  const scene = document.createElement('span');
  scene.className = 'gc-theme-preview-scene flower-garden-preview';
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
for (let i = 0; i < columns.length; i += 2) {
  const pair = document.createElement('div');
  pair.className = 'bed-pair';
  pair.append(hosts[i], hosts[i + 1]);
  byId('columns').append(pair);
}
byId('bouquet').append(...bouquet.map(i => hosts[i]));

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
  const button = byId('columns').querySelector('[data-gc-stack-lifted]')?.previousElementSibling;
  if (!button) return;
  exposed = { button, edge: button.firstElementChild };
  button.replaceChildren(GamesChestPlayingCard.face(card(Number(button.dataset.card)), 'solitaire'));
}).observe(byId('columns'), { subtree: true, attributeFilter: ['data-gc-stack-lifted'] });

function bedDirection() {
  return getComputedStyle(felt).getPropertyValue('--garden-spread').trim() || 'down';
}

function draw() {
  const direction = bedDirection();
  const text = labels();
  const possible = selected ? targets(game, selected.pile, selected.count) : [];
  const result = outcome(game);
  const count = collected(game);
  byId('score').textContent = count + ' / 52';
  byId('meter').value = count;
  const prompt = selected ? (possible.length ? 'land' : 'blocked') : 'chooseCard';
  byId('instructions').textContent = text[result === 'won' ? 'win' : result === 'lost' ? 'noJumps' : prompt];
  for (const [i, pile] of game.piles.entries()) {
    const column = columns.includes(i);
    const foundation = bases.includes(i);
    const symbol = foundation ? suits[baseSuit(i)] : '';
    const label = pileName(i);
    const cards = (column ? pile : pile.slice(-1)).map(card);
    const run = runLength(pile);
    GamesChestSolitaireLayout.renderPile(hosts[i], {
      direction: column ? direction : 'stack',
      kind: column ? 'tableau' : foundation ? 'foundation' : 'reserve',
      cards, count: pile.length, label, showCount: foundation && pile.length > 0,
      marker: foundation ? 'A' + symbol : '',
      bind(button, { card, index, top, empty }) {
        if (card) button.dataset.card = card.id;
        if (empty && foundation) {
          button.firstElementChild.dataset.gcSuit = symbol;
          button.setAttribute('aria-label', label + ' · ' + cardName(text, 'A', baseSuit(i)));
        }
        const count = pile.length - index;
        if (column && !top && count > run) {
          columnView.bind(button, { host: hosts[i], cards, label, first: index === 0 });
          return;
        }
        if (result || (empty && bouquet.includes(i))) {
          button.disabled = true;
          return;
        }
        const legal = top && possible.includes(i);
        const movable = !foundation && !empty;
        if (!top) button.setAttribute('aria-label', button.getAttribute('aria-label') + ' · ' + text.sequence + ' × ' + count);
        if (movable && targets(game, i, count).length) button.dataset.playable = '';
        stack.bind(button, { ref: { pile: i, count }, value: card?.id, selected, movable, count, legal });
        if (legal) button.setAttribute('aria-label', button.getAttribute('aria-label') + ' · ' + text.land);
        if (!movable && !legal) button.tabIndex = -1;
      },
    });
    hosts[i].title = label;
  }
}

// Rebuild the exposed indices only when rotation changes the spread.
new ResizeObserver(() => {
  if (hosts[0].dataset.gcSpread === bedDirection()) return;
  const active = document.activeElement;
  const pile = felt.contains(active) && active.closest('[data-pile]');
  const index = pile && Array.from(pile.children).indexOf(active);
  stack.reset();
  draw();
  if (pile && index >= 0) focusCard(Number(pile.dataset.pile), pile.childElementCount - index);
}).observe(felt);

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
const dealDialog = GamesChestNewGameDialog.mountSolitaire(reset, {
  pending,
  onDeal(action) {
    restart(action === 'replay');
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

function restart(repeat = false) {
  const next = repeat ? GamesChestNewGameDialog.replayMatch(game, resume) : newMatch();
  const nextPreferences = preferences;
  const nextProgress = structuredClone(progress);
  if (pending()) nextProgress.results[game.id] = 'interrupted';
  const progressKey = storageKey + '.progress';
  try {
    const previous = localStorage.getItem(progressKey);
    try {
      persist(next, nextPreferences, nextProgress, null);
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
    groups: [byId('columns'), byId('bouquet')],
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
  const milestoneGC = 26;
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

// A resumed deal can already be clear. Leave untouched deals and any
// position under review via Undo alone until play continues.
function transition(mode, [from, to, count] = [], origins) {
  const plan = game.cursor > 0 && game.cursor === game.moves.length ? finishPlan(game) : [];
  if (from === undefined && !plan.length) return;
  const moved = from === undefined ? [] : game.piles[to].slice(-count);
  const starts = new Map(moved.map((id, i) => [id, origins?.[i] ??
    motion.capture(hosts[from].children[hosts[from].childElementCount - count + i])]));
  const flights = [];
  const covered = new Set();
  function add(id, dest, depth = 1) {
    const start = starts.get(id) ?? motion.capture(felt.querySelector('[data-card="' + id + '"]'));
    const under = bases.includes(dest) && !covered.has(dest) ? motion.capture(topCard(dest)) : null;
    covered.add(dest);
    flights.push({ from: start, dest, depth, under });
  }
  if (!plan.length || bases.includes(to)) moved.forEach((id, i) => add(id, to, count - i));
  for (const step of plan) {
    const [source, dest] = step;
    add(game.piles[source].at(-1), dest);
    act(game, ...step);
  }
  const result = commit(mode === 'move');
  lastFocus = topCard(to ?? flights.at(-1).dest);
  if (mode === 'move' && !result) focusCard(to);
  motion.playSolitaire(flights.map(({ from, dest, depth, under }) => ({
    from, to: hosts[dest].children[hosts[dest].childElementCount - depth], under,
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
  if (clock.paused) return false;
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
  const replay = deal(game.cards);
  const names = game.moves.slice(0, game.cursor).map(([from, to, count]) => {
    const name = replay.piles[from].slice(-count).map(id => card(id).label).join(' · ');
    move(replay, from, to, count);
    return name;
  });
  for (let offset = 0; offset < game.cursor; offset++) {
    const i = order.index(offset);
    const [from, to] = game.moves[i];
    const row = document.createElement('li');
    row.dataset.gcHistoryAnchor = i;
    if (i === game.cursor - 1) row.setAttribute('aria-current', 'step');
    row.textContent = (i + 1) + '. ' + names[i] +
      ' · ' + pileName(from) + (root.dir === 'rtl' ? ' ← ' : ' → ') + pileName(to);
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
  return text.rules + ' ' + text.dealHelp + ' ' + text.playHelp;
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
  byId('bouquet').setAttribute('aria-label', text.bouquet);
  byId('bases').setAttribute('aria-label', text.bases);
  toolbar.setAttribute('aria-label', text.title);
  for (const element of document.querySelectorAll('[data-copy]')) {
    const key = element.dataset.copy;
    const value = text[key];
    if (element.closest('#help-dialog')) renderHelpText(element, value);
    else element.textContent = value;
  }
  byId('fullscreen').setAttribute('aria-pressed', fullscreen);
  byId("fullscreen").setAttribute("aria-label", fullscreen ? text.exitFullscreen : text.fullscreen);
  byId("help").setAttribute("aria-label", text.help);
  byId('fullscreen').querySelector('[data-gc-toolbar-label]').textContent = fullscreen ? text.exitFullscreen : text.fullscreen;
  updateTheme(gallery.catalogue.name(preferences.theme, preferences.language), text.theme);
  byId('theme').querySelector('.gc-theme-swatch').dataset.gcPalette = preferences.theme;
  updateNewGame({ label: text.newGame, optionsLabel: GamesChestNewGameDialog.replayLabel(preferences.language), confirmStart: pending() });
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
    link.download = 'flower-garden.json';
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
recordResult(outcome(game));
save();
render();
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
