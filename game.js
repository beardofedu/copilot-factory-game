import {
  WIDTH,
  HEIGHT,
  SAVE_KEY,
  DIRECTIONS,
  DIRECTION_NAMES,
  BUILDINGS,
  BOT_TYPES,
  TECH,
  MILESTONES,
  at,
  blocked,
  botCapacity,
  duration,
  newGame,
  place,
  remove,
  upgrade,
  research,
  buildBot,
  deployBot,
  upgradeBot,
  recycleBot,
  manualFix,
  milestoneProgress,
  tick,
  serialize,
  deserialize,
} from './model.js';

const $ = (selector) => document.querySelector(selector);
const canvas = $('#factory');
const ctx = canvas.getContext('2d');
const wrap = $('#floor-wrap');
const dialog = $('#panel-dialog');
const atlas = new Image();
const TILE = 64;
const sprites = Object.entries(BUILDINGS);
const stageColors = { issue: '#6ed3ef', code: '#c4a4ff', reviewed: '#9ae7ba', tested: '#f3c878' };
const stageNames = {
  issue: 'Issue',
  code: 'Pull request',
  reviewed: 'Reviewed PR',
  tested: 'Tested build',
};
let state = newGame();
let tool = 'select';
let direction = 0;
let selected = null;
let hover = null;
let cursor = { x: 2, y: 8 };
let keyboardCursor = false;
let paused = false;
let speed = 1;
let camera = { x: (WIDTH * TILE) / 2, y: (HEIGHT * TILE) / 2, zoom: 1 };
let viewport = { width: 1, height: 1 };
let fitZoom = 1;
let pointer = null;
let lastPaint = '';
let lastTime = 0;
let accumulator = 0;
let lastUi = 0;
let lastSave = 0;
let panel = null;
let inspectorSignature = '';
let saveError = null;
let pendingLoadError = null;
let effects = [];
let toastTime = 0;
let artReady = false;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

let savedData = null;
try {
  savedData = localStorage.getItem(SAVE_KEY);
} catch (error) {
  saveError = `Local storage is unavailable: ${error.message}`;
}
if (savedData) {
  try {
    state = deserialize(savedData);
  } catch (error) {
    pendingLoadError = `Could not load your local save: ${error.message} The saved data has been left intact. Export it from Settings before starting over.`;
    saveError = pendingLoadError;
  }
}

function spriteStyle(index) {
  return `background-position:${((index % 4) / 3) * 100}% ${(Math.floor(index / 4) / 2) * 100}%`;
}
function spriteHtml(index, classes = '') {
  return `<span class="sprite ${classes}" style="${spriteStyle(index)}" aria-hidden="true"></span>`;
}
document.querySelectorAll('[data-sprite]').forEach((element) => {
  element.style.cssText = spriteStyle(Number(element.dataset.sprite));
});

function toast(message, error = false) {
  const node = document.createElement('div');
  node.className = `toast${error ? ' error' : ''}`;
  node.textContent = message;
  $('#toasts').append(node);
  while ($('#toasts').children.length > 3) $('#toasts').firstElementChild.remove();
  setTimeout(() => node.remove(), error ? 8000 : 5000);
}
function log(message) {
  $('#activity-log').textContent = `› ${message}`;
}
function report(result, success) {
  if (result.error) {
    toast(result.error, true);
    return false;
  }
  if (success) {
    toast(success);
    log(success);
  }
  updateUi(true);
  save();
  return true;
}
function save(force = false) {
  // An unreadable prior save must never be overwritten by the starter factory.
  if (pendingLoadError && !force) return;
  try {
    localStorage.setItem(SAVE_KEY, serialize(state));
    saveError = null;
    $('#save-status').textContent = 'SAVED LOCALLY';
    $('#save-status').classList.remove('error');
    $('#save-status').title = 'This browser only. Export a save to keep a backup.';
  } catch (error) {
    if (!saveError)
      toast(`Local saving failed: ${error.message} Export a backup from Settings.`, true);
    saveError = error.message;
    $('#save-status').textContent = 'SAVE FAILED';
    $('#save-status').classList.add('error');
    $('#save-status').title = saveError;
  }
}

function buildTools() {
  $('#build-tools').innerHTML = sprites
    .map(
      ([type, def], index) =>
        `<button class="build-tool" data-build="${type}" aria-label="Build ${def.name}, ${def.cost} credits" title="${def.detail} · ${def.cost} credits · Key ${index + 1}">${spriteHtml(def.sprite)}<span><span class="tool-name">${def.name}</span><span class="tool-detail">${def.detail}</span></span><span class="tool-cost">${def.cost}<small> ¢</small></span><span class="tool-key">${index + 1}</span></button>`,
    )
    .join('');
  $('#chain-list').innerHTML = ['miner', 'coder', 'review', 'ci', 'launcher']
    .map(
      (type, i) =>
        `<li><span class="step-dot" data-chain-dot="${type}">${String(i + 1).padStart(2, '0')}</span><span>${BUILDINGS[type].name}</span><span class="step-count" data-chain="${type}">01 online</span></li>`,
    )
    .join('');
  $('#build-tools').addEventListener('click', (event) => {
    const button = event.target.closest('[data-build]');
    if (button) setTool(button.dataset.build);
  });
}

function setTool(type) {
  tool = type;
  selected = null;
  inspectorSignature = '';
  $('#select-tool').classList.toggle('active', type === 'select');
  $('#erase-tool').classList.toggle('active', type === 'erase');
  document.querySelectorAll('[data-build]').forEach((node) => {
    node.classList.toggle('active', node.dataset.build === type);
    node.setAttribute('aria-pressed', String(node.dataset.build === type));
  });
  canvas.style.cursor = type === 'select' ? 'default' : 'crosshair';
  $('#tool-tip').textContent =
    type === 'select'
      ? 'Click a machine to inspect it'
      : type === 'erase'
        ? 'Remove empty machines · 75% credit refund'
        : `${BUILDINGS[type].name} · ${BUILDINGS[type].cost} ¢ · ${DIRECTION_NAMES[direction]} → · R to rotate`;
  updateInspector(true);
}

function rotate() {
  direction = (direction + 1) % 4;
  $('#direction-label').textContent = `Output facing ${DIRECTION_NAMES[direction]}`;
  if (Object.hasOwn(BUILDINGS, tool))
    $('#tool-tip').textContent =
      `${BUILDINGS[tool].name} · ${BUILDINGS[tool].cost} ¢ · facing ${DIRECTION_NAMES[direction]} · R to rotate`;
}

