export const WIDTH = 24;
export const HEIGHT = 16;
export const SAVE_KEY = 'merge-factory-octoworks-v1';
export const DIRECTIONS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
export const DIRECTION_NAMES = ['east', 'south', 'west', 'north'];
export const BUILDINGS = {
  belt: {
    name: 'Conveyor belt',
    cost: 8,
    sprite: 5,
    input: null,
    output: null,
    time: 0.8,
    detail: 'Keep the work flowing',
  },
  miner: {
    name: 'Issue miner',
    cost: 90,
    sprite: 0,
    input: null,
    output: 'issue',
    time: 4,
    detail: 'Extracts fresh backlog',
  },
  coder: {
    name: 'Coding station',
    cost: 110,
    sprite: 1,
    input: 'issue',
    output: 'code',
    time: 4.5,
    detail: 'Issue → pull request',
  },
  review: {
    name: 'Review gate',
    cost: 130,
    sprite: 2,
    input: 'code',
    output: 'reviewed',
    time: 5,
    detail: 'LGTM, probably',
  },
  ci: {
    name: 'CI runner',
    cost: 145,
    sprite: 3,
    input: 'reviewed',
    output: 'tested',
    time: 3.5,
    detail: 'Green checks only',
  },
  launcher: {
    name: 'Release launcher',
    cost: 160,
    sprite: 4,
    input: 'tested',
    output: null,
    time: 2,
    detail: 'Ship it. Literally.',
  },
  workshop: {
    name: 'Bot workshop',
    cost: 180,
    sprite: 6,
    input: null,
    output: null,
    time: 0,
    detail: 'Build your tiny team',
  },
};
export const BOT_TYPES = {
  carrier: {
    name: 'Courier',
    title: 'LOGISTICS BOT',
    sprite: 8,
    cost: 60,
    tech: null,
    description: 'Picks up stalled work and carries it to the next station. Who needs a meeting?',
  },
  fixer: {
    name: 'Hotfix',
    title: 'REPAIR BOT',
    sprite: 9,
    cost: 85,
    tech: 'repair',
    description:
      'Hunts down bugs in pull requests so the line never has to stop for a “quick fix.”',
  },
  merger: {
    name: 'Peacemaker',
    title: 'MERGE BOT',
    sprite: 10,
    cost: 100,
    tech: 'merge',
    description: 'Untangles merge conflicts. Does not take sides in the tabs vs. spaces debate.',
  },
  reviewer: {
    name: 'LooksGood',
    title: 'REVIEW BOT',
    sprite: 11,
    cost: 115,
    tech: 'review-bots',
    description: 'Parks beside a review gate and speeds up reviews. Actually reads the diff.',
  },
};
export const TECH = {
  belts: {
    name: 'Continuous delivery',
    cost: 4,
    releases: 0,
    description: 'Conveyors move 60% faster. Your backlog has somewhere to be.',
    tier: 'LOGISTICS / 01',
  },
  repair: {
    name: 'Have you tried a bot?',
    cost: 5,
    releases: 3,
    description: 'Unlock Hotfix repair bots. Automate away bugs before they block review.',
    tier: 'OCTOWORKS / 01',
  },
  capacity: {
    name: 'A bigger little workshop',
    cost: 8,
    releases: 5,
    description: 'Every workshop gains two bot bays. More coworkers, no more standups.',
    tier: 'OCTOWORKS / 02',
  },
  merge: {
    name: 'Conflict resolution',
    cost: 8,
    releases: 8,
    requires: 'repair',
    description: 'Unlock Peacemaker bots to resolve merge conflicts automatically.',
    tier: 'OCTOWORKS / 03',
  },
  overclock: {
    name: '10× developer energy',
    cost: 10,
    releases: 10,
    description: 'All production machines run 30% faster. Coffee is now infrastructure.',
    tier: 'PRODUCTION / 02',
  },
  'review-bots': {
    name: 'A second pair of optics',
    cost: 12,
    releases: 15,
    requires: 'merge',
    description: 'Unlock LooksGood bots for a 70% review speed boost per bot level.',
    tier: 'OCTOWORKS / 04',
  },
};
export const MILESTONES = [
  {
    id: 'first',
    name: 'Hello, production.',
    description:
      'Ship your first release. The starter line is connected. Try not to deploy on a Friday.',
    reward: 80,
    research: 0,
  },
  {
    id: 'team',
    name: 'Some assembly required.',
    description: 'Build a Copilot bot in OctoWorks, then deploy it onto the factory floor.',
    reward: 100,
    research: 4,
  },
  {
    id: 'shipping',
    name: 'It’s a feature factory.',
    description:
      'Ship 10 releases and research your first technology. The roadmap is getting nervous.',
    reward: 150,
    research: 5,
  },
  {
    id: 'launch',
    name: 'The big ship.',
    description:
      'Ship 30 releases and deploy 3 different bot specializations. One factory. Zero mandatory syncs.',
    reward: 300,
    research: 10,
  },
];

