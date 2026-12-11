import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  tick,
  place,
  remove,
  upgrade,
  at,
  blocked,
  manualFix,
  research,
  buildBot,
  deployBot,
  upgradeBot,
  recycleBot,
  botCapacity,
  duration,
  serialize,
  deserialize,
} from '../model.js';

function run(state, seconds, before = () => {}) {
  const events = [];
  for (let i = 0; i < Math.round(seconds * 10); i++) {
    before(state);
    events.push(...tick(state, 0.1));
  }
  return events;
}
function sandbox() {
  const state = newGame();
  state.entities = [];
  state.credits = 10000;
  state.research = 200;
  return state;
}
function item(state, stage, overrides = {}) {
  return { id: state.nextId++, stage, bug: false, conflict: false, ...overrides };
}
function withItem(state, entity, stage, overrides = {}) {
  entity.item = item(state, stage, overrides);
  return entity;
}
function addBot(state, type) {
  const { bot, error } = buildBot(state, type);
  assert.ifError(error);
  assert.ifError(deployBot(state, bot.id).error);
  return bot;
}

test('starter pipeline ships a first release within 35 seconds and rewards it once', () => {
  const state = newGame();
  const events = run(state, 35);
  assert.ok(state.releases >= 1);
  assert.ok(state.credits >= 420 + 45 + 80);
  assert.equal(events.filter((e) => e.id === 'first').length, 1);
  assert.ok(state.milestones.includes('first'));
  assert.equal(state.research, state.releases * 2);
});

test('directional belts turn work into the next-stage machine without skipping tiles', () => {
  const state = sandbox();
  const first = place(state, 'belt', 2, 2).entity;
  const turn = place(state, 'belt', 3, 2, 1).entity;
  const coder = place(state, 'coder', 3, 3).entity;
  withItem(state, first, 'issue');
  first.ready = true;
  tick(state, 0.1);
  assert.equal(first.item, null);
  assert.equal(turn.item.stage, 'issue');
  assert.equal(coder.item, null);
  run(state, 2);
  assert.equal(turn.item, null);
  assert.equal(coder.item.stage, 'issue');
  run(state, 5);
  assert.equal(coder.item.stage, 'code');
  assert.equal(coder.ready, true);
});

test('wrong-stage inputs and occupied tiles back up without losing packages', () => {
  const state = sandbox();
  const belt = place(state, 'belt', 2, 2).entity;
  const ci = place(state, 'ci', 3, 2).entity;
  withItem(state, belt, 'issue');
  belt.ready = true;
  const id = belt.item.id;
  run(state, 10);
  assert.equal(belt.item.id, id);
  assert.equal(ci.item, null);
  assert.ok(belt.wait >= 9);
  assert.ok(place(state, 'miner', 2, 2).error);
  assert.ok(place(state, 'miner', -1, 2).error);
  assert.ok(place(state, '__proto__', 2, 3).error);
});

test('building, upgrading and refunds are transactional', () => {
  const state = sandbox();
  state.credits = 80;
  assert.ok(place(state, 'miner', 2, 2).error);
  assert.equal(state.credits, 80);
  const belt = place(state, 'belt', 2, 2).entity;
  assert.equal(state.credits, 72);
  assert.equal(upgrade(state, belt.id).entity.level, 2);
  assert.equal(state.credits, 67);
  withItem(state, belt, 'code');
  assert.ok(remove(state, belt.id).error);
  assert.equal(state.credits, 67);
  belt.item = null;
  assert.equal(remove(state, belt.id).refund, 6);
  assert.equal(state.credits, 73);
});

test('manual fixes unblock both bugs and conflicts without charging credits', () => {
  const state = sandbox();
  const review = place(state, 'review', 3, 2).entity;
  withItem(state, review, 'code', { bug: true, conflict: true });
  run(state, 8);
  assert.equal(review.progress, 0);
  assert.ok(blocked(review));
  const credits = state.credits;
  assert.ifError(manualFix(state, review.id).error);
  run(state, 6);
  assert.equal(review.item.stage, 'reviewed');
  assert.equal(state.credits, credits);
  assert.deepEqual(state.stats, { fixes: 1, conflicts: 1, carried: 0 });
});