function act(x, y, quiet = false) {
  if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return;
  if (pendingLoadError) {
    if (!quiet)
      toast('Resolve the unreadable save in Settings before changing this factory.', true);
    return;
  }
  const entity = at(state, x, y);
  if (tool === 'select') {
    selected = entity?.id ?? null;
    updateInspector(true);
    if (entity && matchMedia('(max-width: 1050px)').matches) openPanel('inspect');
    else if (entity?.type === 'workshop') openPanel('workshop');
    return;
  }
  const result =
    tool === 'erase'
      ? entity
        ? remove(state, entity.id)
        : {}
      : place(state, tool, x, y, direction);
  if (result.error) {
    if (!quiet || (!entity && performance.now() - toastTime > 2000)) {
      toast(result.error, true);
      toastTime = performance.now();
    }
    return;
  }
  if (result.entity) {
    effects.push({ x, y, age: 0, type: 'build' });
    log(
      `${BUILDINGS[tool].name} installed. ${tool === 'belt' ? 'One less reason for a status meeting.' : 'Infrastructure as slightly expensive code.'}`,
    );
  } else if (result.refund)
    log(`Machine removed. ${result.refund} credits recovered from the cloud.`);
  updateUi(true);
  save();
}

function milestoneView() {
  const next = MILESTONES.find((m) => !state.milestones.includes(m.id));
  if (!next)
    return {
      title: 'Ship happens. You did it.',
      description:
        '30 releases. An automated team. A very happy backlog. Keep building: your factory has no upper release limit.',
      progress: 100,
      count: `${state.releases} releases and counting`,
      reward: 'SANDBOX UNLOCKED',
    };
  const [value, max, label] = milestoneProgress(state, next.id);
  return {
    title: next.name,
    description: next.description,
    progress: (value / max) * 100,
    count: max <= 1 ? `${value} / ${max} ${label}` : label,
    reward: `+${next.reward} credits`,
  };
}

function entityStatus(entity) {
  if (entity.type === 'workshop')
    return `${entity.level + 1 + (state.tech.includes('capacity') ? 2 : 0)} bot bays · ${state.bots.filter((b) => b.home === entity.id).length} bots built here`;
  if (entity.item?.bug && entity.type !== 'belt') return 'Bug detected · production blocked';
  if (entity.item?.conflict && entity.type !== 'belt') return 'Merge conflict · production blocked';
  if (entity.ready)
    return entity.wait > 2 ? 'Output waiting · check the next tile' : 'Sending work downstream';
  if (entity.item) return `Processing ${stageNames[entity.item.stage].toLowerCase()}`;
  return entity.type === 'miner'
    ? 'Mining the infinite backlog'
    : `Waiting for ${entity.type === 'belt' ? 'work' : stageNames[BUILDINGS[entity.type].input].toLowerCase()}`;
}

function inspectorMarkup(entity) {
  const def = BUILDINGS[entity.type];
  const upgradeCost = Math.floor(def.cost * 0.7 * entity.level);
  return `<div class="inspector-heading">${spriteHtml(def.sprite)}<div><h3>${def.name}</h3><small>LEVEL ${entity.level} · TILE ${entity.x}, ${entity.y}</small></div></div><p data-inspector-status></p><div class="progress-track"><div data-inspector-progress></div></div><div class="inspector-stats"><span>OUTPUT <b data-inspector-dir>${DIRECTION_NAMES[entity.dir].toUpperCase()}</b></span><span>${entity.type === 'workshop' ? 'OCTOWORKS' : `${duration(state, entity).toFixed(1)}s / cycle`}</span></div><button data-action="fix" class="primary-button" ${blocked(entity) ? '' : 'hidden'}>Apply a highly scientific fix · free</button>${entity.type === 'workshop' ? '<button data-action="open-workshop" class="primary-button">Open OctoWorks workshop ↗</button>' : '<button data-action="rotate-selected">Rotate output clockwise ↻</button>'}<button data-action="upgrade-machine" ${entity.level >= 3 || state.credits < upgradeCost ? 'disabled' : ''}>${entity.level >= 3 ? 'Maximum level reached' : `Upgrade to level ${entity.level + 1} · ${upgradeCost} ¢`}</button><p>${entity.type === 'workshop' ? 'Each level adds a bot bay. Bots share one factory-wide capacity pool.' : 'Each upgrade adds 30% base speed. Outputs connect to the neighboring tile in the arrow direction.'}</p>`;
}

function updateInspector(force = false) {
  const entity = state.entities.find((e) => e.id === selected);
  const signature = entity
    ? `${entity.id}/${entity.level}/${blocked(entity)}/${state.credits >= Math.floor(BUILDINGS[entity.type].cost * 0.7 * entity.level)}/${state.tech.join()}`
    : 'none';
  if (force || signature !== inspectorSignature) {
    $('#inspector').innerHTML = entity
      ? inspectorMarkup(entity)
      : '<div class="inspector-empty"><span>⌖</span><strong>A well-oiled-ish machine.</strong><p>Select something on the floor<br>to see what it’s up to.</p></div>';
    if (panel === 'inspect' && dialog.open)
      $('#dialog-content').innerHTML = entity
        ? `<div class="inspector">${inspectorMarkup(entity)}</div>`
        : '<p class="muted">That machine has been removed.</p>';
    inspectorSignature = signature;
  }
  if (entity) {
    document.querySelectorAll('[data-inspector-status]').forEach((node) => {
      node.textContent = entityStatus(entity);
      node.classList.toggle('warning', blocked(entity));
    });
    document.querySelectorAll('[data-inspector-progress]').forEach((node) => {
      node.style.width = `${entity.ready ? 100 : Math.min(100, (entity.progress / duration(state, entity)) * 100) || 0}%`;
    });
    document.querySelectorAll('[data-inspector-dir]').forEach((node) => {
      node.textContent = DIRECTION_NAMES[entity.dir].toUpperCase();
    });
  }
}

function botStatus(bot) {
  if (!bot.deployed) return 'Docked · ready to deploy';
  if (bot.payload && !bot.task) return 'Holding work · waiting for a free station';
  if (!bot.task)
    return bot.type === 'carrier'
      ? 'On standby · watching for stalled work'
      : 'On standby · suspiciously peaceful';
  return {
    pickup: 'Collecting stalled work',
    deliver: 'Delivering to the next station',
    fix: 'Tracking down a bug',
    merge: 'Negotiating with a merge conflict',
    review: 'Reviewing with excellent optics',
  }[bot.task.kind];
}