const STAGES = ['issue', 'code', 'reviewed', 'tested'];
const MAX_BOTS = 64;
const MAX_NUMBER = 1e9;
const isNumber = (n, min = 0, max = MAX_NUMBER) => Number.isFinite(n) && n >= min && n <= max;
const isInteger = (n, min = 0, max = MAX_NUMBER) => Number.isInteger(n) && n >= min && n <= max;
const validId = (id) => isInteger(id, 1);
export const at = (state, x, y) =>
  state.entities.find((entity) => entity.x === x && entity.y === y);
export const botCapacity = (state) =>
  state.entities
    .filter((e) => e.type === 'workshop')
    .reduce((n, e) => n + e.level + 1 + (state.tech.includes('capacity') ? 2 : 0), 0);
export const blocked = (entity) =>
  entity.type !== 'belt' && !!(entity.item?.bug || entity.item?.conflict);
export const duration = (state, entity) =>
  BUILDINGS[entity.type].time /
  (1 + (entity.level - 1) * 0.3) /
  (entity.type === 'belt' && state.tech.includes('belts')
    ? 1.6
    : entity.type !== 'belt' && state.tech.includes('overclock')
      ? 1.3
      : 1);

function random(state) {
  state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
  return state.seed / 4294967296;
}

function makeEntity(state, type, x, y, dir = 0) {
  return {
    id: state.nextId++,
    type,
    x,
    y,
    dir,
    level: 1,
    item: null,
    progress: 0,
    ready: false,
    wait: 0,
  };
}

export function newGame() {
  const state = {
    version: 1,
    credits: 420,
    research: 0,
    releases: 0,
    elapsed: 0,
    seed: 12648430,
    nextId: 1,
    entities: [],
    bots: [],
    tech: [],
    milestones: [],
    history: [],
    stats: { fixes: 0, conflicts: 0, carried: 0 },
    welcomeSeen: false,
  };
  for (const [type, x] of [
    ['miner', 2],
    ['coder', 6],
    ['review', 10],
    ['ci', 14],
    ['launcher', 18],
  ]) {
    state.entities.push(makeEntity(state, type, x, 8));
  }
  for (const x of [3, 4, 5, 7, 8, 9, 11, 12, 13, 15, 16, 17])
    state.entities.push(makeEntity(state, 'belt', x, 8));
  state.entities.push(makeEntity(state, 'workshop', 5, 4));
  return state;
}

export function place(state, type, x, y, dir = 0) {
  if (!Object.hasOwn(BUILDINGS, type))
    return { error: 'That machine is not in this factory’s catalog.' };
  if (!isInteger(x, 0, WIDTH - 1) || !isInteger(y, 0, HEIGHT - 1))
    return { error: 'Build inside the factory floor.' };
  if (at(state, x, y)) return { error: 'That tile is already occupied.' };
  if (!isInteger(dir, 0, 3)) return { error: 'Invalid output direction.' };
  if (state.credits < BUILDINGS[type].cost)
    return { error: 'Not enough credits. Ship releases to earn more.' };
  state.credits -= BUILDINGS[type].cost;
  const entity = makeEntity(state, type, x, y, dir);
  state.entities.push(entity);
  return { entity };
}

export function remove(state, id) {
  const entity = state.entities.find((e) => e.id === id);
  if (!entity) return { error: 'That machine has already been removed.' };
  if (state.bots.some((bot) => bot.home === id))
    return { error: 'This workshop has bots. Keep their home intact.' };
  if (
    entity.type === 'workshop' &&
    state.bots.length >
      botCapacity(state) - entity.level - 1 - (state.tech.includes('capacity') ? 2 : 0)
  )
    return { error: 'Removing this workshop would leave too few bot bays.' };
  if (entity.item) return { error: 'Wait for this machine to empty before removing it.' };
  const refund = Math.floor(BUILDINGS[entity.type].cost * 0.75);
  state.credits += refund;
  state.entities = state.entities.filter((e) => e.id !== id);
  return { refund };
}