test('one progression tree gates bots, technology and shared workshop capacity', () => {
  const state = sandbox();
  const workshop = place(state, 'workshop', 4, 4).entity;
  assert.equal(botCapacity(state), 2);
  assert.ok(buildBot(state, 'fixer').error);
  assert.ok(research(state, 'repair').error);
  state.releases = 3;
  assert.ifError(research(state, 'repair').error);
  const fixer = addBot(state, 'fixer');
  addBot(state, 'carrier');
  assert.ok(buildBot(state, 'carrier').error);
  assert.ok(remove(state, workshop.id).error);
  assert.ifError(upgrade(state, workshop.id).error);
  assert.equal(botCapacity(state), 3);
  assert.ifError(buildBot(state, 'carrier').error);
  assert.ok(upgradeBot(state, fixer.id).error);
  assert.ifError(deployBot(state, fixer.id).error);
  assert.equal(upgradeBot(state, fixer.id).bot.level, 2);
  state.releases = 8;
  assert.ifError(research(state, 'capacity').error);
  assert.equal(botCapacity(state), 5);
  assert.ifError(research(state, 'merge').error);
  assert.ok(research(state, 'merge').error);
});

test('workshop bays are pooled across all workshops', () => {
  const state = sandbox();
  const first = place(state, 'workshop', 1, 1).entity;
  const second = place(state, 'workshop', 4, 4).entity;
  assert.equal(botCapacity(state), 4);
  assert.ifError(upgrade(state, first.id).error);
  assert.equal(botCapacity(state), 5);
  state.releases = 5;
  assert.ifError(research(state, 'capacity').error);
  assert.equal(botCapacity(state), 9);
  for (let i = 0; i < 9; i++) assert.ifError(buildBot(state, 'carrier', first.id).error);
  assert.ok(buildBot(state, 'carrier', second.id).error);
  assert.ok(remove(state, first.id).error);
  const credits = state.credits;
  assert.ok(remove(state, second.id).error);
  assert.equal(state.credits, credits);
  assert.ok(state.entities.includes(second));
  for (const bot of state.bots.slice(5)) assert.ifError(recycleBot(state, bot.id).error);
  assert.equal(remove(state, second.id).refund, 135);
  assert.equal(botCapacity(state), 5);
  assert.ok(state.bots.every((bot) => bot.home === first.id));

  const capped = sandbox();
  for (let x = 0; x < 17; x++) place(capped, 'workshop', x, 0);
  capped.tech.push('capacity');
  assert.equal(botCapacity(capped), 68);
  for (let i = 0; i < 64; i++) assert.ifError(buildBot(capped, 'carrier').error);
  assert.ok(buildBot(capped, 'carrier').error);
});

test('a courier carries stalled work across a belt gap and cannot be recalled mid-delivery', () => {
  const state = sandbox();
  place(state, 'workshop', 1, 1);
  const source = place(state, 'belt', 4, 3).entity;
  const coder = place(state, 'coder', 9, 3).entity;
  withItem(state, source, 'issue');
  source.ready = true;
  const packageId = source.item.id;
  const bot = addBot(state, 'carrier');
  let sawPayload = false;
  run(state, 20, () => {
    if (bot.payload && !sawPayload) {
      sawPayload = true;
      assert.equal(bot.payload.id, packageId);
      assert.ok(deployBot(state, bot.id).error);
      assert.equal(bot.deployed, true);
    }
  });
  assert.ok(sawPayload);
  assert.equal(state.stats.carried, 1);
  assert.equal(coder.item.id, packageId);
  assert.equal(coder.item.stage, 'code');
});

test('docked bots can be recycled to free capacity for another specialization', () => {
  const state = sandbox();
  place(state, 'workshop', 1, 1);
  const bot = addBot(state, 'carrier');
  buildBot(state, 'carrier');
  assert.ok(buildBot(state, 'carrier').error);
  assert.ok(recycleBot(state, bot.id).error);
  deployBot(state, bot.id);
  assert.equal(recycleBot(state, bot.id).refund, 45);
  assert.equal(state.bots.length, 1);
  state.tech.push('repair');
  assert.ifError(buildBot(state, 'fixer').error);
});