function updateUi(force = false) {
  $('#credits').textContent = Math.floor(state.credits).toLocaleString();
  $('#research').textContent = state.research.toLocaleString();
  $('#releases').innerHTML = `${state.releases.toLocaleString()} <em>/ 30</em>`;
  $('#bot-count').textContent =
    `${state.bots.filter((b) => b.deployed).length} / ${botCapacity(state)}`;
  $('#factory-level').textContent = 1 + state.milestones.length;
  $('#milestones-count').textContent = `${state.milestones.length} / 4`;
  const affordableTech = Object.entries(TECH).filter(
    ([id, t]) =>
      !state.tech.includes(id) &&
      state.research >= t.cost &&
      state.releases >= t.releases &&
      (!t.requires || state.tech.includes(t.requires)),
  );
  $('#research-available').textContent = affordableTech.length
    ? `${affordableTech.length} AVAILABLE`
    : `${state.tech.length} / 6`;
  $('#throughput').textContent = state.history.length;
  const goal = milestoneView();
  $('#goal-title').textContent = goal.title;
  $('#goal-description').textContent = goal.description;
  $('#goal-progress').style.width = `${goal.progress}%`;
  $('#goal-count').textContent = goal.count;
  $('#goal-reward').textContent = goal.reward;
  const blockedCount = state.entities.filter(blocked).length;
  $('#floor-status').textContent = blockedCount
    ? `${blockedCount} machine${blockedCount > 1 ? 's' : ''} need${blockedCount === 1 ? 's' : ''} a little human (or robot) help.`
    : state.releases
      ? 'Everything is fine. Probably.'
      : 'Awaiting our first “small” release.';
  for (const type of ['miner', 'coder', 'review', 'ci', 'launcher']) {
    const machines = state.entities.filter((e) => e.type === type);
    $(`[data-chain="${type}"]`).textContent = `${String(machines.length).padStart(2, '0')} online`;
    $(`[data-chain-dot="${type}"]`).classList.toggle(
      'working',
      machines.some((e) => e.item && !blocked(e)),
    );
  }
  updateInspector(force);
  if (dialog.open) {
    document.querySelectorAll('[data-bot-status]').forEach((node) => {
      const bot = state.bots.find((b) => b.id === Number(node.dataset.botStatus));
      if (bot) node.textContent = botStatus(bot);
    });
    // Keep availability fresh without replacing focused controls during simulation.
    document.querySelectorAll('[data-build-bot]').forEach((node) => {
      const spec = BOT_TYPES[node.dataset.buildBot];
      node.disabled =
        !state.entities.some((e) => e.type === 'workshop') ||
        state.credits < spec.cost ||
        state.bots.length >= Math.min(botCapacity(state), 64) ||
        !!(spec.tech && !state.tech.includes(spec.tech));
    });
    document.querySelectorAll('[data-research]').forEach((node) => {
      const t = TECH[node.dataset.research];
      node.disabled =
        state.tech.includes(node.dataset.research) ||
        state.research < t.cost ||
        state.releases < t.releases ||
        !!(t.requires && !state.tech.includes(t.requires));
    });
    if (panel === 'goals' && force) renderPanel();
  }
}

function openPanel(type) {
  panel = type;
  renderPanel();
  if (!dialog.open) dialog.showModal();
}