export function upgrade(state, id) {
  const entity = state.entities.find((e) => e.id === id);
  if (!entity) return { error: 'Select a machine first.' };
  if (entity.level >= 3) return { error: 'Already upgraded to the maximum level.' };
  const cost = Math.floor(BUILDINGS[entity.type].cost * 0.7 * entity.level);
  if (state.credits < cost) return { error: `Upgrade needs ${cost} credits.` };
  state.credits -= cost;
  entity.level++;
  return { entity, cost };
}

export function research(state, id) {
  if (!Object.hasOwn(TECH, id)) return { error: 'Unknown technology.' };
  const tech = TECH[id];
  if (state.tech.includes(id)) return { error: 'That technology is already researched.' };
  if (state.releases < tech.releases || (tech.requires && !state.tech.includes(tech.requires)))
    return { error: 'Complete the research prerequisites first.' };
  if (state.research < tech.cost) return { error: `Research needs ${tech.cost} research points.` };
  state.research -= tech.cost;
  state.tech.push(id);
  return { tech };
}

export function buildBot(state, type, workshopId) {
  if (!Object.hasOwn(BOT_TYPES, type)) return { error: 'Unknown bot blueprint.' };
  const spec = BOT_TYPES[type];
  if (spec.tech && !state.tech.includes(spec.tech))
    return { error: 'Research this bot’s blueprint first.' };
  const workshop = state.entities.find(
    (e) => e.type === 'workshop' && (!workshopId || e.id === workshopId),
  );
  if (!workshop) return { error: 'Build a workshop on the factory floor first.' };
  if (state.bots.length >= Math.min(botCapacity(state), MAX_BOTS))
    return { error: 'No free bot bays. Upgrade a workshop or research more capacity.' };
  if (state.credits < spec.cost) return { error: `This bot needs ${spec.cost} credits.` };
  state.credits -= spec.cost;
  const bot = {
    id: state.nextId++,
    type,
    home: workshop.id,
    level: 1,
    deployed: false,
    x: workshop.x,
    y: Math.min(HEIGHT - 1, workshop.y + 1),
    task: null,
    payload: null,
    work: 0,
    deliveries: 0,
  };
  state.bots.push(bot);
  return { bot };
}

export function deployBot(state, id) {
  const bot = state.bots.find((b) => b.id === id);
  if (!bot) return { error: 'Bot not found.' };
  if (bot.payload)
    return { error: 'This bot is carrying work. Let it finish the delivery before recalling.' };
  bot.deployed = !bot.deployed;
  bot.task = null;
  bot.work = 0;
  if (!bot.deployed) {
    const home = state.entities.find((e) => e.id === bot.home);
    bot.x = home.x;
    bot.y = Math.min(HEIGHT - 1, home.y + 1);
    bot.waypoint = null;
    delete bot.previous;
  }
  return { bot };
}

export function upgradeBot(state, id) {
  const bot = state.bots.find((b) => b.id === id);
  if (!bot) return { error: 'Bot not found.' };
  if (bot.deployed) return { error: 'Recall your bot to the workshop before upgrading it.' };
  if (bot.level >= 3) return { error: 'This bot is already maximally adorable. And upgraded.' };
  const cost = 45 * bot.level;
  const points = 2 * bot.level;
  if (state.credits < cost || state.research < points)
    return { error: `Upgrade needs ${cost} credits and ${points} research.` };
  state.credits -= cost;
  state.research -= points;
  bot.level++;
  return { bot };
}

export function recycleBot(state, id) {
  const bot = state.bots.find((b) => b.id === id);
  if (!bot) return { error: 'Bot not found.' };
  if (bot.deployed || bot.payload)
    return { error: 'Recall your bot to the workshop before recycling it.' };
  const refund = Math.floor(BOT_TYPES[bot.type].cost * 0.75);
  state.bots = state.bots.filter((b) => b.id !== id);
  state.credits += refund;
  return { refund };
}