test('specialist bots resolve real blockers autonomously', () => {
  const state = sandbox();
  state.tech.push('repair', 'merge');
  place(state, 'workshop', 1, 1);
  const review = place(state, 'review', 7, 5).entity;
  withItem(state, review, 'code', { bug: true, conflict: true });
  addBot(state, 'fixer');
  addBot(state, 'merger');
  run(state, 25);
  assert.equal(blocked(review), false);
  assert.equal(review.item.stage, 'reviewed');
  assert.equal(state.stats.fixes, 1);
  assert.equal(state.stats.conflicts, 1);
});

test('an unreachable courier task does not reserve and deadlock a working belt', () => {
  const state = sandbox();
  place(state, 'workshop', 1, 1);
  // Enclose the courier in machines, away from a working production line.
  for (const [x, y] of [
    [0, 2],
    [2, 2],
    [1, 3],
  ])
    place(state, 'ci', x, y);
  const bot = addBot(state, 'carrier');
  const source = place(state, 'belt', 8, 8).entity;
  const coder = place(state, 'coder', 9, 8).entity;
  withItem(state, source, 'issue');
  source.ready = true;
  source.wait = 5;
  tick(state, 0.1);
  assert.equal(bot.task, null);
  assert.equal(source.item, null);
  assert.equal(coder.item.stage, 'issue');
});

test('a courier skips an unreachable nearest source for a reachable alternative', () => {
  const state = sandbox();
  place(state, 'workshop', 1, 1);
  const unreachable = place(state, 'belt', 4, 3).entity;
  place(state, 'ci', 4, 2);
  place(state, 'ci', 4, 4);
  place(state, 'ci', 3, 3);
  place(state, 'coder', 5, 3);
  const source = place(state, 'belt', 9, 8).entity;
  place(state, 'coder', 11, 8);
  withItem(state, unreachable, 'issue');
  withItem(state, source, 'issue');
  unreachable.ready = source.ready = true;
  unreachable.wait = source.wait = 5;
  const bot = addBot(state, 'carrier');
  tick(state, 0.1);
  assert.equal(bot.task.kind, 'pickup');
  assert.equal(bot.task.source, source.id);
});

test('a carrying courier skips unreachable stations and retries after a layout change', () => {
  const state = sandbox();
  place(state, 'workshop', 1, 1);
  const blockedCoder = place(state, 'coder', 4, 3).entity;
  for (const [x, y] of [[4, 2], [4, 4], [3, 3], [5, 3]]) place(state, 'ci', x, y);
  const accessibleCoder = place(state, 'coder', 9, 7).entity;
  const bot = addBot(state, 'carrier');
  bot.payload = item(state, 'issue');
  const packageId = bot.payload.id;
  tick(state, 0.1);
  assert.equal(bot.task.destination, accessibleCoder.id);
  run(state, 20);
  assert.equal(accessibleCoder.item.id, packageId);
  assert.equal(bot.payload, null);

  bot.payload = item(state, 'issue');
  const secondPackageId = bot.payload.id;
  tick(state, 0.1);
  assert.equal(bot.task, null);
  assert.ifError(remove(state, at(state, 3, 3).id).error);
  run(state, 20);
  assert.equal(blockedCoder.item.id, secondPackageId);
  assert.equal(bot.payload, null);
});

test('fixers and mergers skip unreachable blockers when assigning work', () => {
  const state = sandbox();
  state.tech.push('repair', 'merge');
  place(state, 'workshop', 1, 1);
  const unreachableFix = place(state, 'review', 4, 3).entity;
  const unreachableMerge = place(state, 'review', 4, 8).entity;
  for (const y of [2, 4, 7, 9]) place(state, 'ci', 4, y);
  place(state, 'ci', 3, 3);
  place(state, 'ci', 5, 3);
  place(state, 'ci', 3, 8);
  place(state, 'ci', 5, 8);
  const fix = place(state, 'review', 10, 3).entity;
  const merge = place(state, 'review', 10, 8).entity;
  withItem(state, unreachableFix, 'code', { bug: true });
  withItem(state, unreachableMerge, 'code', { conflict: true });
  withItem(state, fix, 'code', { bug: true });
  withItem(state, merge, 'code', { conflict: true });
  const fixer = addBot(state, 'fixer');
  const merger = addBot(state, 'merger');
  tick(state, 0.1);
  assert.equal(fixer.task.destination, fix.id);
  assert.equal(merger.task.destination, merge.id);
});