function renderPanel() {
  const content = $('#dialog-content');
  const headers = {
    workshop: ['OCTOWORKS / ROBOTICS DIVISION', 'Your very small dream team.'],
    research: ['SHARED FACTORY TECH TREE', 'Invest in a lazier tomorrow.'],
    goals: ['FROM BACKLOG TO LIFTOFF', 'A roadmap with an actual end.'],
    help: ['MERGE FACTORY / FIELD GUIDE', 'Welcome to the shipyard.'],
    settings: ['YOUR FACTORY, YOUR BROWSER', 'Save & settings.'],
    inspect: ['FACTORY FLOOR / INSPECTOR', 'Under the hood.'],
  };
  $('#dialog-eyebrow').textContent = headers[panel][0];
  $('#dialog-title').textContent = headers[panel][1];
  if (panel === 'workshop') {
    content.innerHTML = `<div class="workshop-overview">${spriteHtml(6)}<div><h3>Built with a little Copilot energy.</h3><p>Build a bot, deploy it, let it do the busywork.<br><strong>${state.bots.length} / ${botCapacity(state)} bot bays occupied</strong> · ${state.entities.filter((e) => e.type === 'workshop').length} workshop(s) online</p></div></div><div class="bot-cards">${Object.entries(
      BOT_TYPES,
    )
      .map(([type, b]) => {
        const locked = b.tech && !state.tech.includes(b.tech);
        return `<article class="bot-card ${locked ? 'locked' : ''}">${spriteHtml(b.sprite)}<small>${b.title}</small><h3>${b.name}</h3><p>${b.description}</p><button data-build-bot="${type}" ${locked ? 'disabled' : ''}>${locked ? `Research ${TECH[b.tech].name}` : `Build bot · ${b.cost} ¢`}</button></article>`;
      })
      .join(
        '',
      )}</div><h3 class="subheading">YOUR TEAM · ${state.bots.filter((b) => b.deployed).length} DEPLOYED</h3><div class="bot-roster">${state.bots.length ? state.bots.map((b) => `<div class="roster-row">${spriteHtml(BOT_TYPES[b.type].sprite)}<div class="roster-info"><strong>${BOT_TYPES[b.type].name} #${b.id} <span class="muted">· Lv.${b.level}</span></strong><small data-bot-status="${b.id}">${botStatus(b)}</small></div><button data-upgrade-bot="${b.id}" title="${b.deployed ? 'Recall to upgrade in the workshop' : `Upgrade: ${45 * b.level} credits and ${2 * b.level} research`}" ${b.deployed || b.level >= 3 ? 'disabled' : ''}>${b.level >= 3 ? 'Max level' : `Upgrade · ${45 * b.level} ¢ + ${2 * b.level} ⌬`}</button><button data-recycle-bot="${b.id}" ${b.deployed ? 'disabled' : ''} title="Recycle a docked bot to free its bay">Recycle +${Math.floor(BOT_TYPES[b.type].cost * 0.75)} ¢</button><button class="${b.deployed ? '' : 'primary-button'}" data-deploy-bot="${b.id}">${b.deployed ? 'Recall' : 'Deploy ↗'}</button></div>`).join('') : '<p class="muted">No tiny coworkers yet. Build your first Courier above. Bots are built docked; deploy them to start working.</p>'}</div><p class="muted">Courier bots bridge gaps when output has stalled for a second. Hotfix and Peacemaker bots prevent random production blockers after release 3 and release 8. Recall a bot to upgrade its speed and specialist efficiency, or recycle it for a 75% refund. Upgrade a workshop on the floor to add bays, or unlock capacity research.</p><button class="primary-button" data-action="open-research" style="padding:10px 14px">Explore the shared tech tree ↗</button>`;
  } else if (panel === 'research') {
    content.innerHTML = `<p class="dialog-intro">Machines and bots grow together. Every release earns <strong>2 research points</strong>. You have <strong>${state.research} ⌬</strong> to spend. No separate workshop currency. No separate grind.</p><div class="tech-grid">${Object.entries(
      TECH,
    )
      .map(([id, t]) => {
        const done = state.tech.includes(id);
        return `<article class="tech-card ${done ? 'unlocked' : ''}"><span class="tech-tier">${t.tier}</span><h3>${t.name}</h3><p>${t.description}</p><span class="tech-requirement">${t.releases} releases${t.requires ? ` · needs ${TECH[t.requires].name}` : ' · no prerequisite'}</span><button data-research="${id}" class="${done ? '' : 'primary-button'}" ${done ? 'disabled' : ''}>${done ? '✓ Researched' : `Research · ${t.cost} ⌬`}</button></article>`;
      })
      .join('')}</div>`;
  } else if (panel === 'goals') {
    content.innerHTML =
      '<p class="dialog-intro">Your mission: ship 30 releases with three bot specializations deployed. After that? Keep automating. The backlog is, regrettably, infinite.</p>' +
      MILESTONES.map(
        (m, i) =>
          `<div class="milestone-row ${state.milestones.includes(m.id) ? 'complete' : ''}"><span class="milestone-index">${state.milestones.includes(m.id) ? '✓' : `0${i + 1}`}</span><div><h3>${m.name}</h3><p>${m.description}</p><small>${state.milestones.includes(m.id) ? 'COMPLETED · ' : ''}+${m.reward} credits${m.research ? ` · +${m.research} research` : ''}</small></div></div>`,
      ).join('');
  } else if (panel === 'help') {
    content.innerHTML = `<p class="dialog-intro">You inherited a factory that turns GitHub issues into releases. Somehow the backlog also owns a robot workshop. The starter line is already running. Your first release arrives in about 30 seconds; use the time to meet your new coworkers.</p><div class="guide-grid"><div><h3>01 / Keep the work moving</h3><ol><li>Issue miners create backlog. Connect them to coding stations.</li><li>Route code through review gates, then CI runners.</li><li>Send tested builds into release launchers. Earn 45 credits + 2 research per release.</li><li>Output arrows point at the neighboring tile. Machines accept the correct input from any side.</li></ol></div><div><h3>02 / Build something unreasonable</h3><p>Choose a machine on the left, then click an empty tile. Drag to lay belts. Press <kbd>R</kbd> to rotate the output before placing. Belt turns use their output direction. Select an existing machine to rotate or upgrade it. Removal returns 75% of the original cost, but only empty machines can be removed.</p></div><div><h3>03 / Automate your coworkers</h3><p>Open <strong>OctoWorks</strong>. Build a Courier and hit <strong>Deploy</strong>. Research specialist bots as you ship releases. Courier bots carry stalled output directly to an appropriate next-stage machine, even across a gap in your belts. Hotfix fixes bugs, Peacemaker resolves conflicts, and LooksGood accelerates review. Recall bots before upgrading them.</p></div><div><h3>04 / The inevitable red build</h3><p>After release 3, some code has bugs. After release 8, conflicts join the party. Amber machines need attention: inspect one and apply a <strong>free manual fix</strong>, or let a specialist handle it. Work piling up without amber? Check output direction, input type, and space downstream.</p></div><div><h3>Keyboard & camera</h3><p><kbd>1</kbd>–<kbd>7</kbd> build tools · <kbd>R</kbd> rotate · <kbd>X</kbd> remove · <kbd>Esc</kbd> inspect / close panel · <kbd>Space</kbd> pause · Arrow keys move the floor cursor · <kbd>Enter</kbd> place / inspect. Scroll to zoom, right-drag to pan, <strong>⌖</strong> to fit. On touch, drag with Inspect selected to pan.</p></div><div><h3>A factory that stays yours</h3><p>One browser-local save holds your whole factory, tech tree and team. Autosaves every five seconds. Export a backup from Settings to move browsers. The factory rests when you close the tab; no offline penalties. All machine and robot artwork was made with image generation.</p></div></div><div class="settings-actions"><button class="primary-button" data-action="start-playing">Clock in. Let’s ship something. ↗</button><button data-action="open-workshop">Meet the bots</button></div>`;
  } else if (panel === 'inspect') {
    const entity = state.entities.find((e) => e.id === selected);
    content.innerHTML = entity
      ? `<div class="inspector">${inspectorMarkup(entity)}</div>`
      : '<p class="muted">Select a machine on the factory floor.</p>';
    updateInspector();
  } else if (panel === 'settings') {
    content.innerHTML = `<p class="dialog-intro">One game. One browser-local save. Your factory, research and bots are saved together every five seconds and whenever you build. Closing this tab stops the simulation; no work happens offline.</p><p id="settings-save-state" class="muted"></p><div class="settings-actions"><button data-action="save-now" class="primary-button">Save now</button><button data-action="export-save">Export save ↓</button><label class="file-label" tabindex="0" role="button">Import save ↑<input type="file" id="import-save" accept=".json,application/json"></label></div><p class="muted">Importing replaces the current factory after validation. Export a backup first. Save files stay on your device. There are no accounts, trackers, game servers, or external fonts.</p><div class="danger-zone"><p class="muted">Need a clean branch? Starting over replaces the entire combined factory and workshop save.</p><button data-action="confirm-reset">Start a new factory</button></div>`;
    $('#settings-save-state').textContent = saveError
      ? `Saving needs attention: ${saveError}`
      : `Local save active · ${state.releases} releases · ${state.bots.length} bots · ${(state.elapsed / 60).toFixed(1)} minutes played`;
    $('#import-save').addEventListener('change', importSave);
    $('.file-label').addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        $('#import-save').click();
      }
    });
  }
  updateUi();
}