export function manualFix(state, id) {
  const entity = state.entities.find((e) => e.id === id);
  if (!entity || !blocked(entity)) return { error: 'No bugs or conflicts to fix here.' };
  if (entity.item.bug) state.stats.fixes++;
  if (entity.item.conflict) state.stats.conflicts++;
  entity.item.bug = false;
  entity.item.conflict = false;
  return { entity };
}

function accepts(entity, item) {
  return (
    !entity.item &&
    entity.type !== 'miner' &&
    entity.type !== 'workshop' &&
    (entity.type === 'belt' || BUILDINGS[entity.type].input === item.stage)
  );
}

function receive(entity, item) {
  entity.item = item;
  entity.progress = 0;
  entity.wait = 0;
  entity.ready = false;
}

function clear(entity) {
  entity.item = null;
  entity.progress = 0;
  entity.ready = false;
  entity.wait = 0;
}

function distance(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}
function createPathing(state) {
  const obstacles = new Set(
    state.entities
      .filter((e) => e.type !== 'belt')
      .map((e) => `${e.x},${e.y}`),
  );
  const components = Array.from({ length: HEIGHT }, () => Array(WIDTH).fill(-1));
  let component = 0;
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (obstacles.has(`${x},${y}`) || components[y][x] !== -1) continue;
      const queue = [{ x, y }];
      components[y][x] = component;
      for (let i = 0; i < queue.length; i++) {
        const current = queue[i];
        for (const [ox, oy] of DIRECTIONS) {
          const nx = current.x + ox;
          const ny = current.y + oy;
          if (
            nx < 0 ||
            ny < 0 ||
            nx >= WIDTH ||
            ny >= HEIGHT ||
            obstacles.has(`${nx},${ny}`) ||
            components[ny][nx] !== -1
          )
            continue;
          components[ny][nx] = component;
          queue.push({ x: nx, y: ny });
        }
      }
      component++;
    }
  }
  return { components };
}

function canReach(pathing, from, target) {
  const tx = target.x;
  const ty = target.y;
  if (Math.hypot(tx - from.x, ty - from.y) <= 0.08) return true;
  const components = pathing.components;
  const startX = Math.round(from.x);
  const startY = Math.round(from.y);
  if (target.id !== undefined && Math.abs(startX - tx) + Math.abs(startY - ty) === 1)
    return true;
  const start = new Set();
  const end = new Set();
  const addAdjacentComponents = (x, y, set) => {
    if (x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT && components[y][x] !== -1) {
      set.add(components[y][x]);
      return;
    }
    for (const [dx, dy] of DIRECTIONS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < WIDTH && ny < HEIGHT && components[ny][nx] !== -1)
        set.add(components[ny][nx]);
    }
  };
  addAdjacentComponents(startX, startY, start);
  addAdjacentComponents(tx, ty, end);
  return [...start].some((id) => end.has(id));
}

function reviewerParkingSpot(pathing, bot, gate) {
  return DIRECTIONS.map(([dx, dy]) => ({ x: gate.x + dx, y: gate.y + dy }))
    .filter(
      (spot) =>
        spot.x >= 0 &&
        spot.y >= 0 &&
        spot.x < WIDTH &&
        spot.y < HEIGHT &&
        pathing.components[spot.y][spot.x] !== -1 &&
        canReach(pathing, bot, spot),
    )
    .sort((a, b) => distance(a, bot) - distance(b, bot))[0];
}

function validReviewerParkingSpot(pathing, bot, gate, spot) {
  return (
    spot &&
    Number.isInteger(spot.x) &&
    Number.isInteger(spot.y) &&
    spot.x >= 0 &&
    spot.y >= 0 &&
    spot.x < WIDTH &&
    spot.y < HEIGHT &&
    distance(spot, gate) === 1 &&
    pathing.components[spot.y][spot.x] !== -1 &&
    canReach(pathing, bot, spot)
  );
}

function targetMachine(state, pathing, item, source, from = source) {
  const reserved = new Set(
    state.bots
      .filter((b) => b.deployed && (b.task?.kind === 'pickup' || b.task?.kind === 'deliver'))
      .map((b) => b.task.destination),
  );
  return state.entities
    .filter(
      (e) =>
        e.id !== source?.id &&
        e.type !== 'belt' &&
        accepts(e, item) &&
        !reserved.has(e.id) &&
        canReach(pathing, from, e),
    )
    .sort((a, b) => distance(a, source) - distance(b, source))[0];
}