test('a specialist can reach a blocker on an adjacent machine tile', () => {
  const state = sandbox();
  state.tech.push('repair');
  place(state, 'workshop', 1, 1);
  const review = place(state, 'review', 2, 2).entity;
  withItem(state, review, 'code', { bug: true });
  const bot = addBot(state, 'fixer');
  tick(state, 0.1);
  assert.equal(bot.task.destination, review.id);
  run(state, 2);
  assert.equal(review.item.bug, false);
});

test('review bots increase review throughput at a gate', () => {
  const state = sandbox();
  state.tech.push('review-bots');
  place(state, 'workshop', 1, 1);
  const review = place(state, 'review', 4, 3).entity;
  const bot = addBot(state, 'reviewer');
  run(state, 10);
  assert.equal(bot.task.kind, 'review');
  withItem(state, review, 'code');
  run(state, duration(state, review) / 1.7 + 0.2);
  assert.equal(review.ready, true);
  assert.equal(review.item.stage, 'reviewed');
});

test('reviewers route around occupied south parking and speed up review', () => {
  const state = sandbox();
  place(state, 'workshop', 1, 1);
  state.tech.push('review-bots');
  const review = place(state, 'review', 6, 6).entity;
  place(state, 'ci', 6, 7);
  const bot = addBot(state, 'reviewer');
  run(state, 10);
  assert.equal(bot.task.kind, 'review');
  assert.notDeepEqual(bot.task.parking, { x: review.x, y: review.y });
  assert.equal(Math.abs(bot.task.parking.x - review.x) + Math.abs(bot.task.parking.y - review.y), 1);
  assert.notDeepEqual(bot.task.parking, { x: review.x, y: review.y + 1 });
  const parking = { ...bot.task.parking };
  run(state, 0.5);
  assert.deepEqual(bot.task.parking, parking);
  withItem(state, review, 'code');
  run(state, duration(state, review) / 1.7 + 0.2);
  assert.equal(review.ready, true);
});

test('courier replans when a new machine blocks its current waypoint', () => {
  for (const ticksBeforeBlock of [1, 3]) {
    const state = sandbox();
    place(state, 'workshop', 1, 1);
    const source = place(state, 'belt', 6, 1).entity;
    const coder = place(state, 'coder', 8, 1).entity;
    withItem(state, source, 'issue');
    source.ready = true;
    source.wait = 5;
    const bot = addBot(state, 'carrier');
    for (let i = 0; i < ticksBeforeBlock; i++) tick(state, 0.1);
    assert.ok(bot.waypoint);
    const blockedWaypoint = { ...bot.waypoint };
    assert.ifError(place(state, 'ci', blockedWaypoint.x, blockedWaypoint.y).error);
    tick(state, 0.1);
    assert.ok(bot.x < blockedWaypoint.x);
    run(state, 20);
    assert.equal(state.stats.carried, 1);
    assert.equal(coder.item.stage, 'code');
  }
});

test('courier task invalidation preserves a safe waypoint while replanning', () => {
  const state = sandbox();
  place(state, 'workshop', 1, 1);
  const staleSource = place(state, 'belt', 4, 1).entity;
  place(state, 'coder', 6, 1);
  const alternate = place(state, 'belt', 1, 7).entity;
  const coder = place(state, 'coder', 1, 9).entity;
  withItem(state, staleSource, 'issue');
  withItem(state, alternate, 'issue');
  staleSource.ready = alternate.ready = true;
  staleSource.wait = alternate.wait = 5;
  const bot = addBot(state, 'carrier');
  tick(state, 0.1);
  assert.equal(bot.task.source, staleSource.id);
  const staleWaypoint = { ...bot.waypoint };
  staleSource.item = null;
  staleSource.ready = false;
  assert.ifError(place(state, 'ci', staleWaypoint.x, staleWaypoint.y).error);
  tick(state, 0.1);
  assert.equal(bot.task.source, alternate.id);
  assert.ok(bot.x < staleWaypoint.x);
  run(state, 20);
  assert.equal(state.stats.carried, 1);
  assert.equal(coder.item.stage, 'code');
});