function closePanel() {
  if (panel === 'help') {
    state.welcomeSeen = true;
    save();
  }
  dialog.close();
  panel = null;
  canvas.focus({ preventScroll: true });
}

async function importSave(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 2_000_000) throw new Error('Save files must be smaller than 2 MB.');
    const imported = deserialize(await file.text());
    state = imported;
    pendingLoadError = null;
    selected = null;
    effects = [];
    save(true);
    renderPanel();
    updateUi(true);
    toast('Factory and workshop imported. Welcome back, shift lead.');
  } catch (error) {
    toast(`Import failed: ${error.message}`, true);
  }
  event.target.value = '';
}

function runAction(action, button) {
  if (
    pendingLoadError &&
    ![
      'export-save',
      'confirm-reset',
      'reset',
      'open-workshop',
      'open-research',
      'start-playing',
    ].includes(action)
  ) {
    toast('Export or replace the unreadable save in Settings first.', true);
    return;
  }
  if (action === 'open-workshop') openPanel('workshop');
  if (action === 'open-research') openPanel('research');
  if (action === 'start-playing') {
    state.welcomeSeen = true;
    save();
    closePanel();
  }
  if (action === 'rotate-selected') {
    const entity = state.entities.find((e) => e.id === selected);
    if (entity) {
      entity.dir = (entity.dir + 1) % 4;
      updateInspector(true);
      save();
    }
  }
  if (action === 'upgrade-machine') {
    if (
      report(
        upgrade(state, selected),
        'Machine upgraded. The roadmap just got a little less theoretical.',
      )
    ) {
      if (panel === 'inspect') renderPanel();
    }
  }
  if (action === 'fix')
    report(manualFix(state, selected), 'Fixed. We will call that “planned maintenance.”');
  if (action === 'save-now') {
    save();
    renderPanel();
    if (!saveError) toast('Factory and workshop saved to this browser.');
  }
  if (action === 'export-save') {
    try {
      const data = pendingLoadError ? localStorage.getItem(SAVE_KEY) : serialize(state);
      if (!data) throw new Error('No saved data is available to export.');
      const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `merge-factory${pendingLoadError ? '-recovery' : ''}-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      toast(`Export failed: ${error.message}`, true);
    }
  }
  if (action === 'confirm-reset') {
    $('#dialog-content').innerHTML =
      '<p class="dialog-intro">Start over? This replaces your entire factory, bots and research. Export your current save first if you want to keep it.</p><div class="settings-actions"><button data-action="reset" class="primary-button">Yes, start a new factory</button><button data-action="cancel-reset">Keep my factory</button></div>';
  }
  if (action === 'cancel-reset') renderPanel();
  if (action === 'reset') {
    state = newGame();
    state.welcomeSeen = true;
    pendingLoadError = null;
    selected = null;
    effects = [];
    accumulator = 0;
    paused = false;
    updatePause();
    setTool('select');
    fitCamera();
    save(true);
    closePanel();
    updateUi(true);
    toast('Fresh factory. Same infinite backlog.');
  }
  if (button?.dataset.buildBot) {
    if (pendingLoadError) {
      toast('Resolve the unreadable save in Settings first.', true);
      return;
    }
    const result = buildBot(state, button.dataset.buildBot);
    if (
      report(
        result,
        result.error
          ? null
          : `${BOT_TYPES[button.dataset.buildBot].name} built. Hit Deploy to put it to work.`,
      )
    )
      renderPanel();
  }
  if (button?.dataset.deployBot) {
    const result = deployBot(state, Number(button.dataset.deployBot));
    if (
      report(
        result,
        result.error
          ? null
          : result.bot.deployed
            ? 'Bot deployed. Your new coworker is on the floor.'
            : 'Bot recalled to the workshop.',
      )
    )
      renderPanel();
  }
  if (button?.dataset.upgradeBot) {
    if (
      report(
        upgradeBot(state, Number(button.dataset.upgradeBot)),
        'Bot upgraded. Small robot. Bigger ambitions.',
      )
    )
      renderPanel();
  }
  if (button?.dataset.recycleBot) {
    if (
      report(
        recycleBot(state, Number(button.dataset.recycleBot)),
        'Bot recycled. A free bay for a new specialization.',
      )
    )
      renderPanel();
  }
  if (button?.dataset.research) {
    const id = button.dataset.research;
    if (report(research(state, id), `Researched: ${TECH[id].name}`)) renderPanel();
  }
}

document.addEventListener('click', (event) => {
  const button = event.target.closest(
    '[data-action], [data-build-bot], [data-deploy-bot], [data-upgrade-bot], [data-recycle-bot], [data-research]',
  );
  if (button && !button.disabled) runAction(button.dataset.action, button);
});
$('#select-tool').onclick = () => setTool('select');
$('#erase-tool').onclick = () => setTool('erase');
$('#workshop-button').onclick = $('#workshop-promo').onclick = () => openPanel('workshop');
$('#research-button').onclick = () => openPanel('research');
$('#goals-button').onclick = () => openPanel('goals');
$('#help-button').onclick = () => openPanel('help');
$('#settings-button').onclick = () => openPanel('settings');
$('#dialog-close').onclick = closePanel;
dialog.addEventListener('close', () => {
  panel = null;
});
dialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  closePanel();
});
dialog.addEventListener('click', (event) => {
  const rect = dialog.getBoundingClientRect();
  if (
    event.target === dialog &&
    (event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom)
  )
    closePanel();
});

function updatePause() {
  $('#pause-button').textContent = paused ? '▶' : 'Ⅱ';
  $('#pause-button').setAttribute('aria-label', paused ? 'Resume simulation' : 'Pause simulation');
  $('#paused-overlay').hidden = !paused;
}
$('#pause-button').onclick = () => {
  paused = !paused;
  accumulator = 0;
  updatePause();
};
$('#speed-button').onclick = () => {
  speed = speed === 1 ? 2 : speed === 2 ? 3 : 1;
  $('#speed-button').textContent = `${speed}×`;
};

function fitCamera() {
  camera.x = 10.5 * TILE;
  camera.y = 7.5 * TILE;
  fitZoom = Math.min(
    viewport.width / ((WIDTH + 1.2) * TILE),
    viewport.height / ((HEIGHT + 1.2) * TILE),
  );
  // Touch starts close enough for a tile to be a useful tap target; Inspect pans the floor.
  camera.zoom =
    viewport.width < 600
      ? 0.6
      : Math.max(
          0.18,
          Math.min(1.2, viewport.width / (21.5 * TILE), viewport.height / (13 * TILE)),
        );
  if (viewport.width < 600) camera.x = 6.7 * TILE;
  updateZoom();
}
function updateZoom() {
  $('#zoom-label').textContent = `${Math.round((camera.zoom / fitZoom) * 100)}%`;
}
function screenToWorld(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (clientX - rect.left - viewport.width / 2) / camera.zoom + camera.x,
    y: (clientY - rect.top - viewport.height / 2) / camera.zoom + camera.y,
  };
}
function changeZoom(factor, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const x = clientX ?? rect.left + viewport.width / 2;
  const y = clientY ?? rect.top + viewport.height / 2;
  const before = screenToWorld(x, y);
  camera.zoom = Math.max(0.18, Math.min(1.8, camera.zoom * factor));
  const after = screenToWorld(x, y);
  camera.x += before.x - after.x;
  camera.y += before.y - after.y;
  clampCamera();
  updateZoom();
}
function clampCamera() {
  camera.x = Math.max(0, Math.min(WIDTH * TILE, camera.x));
  camera.y = Math.max(0, Math.min(HEIGHT * TILE, camera.y));
}
$('#zoom-in').onclick = () => changeZoom(1.25);
$('#zoom-out').onclick = () => changeZoom(0.8);
$('#fit-button').onclick = fitCamera;
new ResizeObserver((entries) => {
  const rect = entries[0].contentRect;
  viewport = { width: rect.width, height: rect.height };
  const ratio = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * ratio);
  canvas.height = Math.round(rect.height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  fitCamera();
}).observe(wrap);

canvas.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    changeZoom(event.deltaY < 0 ? 1.1 : 1 / 1.1, event.clientX, event.clientY);
  },
  { passive: false },
);
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
canvas.addEventListener('pointerdown', (event) => {
  if (pointer) return;
  canvas.focus({ preventScroll: true });
  keyboardCursor = false;
  pointer = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    lastX: event.clientX,
    lastY: event.clientY,
    pan: event.button === 2 || event.button === 1 || tool === 'select',
    moved: false,
  };
  canvas.setPointerCapture(event.pointerId);
  if (!pointer.pan) {
    const world = screenToWorld(event.clientX, event.clientY);
    const x = Math.floor(world.x / TILE),
      y = Math.floor(world.y / TILE);
    lastPaint = `${x},${y}`;
    act(x, y);
  }
});
canvas.addEventListener('pointermove', (event) => {
  keyboardCursor = false;
  const world = screenToWorld(event.clientX, event.clientY);
  hover = { x: Math.floor(world.x / TILE), y: Math.floor(world.y / TILE) };
  if (hover.x >= 0 && hover.y >= 0 && hover.x < WIDTH && hover.y < HEIGHT)
    $('#coordinate').textContent =
      `SECTOR 01 · TILE ${String(hover.x).padStart(2, '0')}, ${String(hover.y).padStart(2, '0')}`;
  if (!pointer || pointer.id !== event.pointerId) return;
  if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 5) pointer.moved = true;
  if (pointer.pan && pointer.moved) {
    camera.x -= (event.clientX - pointer.lastX) / camera.zoom;
    camera.y -= (event.clientY - pointer.lastY) / camera.zoom;
    clampCamera();
  } else if (!pointer.pan && (tool === 'belt' || tool === 'erase')) {
    const key = `${hover.x},${hover.y}`;
    if (key !== lastPaint) {
      const [oldX, oldY] = lastPaint.split(',').map(Number);
      // Fill skipped cells when a quick drag crosses multiple tiles.
      let x = oldX,
        y = oldY;
      while (x !== hover.x || y !== hover.y) {
        if (x !== hover.x) x += Math.sign(hover.x - x);
        else y += Math.sign(hover.y - y);
        act(x, y, true);
      }
      lastPaint = key;
    }
  }
  pointer.lastX = event.clientX;
  pointer.lastY = event.clientY;
});
canvas.addEventListener('pointerup', (event) => {
  if (!pointer || pointer.id !== event.pointerId) return;
  if (pointer.pan && !pointer.moved && event.button === 0 && tool === 'select') {
    const point = screenToWorld(event.clientX, event.clientY);
    act(Math.floor(point.x / TILE), Math.floor(point.y / TILE));
  }
  pointer = null;
});
canvas.addEventListener('pointercancel', () => {
  pointer = null;
});
canvas.addEventListener('pointerleave', () => {
  if (!pointer) hover = null;
});
document.addEventListener('keydown', (event) => {
  if (
    dialog.open ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)
  )
    return;
  const key = event.key.toLowerCase();
  if (key >= '1' && key <= '7') {
    event.preventDefault();
    setTool(sprites[Number(key) - 1][0]);
  }
  if (key === 'r') rotate();
  if (key === 'x') setTool('erase');
  if (key === 'escape') setTool('select');
  if (key === ' ' && event.target.tagName !== 'BUTTON') {
    event.preventDefault();
    $('#pause-button').click();
  }
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
    event.preventDefault();
    keyboardCursor = true;
    hover = null;
    cursor.x = Math.max(
      0,
      Math.min(WIDTH - 1, cursor.x + (key === 'arrowright' ? 1 : key === 'arrowleft' ? -1 : 0)),
    );
    cursor.y = Math.max(
      0,
      Math.min(HEIGHT - 1, cursor.y + (key === 'arrowdown' ? 1 : key === 'arrowup' ? -1 : 0)),
    );
    canvas.focus({ preventScroll: true });
  }
  if (key === 'enter' && event.target === canvas) {
    event.preventDefault();
    act(cursor.x, cursor.y);
  }
});

function drawSprite(index, x, y, size, alpha = 1, rotation = 0) {
  if (!artReady) return;
  const sw = atlas.naturalWidth / 4,
    sh = atlas.naturalHeight / 3;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.globalAlpha = alpha;
  ctx.drawImage(
    atlas,
    (index % 4) * sw,
    Math.floor(index / 4) * sh,
    sw,
    sh,
    -size / 2,
    -size / 2,
    size,
    size,
  );
  ctx.restore();
}

function roundedRect(x, y, width, height, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

function drawArrow(x, y, dir, color, size = 5) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((dir * Math.PI) / 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-size, -size);
  ctx.lineTo(size * 0.3, 0);
  ctx.lineTo(-size, size);
  ctx.stroke();
  ctx.restore();
}

function render(time, dt) {
  const ratio = Math.min(devicePixelRatio || 1, 2);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, viewport.width, viewport.height);
  ctx.save();
  ctx.translate(viewport.width / 2, viewport.height / 2);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);
  // The grid is a placement guide, not illustration; all rendered entities use generated sprites.
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#1b2c3542' : '#20333b42';
      ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
      ctx.strokeStyle = '#52717b16';
      ctx.lineWidth = 1;
      ctx.strokeRect(x * TILE + 0.5, y * TILE + 0.5, TILE - 1, TILE - 1);
      if (x % 4 === 0 && y % 4 === 0) {
        ctx.fillStyle = '#69828b30';
        ctx.fillRect(x * TILE - 2, y * TILE - 0.5, 5, 1);
        ctx.fillRect(x * TILE - 0.5, y * TILE - 2, 1, 5);
      }
    }
  }
  ctx.strokeStyle = '#56768070';
  ctx.lineWidth = 2;
  roundedRect(0, 0, WIDTH * TILE, HEIGHT * TILE, 10);
  ctx.stroke();
  ctx.setLineDash([6, 8]);
  ctx.strokeStyle = '#7b9b8b2a';
  roundedRect(1.25 * TILE, 6.7 * TILE, 18.5 * TILE, 3 * TILE, 10);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = '10px ui-monospace, monospace';
  ctx.letterSpacing = '1px';
  ctx.fillStyle = '#7997958a';
  ctx.fillText('THE RELEASE PIPELINE / 01', 1.6 * TILE, 6.5 * TILE);
  ctx.font = '8px ui-monospace, monospace';
  ctx.fillStyle = '#55768480';
  ctx.fillText('IDEAS IN → THINGS THAT (USUALLY) WORK OUT', 1.6 * TILE, 10.1 * TILE);
  ctx.fillText('ROOM FOR AN UNREASONABLE AMOUNT OF EXPANSION', 7.3 * TILE, 13.5 * TILE);
  ctx.letterSpacing = '0px';

  const ordered = [...state.entities].sort(
    (a, b) => (a.type === 'belt' ? -1 : 1) - (b.type === 'belt' ? -1 : 1) || a.y - b.y,
  );
  for (const entity of ordered) {
    const x = (entity.x + 0.5) * TILE,
      y = (entity.y + 0.5) * TILE;
    if (entity.type === 'belt') {
      drawSprite(5, x, y, TILE * 1.14, 1, (entity.dir * Math.PI) / 2);
      if (!paused && !reducedMotion) {
        const [dx, dy] = DIRECTIONS[entity.dir];
        const travel = ((time * 0.025) % TILE) - TILE / 2;
        drawArrow(x + dx * travel, y + dy * travel, entity.dir, '#94decd66', 4);
      }
    } else {
      ctx.fillStyle = entity.type === 'workshop' ? '#28555d40' : '#0b171d80';
      roundedRect(entity.x * TILE + 1, entity.y * TILE + 3, TILE - 2, TILE - 4, 8);
      ctx.fill();
      ctx.strokeStyle = entity.type === 'workshop' ? '#60a5a850' : '#54746d50';
      ctx.lineWidth = 1;
      ctx.stroke();
      drawSprite(BUILDINGS[entity.type].sprite, x, y - 10, TILE * 1.42);
      if (entity.type === 'workshop') {
        ctx.fillStyle = '#85b3b0';
        ctx.font = '8px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('OCTOWORKS', x, y + 51);
        ctx.textAlign = 'left';
      } else {
        const [dx, dy] = DIRECTIONS[entity.dir];
        drawArrow(x + dx * 36, y + dy * 36, entity.dir, '#a7d7bb', 5);
        ctx.fillStyle = '#a4b7bd';
        ctx.font = '8px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(
          {
            miner: 'ISSUES',
            coder: 'CODE',
            review: 'REVIEW',
            ci: 'CI / TEST',
            launcher: 'RELEASE',
          }[entity.type],
          x,
          y + 49,
        );
        ctx.textAlign = 'left';
      }
      if (entity.level > 1) {
        ctx.fillStyle = '#b7dec4';
        ctx.font = 'bold 9px ui-monospace, monospace';
        ctx.fillText(`L${entity.level}`, x + 23, y - 35);
      }
      if (entity.type !== 'workshop') {
        ctx.fillStyle = '#0a171e';
        roundedRect(x - 20, y + 26, 40, 4, 2);
        ctx.fill();
        ctx.fillStyle = blocked(entity) ? '#e6ae66' : '#83d7ab';
        const progress = entity.ready ? 1 : entity.progress / duration(state, entity);
        roundedRect(x - 20, y + 26, 40 * Math.min(progress, 1), 4, 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x - 27, y + 28, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = blocked(entity)
          ? '#f2b768'
          : entity.item || entity.type === 'miner'
            ? '#9aebbd'
            : '#607984';
        ctx.fill();
      }
    }
    if (blocked(entity)) {
      const pulse = reducedMotion ? 1 : 0.65 + Math.sin(time / 300) * 0.2;
      ctx.strokeStyle = `rgba(242,183,104,${pulse})`;
      ctx.lineWidth = 2;
      roundedRect(entity.x * TILE - 5, entity.y * TILE - 12, TILE + 10, TILE + 16, 10);
      ctx.stroke();
      ctx.fillStyle = '#e8b16b';
      ctx.beginPath();
      ctx.arc(x + 33, y - 43, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#392d21';
      ctx.textAlign = 'center';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('!', x + 33, y - 39);
      ctx.textAlign = 'left';
    }
    if (entity.item && entity.type === 'belt') {
      const fraction = Math.min(entity.progress / duration(state, entity), 1);
      const [dx, dy] = DIRECTIONS[entity.dir];
      const ox = dx * (fraction - 0.5) * TILE * 0.6,
        oy = dy * (fraction - 0.5) * TILE * 0.6;
      drawSprite(7, x + ox, y + oy - 5, 40);
      ctx.fillStyle = stageColors[entity.item.stage];
      ctx.beginPath();
      ctx.arc(x + ox, y + oy + 9, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (entity.id === selected) {
      ctx.strokeStyle = '#b2f3ce';
      ctx.lineWidth = 2;
      roundedRect(entity.x * TILE - 7, entity.y * TILE - 14, TILE + 14, TILE + 20, 10);
      ctx.stroke();
    }
  }
  for (const bot of [...state.bots].filter((b) => b.deployed).sort((a, b) => a.y - b.y)) {
    const x = (bot.x + 0.5) * TILE,
      y = (bot.y + 0.5) * TILE;
    if (bot.task) {
      const target = state.entities.find(
        (e) => e.id === (bot.task.kind === 'pickup' ? bot.task.source : bot.task.destination),
      );
      if (target) {
        ctx.strokeStyle =
          bot.type === 'carrier' ? '#78ced738' : bot.type === 'merger' ? '#b798e438' : '#8cdbb038';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo((target.x + 0.5) * TILE, (target.y + 0.5) * TILE);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    const bob = reducedMotion || paused ? 0 : Math.sin(time / 180 + bot.id) * 1.5;
    drawSprite(BOT_TYPES[bot.type].sprite, x, y - 9 + bob, 57);
    if (bot.payload) drawSprite(7, x + 14, y - 1, 24);
    ctx.fillStyle = '#93b9bd';
    ctx.font = '7px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${BOT_TYPES[bot.type].name} · ${bot.level}`, x, y + 27);
    ctx.textAlign = 'left';
  }
  const activeCell = keyboardCursor ? cursor : hover;
  if (
    activeCell &&
    activeCell.x >= 0 &&
    activeCell.x < WIDTH &&
    activeCell.y >= 0 &&
    activeCell.y < HEIGHT
  ) {
    const x = activeCell.x * TILE,
      y = activeCell.y * TILE;
    const existing = at(state, activeCell.x, activeCell.y);
    ctx.fillStyle = tool === 'erase' ? '#df997030' : '#a9ecc512';
    ctx.fillRect(x, y, TILE, TILE);
    ctx.strokeStyle =
      tool === 'erase' ? '#df9970' : existing && tool !== 'select' ? '#dba976' : '#99d7bc';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, TILE, TILE);
    if (Object.hasOwn(BUILDINGS, tool) && !existing) {
      drawSprite(
        BUILDINGS[tool].sprite,
        x + TILE / 2,
        y + TILE / 2 - (tool === 'belt' ? 0 : 10),
        TILE * (tool === 'belt' ? 1.14 : 1.42),
        0.55,
        tool === 'belt' ? (direction * Math.PI) / 2 : 0,
      );
      const [dx, dy] = DIRECTIONS[direction];
      drawArrow(x + TILE / 2 + dx * 37, y + TILE / 2 + dy * 37, direction, '#b8f5ce', 6);
    }
  }
  for (const effect of effects) {
    effect.age += dt;
    const x = (effect.x + 0.5) * TILE,
      y = (effect.y + 0.5) * TILE;
    if (effect.type === 'release') {
      drawSprite(4, x, y - effect.age * 180, TILE * 1.4, Math.max(0, 1 - effect.age / 1.6));
      ctx.fillStyle = `rgba(157,236,191,${Math.max(0, 1 - effect.age / 2)})`;
      ctx.font = 'bold 13px ui-monospace, monospace';
      ctx.fillText('+45 ¢  +2 ⌬', x - 40, y - 55 - effect.age * 35);
    } else {
      ctx.strokeStyle = `rgba(147,229,188,${Math.max(0, 1 - effect.age * 2)})`;
      ctx.lineWidth = 2;
      const grow = effect.age * 25;
      roundedRect(x - 32 - grow, y - 32 - grow, 64 + grow * 2, 64 + grow * 2, 8);
      ctx.stroke();
    }
  }
  effects = effects.filter((e) => e.age < (e.type === 'release' ? 2 : 0.5));
  ctx.restore();
}