// Floor bots use grid paths; machines are obstacles except at the destination.
function moveBot(state, bot, target, dt) {
  const tx = target.x;
  const ty = target.y;
  const dx = tx - bot.x;
  const dy = ty - bot.y;
  const speed = dt * (2.1 + (bot.level - 1) * 0.65);
  if (Math.hypot(dx, dy) <= 0.08) {
    bot.x = tx;
    bot.y = ty;
    bot.waypoint = null;
    delete bot.previous;
    return true;
  }
  const sx = Math.round(bot.x);
  const sy = Math.round(bot.y);
  const obstacles = new Set(
    state.entities
      .filter((e) => e.type !== 'belt' && e.id !== target.id)
      .map((e) => `${e.x},${e.y}`),
  );
  if (bot.waypoint && obstacles.has(`${bot.waypoint.x},${bot.waypoint.y}`)) {
    if (!bot.previous || obstacles.has(`${bot.previous.x},${bot.previous.y}`)) return null;
    if (Math.hypot(bot.x - bot.previous.x, bot.y - bot.previous.y) <= 0.02) {
      bot.waypoint = null;
      delete bot.previous;
    } else {
      bot.waypoint = bot.previous;
      delete bot.previous;
    }
  }
  let next = { x: tx, y: ty };
  if (Math.abs(bot.x - sx) < 0.02 && Math.abs(bot.y - sy) < 0.02) {
    const queue = [{ x: sx, y: sy, first: null }];
    const seen = new Set([`${sx},${sy}`]);
    let found = null;
    for (let i = 0; i < queue.length; i++) {
      const current = queue[i];
      if (current.x === tx && current.y === ty) {
        found = current;
        break;
      }
      for (const [ox, oy] of DIRECTIONS) {
        const x = current.x + ox,
          y = current.y + oy,
          key = `${x},${y}`;
        if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT || obstacles.has(key) || seen.has(key))
          continue;
        seen.add(key);
        queue.push({ x, y, first: current.first || { x, y } });
      }
    }
    if (!found?.first) return null;
    next = found.first;
    bot.waypoint = next;
    bot.previous = { x: sx, y: sy };
  } else if (bot.waypoint) next = bot.waypoint;
  else next = { x: sx, y: sy };
  const length = Math.hypot(next.x - bot.x, next.y - bot.y);
  if (length <= speed) {
    bot.x = next.x;
    bot.y = next.y;
    bot.waypoint = null;
    delete bot.previous;
  } else {
    bot.x += ((next.x - bot.x) / length) * speed;
    bot.y += ((next.y - bot.y) / length) * speed;
  }
  return Math.hypot(tx - bot.x, ty - bot.y) <= 0.08;
}