test('a courier can deliver to a gate attended by a review bot', () => {
  const state = sandbox();
  state.tech.push('review-bots');
  place(state, 'workshop', 1, 1);
  const review = place(state, 'review', 6, 4).entity;
  addBot(state, 'reviewer');
  run(state, 10);
  const source = place(state, 'belt', 3, 5).entity;
  withItem(state, source, 'code');
  source.ready = true;
  addBot(state, 'carrier');
  run(state, 20);
  assert.equal(state.stats.carried, 1);
  assert.equal(review.item.stage, 'reviewed');
});

test('full combined objective is attainable and production continues after winning', () => {
  const state = newGame();
  addBot(state, 'carrier');
  const events = run(state, 500, () => {
    // A real player can always apply free manual fixes before unlocking specialists.
    if (state.releases < 8)
      for (const entity of state.entities) if (blocked(entity)) manualFix(state, entity.id);
    if (state.releases >= 3 && !state.tech.includes('repair')) {
      assert.ifError(research(state, 'repair').error);
      addBot(state, 'fixer');
    }
    if (state.releases >= 8 && !state.tech.includes('merge')) {
      assert.ifError(upgrade(state, state.entities.find((e) => e.type === 'workshop').id).error);
      assert.ifError(research(state, 'merge').error);
      addBot(state, 'merger');
    }
  });
  assert.ok(state.releases > 30);
  assert.deepEqual(new Set(state.milestones), new Set(['first', 'team', 'shipping', 'launch']));
  assert.equal(events.filter((e) => e.id === 'launch').length, 1);
  assert.ok(state.credits > 0);
  assert.ok(state.stats.fixes > 0);
  assert.ok(state.stats.conflicts > 0);
});

test('save round trips the entire combined game and resumes a carried package exactly once', () => {
  const state = sandbox();
  place(state, 'workshop', 1, 1);
  const source = place(state, 'belt', 3, 3).entity;
  const coder = place(state, 'coder', 9, 3).entity;
  withItem(state, source, 'issue');
  source.ready = true;
  const bot = addBot(state, 'carrier');
  for (let i = 0; i < 200 && !bot.payload; i++) tick(state, 0.1);
  assert.ok(bot.payload);
  const itemId = bot.payload.id;
  const restored = deserialize(serialize(state));
  assert.equal(restored.bots[0].payload.id, itemId);
  assert.equal(restored.bots[0].task, null);
  run(restored, 20);
  assert.equal(restored.stats.carried, 1);
  assert.equal(restored.entities.find((e) => e.id === coder.id).item.id, itemId);
  assert.equal(restored.bots[0].payload, null);
  assert.doesNotThrow(() => deserialize(serialize(restored)));
});

test('malformed saves fail validation rather than corrupting the factory', () => {
  for (const mutate of [
    (s) => {
      s.version = 2;
    },
    (s) => {
      s.credits = -1;
    },
    (s) => {
      s.entities[0].x = 99;
    },
    (s) => {
      s.entities[0].type = 'toString';
    },
    (s) => {
      s.entities[1].id = s.entities[0].id;
    },
    (s) => {
      s.entities[1].x = s.entities[0].x;
      s.entities[1].y = s.entities[0].y;
    },
    (s) => {
      s.tech = ['made-up'];
    },
    (s) => {
      s.entities[0].item = { id: s.nextId++, stage: 'tested', bug: false, conflict: false };
    },
  ]) {
    const state = newGame();
    mutate(state);
    assert.throws(() => deserialize(serialize(state)), /invalid|unsupported/);
  }
  assert.throws(() => deserialize('{broken'), /valid JSON/);
  assert.throws(() => tick(newGame(), 1), /Simulation steps/);
});

test('starter saves remain valid at each production stage', () => {
  const state = newGame();
  for (let i = 0; i < 600; i++) {
    tick(state, 0.1);
    assert.doesNotThrow(() => deserialize(serialize(state)));
  }
});