function frame(time) {
  const dt = lastTime ? Math.min((time - lastTime) / 1000, 0.1) : 0;
  lastTime = time;
  if (
    !paused &&
    !(dialog.open && (panel === 'help' || panel === 'settings')) &&
    !document.hidden &&
    !pendingLoadError
  ) {
    accumulator += dt * speed;
    while (accumulator >= 1 / 30) {
      const events = tick(state, 1 / 30);
      for (const event of events) {
        log(event.message);
        if (event.type === 'release' && !reducedMotion)
          effects.push({ type: 'release', x: event.x, y: event.y, age: 0 });
        if (event.type === 'blocked') toast(event.message, true);
        if (event.type === 'milestone') {
          toast(event.message);
          if (event.id === 'launch') {
            toast(
              'The big ship has launched. You’re officially chief automation octopus. Keep building!',
            );
            openPanel('goals');
          }
        }
      }
      accumulator -= 1 / 30;
    }
  }
  if (time - lastUi > 250) {
    updateUi();
    lastUi = time;
  }
  if (time - lastSave > 5000) {
    save();
    lastSave = time;
  }
  render(time, dt);
  requestAnimationFrame(frame);
}

atlas.onload = () => {
  artReady = true;
  $('#loading-overlay').hidden = true;
};
atlas.onerror = () => {
  $('#loading-overlay').textContent =
    'The generated artwork could not load. Reload the page or check assets/factory-atlas.png.';
  paused = true;
  updatePause();
  toast('Factory artwork failed to load. Your save is intact.', true);
};
atlas.src = new URL('./assets/factory-atlas.png', import.meta.url).href;
document.addEventListener('visibilitychange', () => {
  lastTime = 0;
  accumulator = 0;
  if (document.hidden) save();
});
window.addEventListener('pagehide', () => save());
buildTools();
setTool('select');
updateUi(true);
if (saveError) {
  $('#save-status').textContent = 'SAVE UNAVAILABLE';
  $('#save-status').classList.add('error');
  $('#save-status').title = saveError;
}
if (pendingLoadError) {
  toast(pendingLoadError, true);
  openPanel('settings');
} else {
  if (saveError) toast(`${saveError} You can play, but export a save before leaving.`, true);
  if (!state.welcomeSeen) openPanel('help');
}
requestAnimationFrame(frame);