function updateBots(state, dt, events) {
  if (!state.bots.some((bot) => bot.deployed)) return;
  const pathing = createPathing(state);
  for (const bot of state.bots) {
    if (!bot.deployed) continue;
    if (bot.payload && bot.task?.kind !== 'deliver') bot.task = null;
    if (bot.task) {
      const target = state.entities.find(
        (e) => e.id === (bot.task.kind === 'pickup' ? bot.task.source : bot.task.destination),
      );
      const pickupDestination =
        bot.task.kind === 'pickup'
          ? state.entities.find((e) => e.id === bot.task.destination)
          : null;
      const invalid =
        !target ||
        (bot.task.kind === 'review' && target.type !== 'review') ||
        (bot.task.kind === 'pickup' && (!target.item || !target.ready)) ||
        (bot.task.kind === 'pickup' &&
          (!canReach(pathing, bot, target) ||
            !pickupDestination ||
            !canReach(pathing, target, pickupDestination))) ||
        (bot.task.kind === 'deliver' && !accepts(target, bot.payload)) ||
        (bot.task.kind === 'fix' && !target.item?.bug) ||
        (bot.task.kind === 'merge' && !target.item?.conflict) ||
        (bot.task.kind !== 'pickup' && !canReach(pathing, bot, target));
      if (invalid) {
        bot.task = null;
        bot.work = 0;
      }
    }
    if (!bot.task) {
      bot.work = 0;
      if (bot.payload) {
        const destination = targetMachine(state, pathing, bot.payload, bot);
        if (destination) bot.task = { kind: 'deliver', destination: destination.id };
      } else if (bot.type === 'carrier') {
        const reserved = new Set(
          state.bots.filter((b) => b.task?.kind === 'pickup').map((b) => b.task.source),
        );
        const sources = state.entities
          .filter(
            (e) =>
              e.item &&
              e.ready &&
              e.wait > 1 &&
              !reserved.has(e.id) &&
              canReach(pathing, bot, e),
          )
          .sort((a, b) => distance(a, bot) - distance(b, bot));
        for (const source of sources) {
          const destination = targetMachine(state, pathing, source.item, source, source);
          if (destination) {
            bot.task = { kind: 'pickup', source: source.id, destination: destination.id };
            break;
          }
        }
      } else if (bot.type === 'fixer' || bot.type === 'merger') {
        const kind = bot.type === 'fixer' ? 'fix' : 'merge';
        const reserved = new Set(
          state.bots.filter((b) => b.task?.kind === kind).map((b) => b.task.destination),
        );
        const target = state.entities
          .filter(
            (e) =>
              e.type !== 'belt' &&
              e.item?.[kind === 'fix' ? 'bug' : 'conflict'] &&
              !reserved.has(e.id) &&
              canReach(pathing, bot, e),
          )
          .sort((a, b) => distance(a, bot) - distance(b, bot))[0];
        if (target) bot.task = { kind, destination: target.id };
      } else if (bot.type === 'reviewer') {
        const reserved = new Set(
          state.bots.filter((b) => b.task?.kind === 'review').map((b) => b.task.destination),
        );
        const gates = state.entities
          .filter((e) => e.type === 'review' && !reserved.has(e.id))
          .sort((a, b) => distance(a, bot) - distance(b, bot));
        for (const gate of gates) {
          const parking = reviewerParkingSpot(pathing, bot, gate);
          if (parking) {
            bot.task = { kind: 'review', destination: gate.id, parking };
            break;
          }
        }
      }
    }
    if (!bot.task) continue;
    const task = bot.task;
    const target = state.entities.find(
      (e) => e.id === (task.kind === 'pickup' ? task.source : task.destination),
    );
    // Review bots stand alongside a gate instead of obscuring its machinery.
    let destination = target;
    if (task.kind === 'review') {
      if (!validReviewerParkingSpot(pathing, bot, target, task.parking))
        task.parking = reviewerParkingSpot(pathing, bot, target);
      destination = task.parking;
    }
    if (!destination) {
      bot.task = null;
      bot.work = 0;
      bot.waypoint = null;
      continue;
    }
    const arrived = moveBot(state, bot, destination, dt);
    if (arrived === null) {
      bot.task = null;
      bot.work = 0;
      bot.waypoint = null;
      delete bot.previous;
      continue;
    }
    if (!arrived) continue;
    bot.work += dt * bot.level;
    if (task.kind === 'pickup' && target.item && target.ready) {
      bot.payload = target.item;
      clear(target);
      bot.task = { kind: 'deliver', destination: task.destination };
      bot.work = 0;
    } else if (task.kind === 'deliver' && accepts(target, bot.payload)) {
      receive(target, bot.payload);
      bot.payload = null;
      bot.task = null;
      bot.deliveries++;
      state.stats.carried++;
    } else if ((task.kind === 'fix' || task.kind === 'merge') && bot.work >= 1.5) {
      target.item[task.kind === 'fix' ? 'bug' : 'conflict'] = false;
      state.stats[task.kind === 'fix' ? 'fixes' : 'conflicts']++;
      events.push({
        type: 'bot',
        message: `${BOT_TYPES[bot.type].name} ${task.kind === 'fix' ? 'squashed a bug. It was definitely there before.' : 'resolved a merge conflict. Peace restored.'}`,
      });
      bot.deliveries++;
      bot.task = null;
    }
  }
}

export function milestoneProgress(state, id) {
  if (id === 'first') return [Math.min(state.releases, 1), 1, 'release'];
  if (id === 'team')
    return [Math.min(state.bots.filter((b) => b.deployed).length, 1), 1, 'bot deployed'];
  if (id === 'shipping')
    return [
      Math.min(state.releases, 10) + Math.min(state.tech.length, 1),
      11,
      `${Math.min(state.releases, 10)}/10 releases · ${Math.min(state.tech.length, 1)}/1 tech`,
    ];
  return [
    Math.min(state.releases, 30) +
      Math.min(new Set(state.bots.filter((b) => b.deployed).map((b) => b.type)).size, 3) * 10,
    60,
    `${Math.min(state.releases, 30)}/30 releases · ${Math.min(new Set(state.bots.filter((b) => b.deployed).map((b) => b.type)).size, 3)}/3 bot types`,
  ];
}

export function tick(state, dt) {
  if (!isNumber(dt, 0, 0.25))
    throw new Error('Simulation steps must be between 0 and 0.25 seconds.');
  const events = [];
  state.elapsed += dt;
  updateBots(state, dt, events);
  for (const entity of state.entities) {
    if (entity.type === 'workshop') continue;
    if (entity.type === 'miner' && !entity.item) {
      entity.progress += dt;
      if (entity.progress >= duration(state, entity)) {
        entity.item = { id: state.nextId++, stage: 'issue', bug: false, conflict: false };
        entity.progress = 0;
        entity.ready = true;
      }
    } else if (entity.item && !entity.ready && !blocked(entity)) {
      const reviewers =
        entity.type === 'review'
          ? state.bots
              .filter(
                (b) =>
                  b.deployed &&
                  b.type === 'reviewer' &&
                  b.task?.destination === entity.id &&
                  distance(b, entity) < 1.15,
              )
              .reduce((n, b) => n + b.level * 0.7, 0)
          : 0;
      entity.progress += dt * (1 + reviewers);
      if (entity.progress >= duration(state, entity)) {
        if (entity.type === 'launcher') {
          state.releases++;
          state.credits += 45;
          state.research += 2;
          state.history.push(state.elapsed);
          events.push({
            type: 'release',
            x: entity.x,
            y: entity.y,
            message: `Release v0.${state.releases}.0 shipped. +45 credits, +2 research. No rollback. Yet.`,
          });
          clear(entity);
        } else {
          if (entity.type !== 'belt') entity.item.stage = BUILDINGS[entity.type].output;
          if (entity.type === 'coder') {
            entity.item.bug = state.releases >= 3 && random(state) < 0.16;
            entity.item.conflict = state.releases >= 8 && random(state) < 0.12;
            if (entity.item.bug || entity.item.conflict)
              events.push({
                type: 'blocked',
                entity: entity.id,
                message:
                  'A pull request needs attention. Inspect the amber machine to fix it, or send a specialist bot.',
              });
          }
          entity.ready = true;
          entity.progress = 0;
        }
      }
    }
    if (entity.ready) entity.wait += dt;
  }
  // Snapshot transfers so a package can move at most one tile in a simulation step.
  const reservedSources = new Set(
    state.bots.filter((b) => b.task?.kind === 'pickup').map((b) => b.task.source),
  );
  const reservedTargets = new Set(
    state.bots
      .filter((b) => b.task?.kind === 'pickup' || b.task?.kind === 'deliver')
      .map((b) => b.task.destination),
  );
  const occupied = new Set(state.entities.filter((e) => e.item).map((e) => e.id));
  const transfers = [];
  for (const entity of state.entities) {
    if (!entity.ready || !entity.item || reservedSources.has(entity.id) || blocked(entity))
      continue;
    const [dx, dy] = DIRECTIONS[entity.dir];
    const target = at(state, entity.x + dx, entity.y + dy);
    if (
      target &&
      !occupied.has(target.id) &&
      !reservedTargets.has(target.id) &&
      accepts(target, entity.item)
    ) {
      transfers.push([entity, target, entity.item]);
      occupied.add(target.id);
    }
  }
  for (const [source, target, item] of transfers) {
    clear(source);
    receive(target, item);
  }
  state.history = state.history.filter((time) => state.elapsed - time <= 60);
  for (const milestone of MILESTONES) {
    const [value, max] = milestoneProgress(state, milestone.id);
    if (!state.milestones.includes(milestone.id) && value >= max) {
      state.milestones.push(milestone.id);
      state.credits += milestone.reward;
      state.research += milestone.research;
      events.push({
        type: 'milestone',
        id: milestone.id,
        message: `Milestone: ${milestone.name} +${milestone.reward} credits${milestone.research ? `, +${milestone.research} research` : ''}.`,
      });
    }
  }
  return events;
}

function validItem(item) {
  return (
    item === null ||
    (item &&
      validId(item.id) &&
      STAGES.includes(item.stage) &&
      typeof item.bug === 'boolean' &&
      typeof item.conflict === 'boolean')
  );
}

export function serialize(state) {
  return JSON.stringify(state);
}

// Both disk saves and imported files cross the same validation boundary.
export function deserialize(text) {
  if (typeof text !== 'string' || text.length > 2_000_000)
    throw new Error('This save file is too large or is not text.');
  let s;
  try {
    s = JSON.parse(text);
  } catch {
    throw new Error('This is not a valid JSON save file.');
  }
  const fail = () => {
    throw new Error(
      'This save is invalid or from an unsupported version. Your current factory has not been changed.',
    );
  };
  if (
    !s ||
    s.version !== 1 ||
    !isNumber(s.credits) ||
    !isNumber(s.research) ||
    !isInteger(s.releases) ||
    !isNumber(s.elapsed) ||
    !isInteger(s.seed, 0, 4294967295) ||
    !validId(s.nextId) ||
    typeof s.welcomeSeen !== 'boolean'
  )
    fail();
  if (
    !Array.isArray(s.entities) ||
    s.entities.length > WIDTH * HEIGHT ||
    !Array.isArray(s.bots) ||
    s.bots.length > MAX_BOTS ||
    !Array.isArray(s.tech) ||
    !Array.isArray(s.milestones) ||
    !Array.isArray(s.history)
  )
    fail();
  if (
    s.tech.some((t) => !Object.hasOwn(TECH, t)) ||
    new Set(s.tech).size !== s.tech.length ||
    s.milestones.some((m) => !MILESTONES.some((def) => def.id === m)) ||
    new Set(s.milestones).size !== s.milestones.length ||
    s.history.length > 10000 ||
    s.history.some((t) => !isNumber(t, 0, s.elapsed))
  )
    fail();
  if (!s.stats || !['fixes', 'conflicts', 'carried'].every((k) => isInteger(s.stats[k]))) fail();
  const positions = new Set(),
    ids = new Set();
  const trackId = (id) => {
    if (!validId(id) || id >= s.nextId || ids.has(id)) fail();
    ids.add(id);
  };
  const trackItem = (item) => {
    if (!validItem(item)) fail();
    if (item) trackId(item.id);
  };
  for (const e of s.entities) {
    if (
      !e ||
      !Object.hasOwn(BUILDINGS, e.type) ||
      !isInteger(e.x, 0, WIDTH - 1) ||
      !isInteger(e.y, 0, HEIGHT - 1) ||
      !isInteger(e.dir, 0, 3) ||
      !isInteger(e.level, 1, 3) ||
      !isNumber(e.progress) ||
      !isNumber(e.wait) ||
      typeof e.ready !== 'boolean'
    )
      fail();
    const pos = `${e.x},${e.y}`;
    if (positions.has(pos)) fail();
    positions.add(pos);
    trackId(e.id);
    trackItem(e.item);
    if (e.type === 'workshop' && e.item) fail();
    if (e.ready && !e.item) fail();
    if (e.item && e.type !== 'belt') {
      const def = BUILDINGS[e.type];
      if (e.item.stage !== (e.ready ? def.output : def.input)) fail();
    }
  }
  for (const b of s.bots) {
    if (
      !b ||
      !Object.hasOwn(BOT_TYPES, b.type) ||
      !isInteger(b.level, 1, 3) ||
      typeof b.deployed !== 'boolean' ||
      !isNumber(b.x, 0, WIDTH - 1) ||
      !isNumber(b.y, 0, HEIGHT - 0.5) ||
      !isNumber(b.work) ||
      !isInteger(b.deliveries) ||
      !s.entities.some((e) => e.id === b.home && e.type === 'workshop')
    )
      fail();
    trackId(b.id);
    trackItem(b.payload);
    if (b.payload && (!b.deployed || b.type !== 'carrier')) fail();
    if (
      b.task !== null &&
      (!b.task ||
        !['pickup', 'deliver', 'fix', 'merge', 'review'].includes(b.task.kind) ||
        !validId(b.task.destination) ||
        (b.task.kind === 'pickup' && !validId(b.task.source)))
    )
      fail();
    // Transient reservations are rebuilt; carried packages remain owned by the bot.
    b.task = null;
    delete b.waypoint;
    delete b.previous;
    b.x = Math.round(b.x);
    b.y = Math.min(HEIGHT - 1, Math.round(b.y));
  }
  return s;
}
