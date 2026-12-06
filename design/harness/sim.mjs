#!/usr/bin/env node
// Marrow Road M1 harness.
// Mirrors OpenGame's GameRuntime load path plus the simulate/validate smoke loops from
// OpenGame's game-projects.ts against ../../logic.js:
// parse-free source checks, a null-prototype vm context with no clock or random source,
// a seeded ctx.random, and a 50 ms timeout on every runtime call.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME_DIR = path.resolve(HERE, '../..');
const LOGIC_PATH = path.join(GAME_DIR, 'logic.js');
const WEAK_PATH = path.join(HERE, 'weak-route.json');

const MAX_TICKS = 10000;
const CALL_TIMEOUT_MS = 50;
// selfTest simulates a whole game internally; the browser budget is 1.5 s, not 50 ms.
const SELF_TEST_TIMEOUT_MS = 60000;
const VIEW_LIMIT = 1024 * 1024;
const SUMMARY_LIMIT = 32 * 1024;
const MAX_STEPS = 1000;
const MAX_ACTIONS_PER_TICK = 16;
const MAX_APPLICATIONS = 100000;
const ACTION_LIMIT = 8192;
const SAMPLE_COUNT = 50;
const PLAYER = 'player-1';
const CONTRACT_CHECKS = ['roadBound', 'blockedStops', 'coinsNonNegative', 'huskSameSpot', 'screenCap'];
const CALL_ORDER = ['load', 'meta', 'probe', 'setup', 'tick', 'validateAction', 'applyAction', 'isGameOver', 'summarize', 'viewFor', 'referenceRoute', 'weakRoute', 'selfTest'];

// ---------------------------------------------------------------- timing stats
const stats = new Map();
const slow = [];

function record(kind, ms, gated, label) {
  const entry = stats.get(kind) ?? { max: 0, total: 0, count: 0 };
  entry.max = Math.max(entry.max, ms);
  entry.total += ms;
  entry.count += 1;
  stats.set(kind, entry);
  if (gated && ms >= CALL_TIMEOUT_MS && !slow.some((line) => line.startsWith(`${kind} `))) {
    slow.push(`${kind} took ${ms.toFixed(1)} ms (${label})`);
  }
}

// ---------------------------------------------------------------- source prep
// Strip comments and string/template literals so the parse-free policy scan cannot
// trip on prose (the starter logic.js mentions Math.random in a comment).
function stripCommentsAndStrings(source) {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    const d = source[i + 1];
    if (c === '/' && d === '/') {
      i += 2;
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }
    if (c === '/' && d === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      const quote = c;
      i += 1;
      while (i < source.length) {
        if (source[i] === '\\') { i += 2; continue; }
        if (source[i] === quote) { i += 1; break; }
        i += 1;
      }
      out += ' ';
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

function prepare(source) {
  const code = stripCommentsAndStrings(source);
  const problems = [];
  if (/\bMath\s*\.\s*random\b/.test(code)) problems.push('Math.random');
  if (/\bDate\s*\.\s*now\b/.test(code)) problems.push('Date.now');
  if (/(^|[\n;{}])\s*import\s+[\w{*]/.test(code) || /\bimport\s*\(/.test(code)) problems.push('import');
  if (/\brequire\s*\(/.test(code)) problems.push('require(');
  if (/^\s*export\s+default\b/m.test(code)) problems.push('default export');
  if (problems.length > 0) throw new Error(`logic.js cannot use ${problems.join(', ')}`);
  const body = source
    .replace(/^[ \t]*export\s*\{[^}]*\}[ \t]*;?[ \t]*$/gm, '')
    .replace(/^[ \t]*export\s+/gm, '');
  return { body };
}

// ---------------------------------------------------------------- runtime mirror
class LogicRuntime {
  constructor(body, seedString, label) {
    this.label = label;
    this.viewBytes = 0;
    this.summaryBytes = 0;
    this.context = vm.createContext(Object.create(null), {
      codeGeneration: { strings: false, wasm: false },
      microtaskMode: 'afterEvaluate',
    });
    const hash = createHash('sha256').update(seedString).digest().readUInt32LE(0);
    const prelude = `"use strict";Math.random=undefined;globalThis.Date=undefined;let seed=${hash};const ctx={tick:0,now:0,random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}};let state;`;
    const footer = `\nif([setup,validateAction,applyAction,isGameOver,viewFor].some(f=>typeof f!=='function'))throw Error('Invalid logic functions');`;
    this.call('load', `${prelude}${body}${footer}`);
    this.meta = JSON.parse(this.call('meta', 'JSON.stringify(meta)'));
    const m = this.meta;
    if (!Number.isInteger(m.minPlayers) || !Number.isInteger(m.maxPlayers) || m.minPlayers < 1 || m.maxPlayers < m.minPlayers || m.maxPlayers > 32) {
      throw new Error(`invalid player limits in meta: ${JSON.stringify(m)}`);
    }
    if (m.tickRate === undefined) m.tickRate = 20;
    if (!Number.isFinite(m.tickRate) || m.tickRate < 1 || m.tickRate > 60) throw new Error(`tickRate must be 1-60 Hz, got ${m.tickRate}`);
  }

  call(kind, code, timeout = CALL_TIMEOUT_MS) {
    const started = process.hrtime.bigint();
    try {
      return vm.runInContext(code, this.context, { timeout, filename: 'logic.js' });
    } finally {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      record(kind, ms, timeout === CALL_TIMEOUT_MS, this.label);
    }
  }

  has(name) {
    return this.call('probe', `typeof ${name}`) === 'function';
  }

  setup(players) {
    this.call('setup', `state=setup(ctx,${JSON.stringify(players)});if(state===undefined||state?.then)throw Error('setup must return synchronous state');JSON.stringify(state);`);
  }

  tick(tick) {
    const now = tick * 1000 / this.meta.tickRate;
    this.call('tick', `ctx.tick=${tick};ctx.now=${now};if(meta.serverTick===true)state=applyAction(state,null,{type:'tick'},ctx);`);
  }

  validate(action, player = PLAYER) {
    const json = JSON.stringify(action);
    return this.call('validateAction', `(()=>{const action=JSON.parse(${JSON.stringify(json)});const valid=validateAction(state,${JSON.stringify(player)},action,ctx);if(typeof valid!=='boolean')throw Error('validateAction must return boolean');return valid;})()`);
  }

  apply(action, player = PLAYER) {
    const json = JSON.stringify(action);
    this.call('applyAction', `{const action=JSON.parse(${JSON.stringify(json)});state=applyAction(state,${JSON.stringify(player)},action,ctx);if(state===undefined||state?.then)throw Error('applyAction must return synchronous state');JSON.stringify(state);}`);
  }

  over() {
    const result = JSON.parse(this.call('isGameOver', 'JSON.stringify(isGameOver(state,ctx))'));
    if (typeof result?.over !== 'boolean' || (result.winners !== undefined && (!Array.isArray(result.winners) || result.winners.some((id) => typeof id !== 'string')))) {
      throw new Error('isGameOver must return { over: boolean, winners?: string[] }');
    }
    return { over: result.over, winners: result.winners ?? [] };
  }

  summary() {
    const json = this.call('summarize', `JSON.stringify(typeof summarize==='function'?summarize(JSON.parse(JSON.stringify(state))):viewFor(state,${JSON.stringify(PLAYER)},ctx))`);
    if (typeof json !== 'string' || json.length > SUMMARY_LIMIT) throw new Error(`simulation summary must be JSON under 32 KiB (got ${typeof json === 'string' ? json.length : typeof json})`);
    this.summaryBytes = json.length;
    return JSON.parse(json);
  }

  view(player = PLAYER) {
    const json = this.call('viewFor', `(()=>{const view=viewFor(state,${JSON.stringify(player)},ctx);if(view?.then)throw Error('viewFor must return synchronous JSON');return JSON.stringify(view);})()`);
    if (typeof json !== 'string' || json.length > VIEW_LIMIT) throw new Error(`viewFor must return JSON under 1 MiB (got ${typeof json === 'string' ? json.length : typeof json})`);
    this.viewBytes = json.length;
    return JSON.parse(json);
  }

  referenceRoute(index) {
    if (!this.has('referenceRoute')) throw new Error('logic.js does not export referenceRoute(playerIndex)');
    const json = this.call('referenceRoute', `JSON.stringify(referenceRoute(${index}))`);
    if (typeof json !== 'string' || json.length > VIEW_LIMIT) throw new Error('referenceRoute must return a JSON route under 1 MiB');
    return JSON.parse(json);
  }

  weakRoute() {
    if (!this.has('weakRoute')) throw new Error('logic.js does not export weakRoute()');
    const json = this.call('weakRoute', 'JSON.stringify(weakRoute())');
    if (typeof json !== 'string' || json.length > VIEW_LIMIT) throw new Error('weakRoute must return a JSON route under 1 MiB');
    return JSON.parse(json);
  }

  selfTest() {
    if (!this.has('selfTest')) return { exported: false };
    return JSON.parse(this.call('selfTest', `(()=>{const result=selfTest();if(result?.then)throw Error('selfTest must return synchronous results');return JSON.stringify(result);})()`, SELF_TEST_TIMEOUT_MS));
  }
}

// ---------------------------------------------------------------- route validation
// Mirrors validateSimulationRoute in game-projects.ts.
function validateRoute(value, name) {
  if (!Array.isArray(value)) throw new Error(`${name} route must be an array`);
  if (value.length > MAX_STEPS) throw new Error(`${name} route has ${value.length} steps (max ${MAX_STEPS})`);
  value.forEach((step, i) => {
    if (!step || !Number.isInteger(step.fromTick) || !Number.isInteger(step.toTick) || step.fromTick < 1 || step.toTick < step.fromTick || step.toTick > MAX_TICKS) {
      throw new Error(`${name} step ${i}: ticks must be inclusive integers within 1-${MAX_TICKS}`);
    }
    if (!step.action || typeof step.action !== 'object' || Array.isArray(step.action)) throw new Error(`${name} step ${i}: action must be a JSON object`);
    const json = JSON.stringify(step.action);
    if (!json || json.length > ACTION_LIMIT) throw new Error(`${name} step ${i}: action serializes over 8 KiB`);
  });
  const edges = new Map();
  for (const step of value) {
    edges.set(step.fromTick, (edges.get(step.fromTick) ?? 0) + 1);
    edges.set(step.toTick + 1, (edges.get(step.toTick + 1) ?? 0) - 1);
  }
  let active = 0;
  for (const [, delta] of [...edges].sort((a, b) => a[0] - b[0])) {
    active += delta;
    if (active > MAX_ACTIONS_PER_TICK) throw new Error(`${name} route schedules more than ${MAX_ACTIONS_PER_TICK} actions on one tick`);
  }
  return value;
}

// Mirrors the real simulate's scripted-input budget: sum of covered ticks per step.
function applicationCount(route, maxTicks = MAX_TICKS) {
  return route.reduce((total, step) => total + Math.max(0, Math.min(maxTicks, step.toTick) - step.fromTick + 1), 0);
}

// ---------------------------------------------------------------- simulate mirror
function simulate(runtime, route, options = {}) {
  const maxTicks = options.maxTicks ?? MAX_TICKS;
  const sampleEvery = Math.max(1, Math.ceil(maxTicks / SAMPLE_COUNT));
  runtime.setup([PLAYER]);
  let over = { over: false, winners: [] };
  let summary = null;
  let sampledTick = -1;
  let tick = 0;
  for (tick = 1; tick <= maxTicks; tick += 1) {
    try {
      runtime.tick(tick);
      for (const step of route) {
        if (tick < step.fromTick || tick > step.toTick) continue;
        if (runtime.validate(step.action) === true) runtime.apply(step.action);
      }
      over = runtime.over();
      if (tick % sampleEvery === 0 || over.over) {
        summary = runtime.summary();
        sampledTick = tick;
      }
    } catch (error) {
      throw new Error(`tick ${tick}: ${error.message}`);
    }
    if (over.over) break;
  }
  const finalTick = Math.min(tick, maxTicks);
  if (!summary || sampledTick !== finalTick) summary = runtime.summary();
  return { over: over.over, winners: over.winners, tick: finalTick, summary };
}

// Mirrors the validate() smoke: seed 'validation', 50 ticks from tick 0, noop + viewFor.
function smoke(runtime) {
  const players = Array.from({ length: Math.max(1, runtime.meta.minPlayers) }, (_, i) => `player-${i + 1}`);
  runtime.setup(players);
  let over = { over: false, winners: [] };
  let viewMax = 0;
  let summaryMax = 0;
  let ticks = 0;
  for (let tick = 0; tick < 50; tick += 1) {
    runtime.tick(tick);
    for (const player of players) {
      if (runtime.validate({ type: 'noop' }, player) === true) runtime.apply({ type: 'noop' }, player);
      runtime.view(player);
      viewMax = Math.max(viewMax, runtime.viewBytes);
    }
    runtime.summary();
    summaryMax = Math.max(summaryMax, runtime.summaryBytes);
    over = runtime.over();
    ticks = tick + 1;
    if (over.over) break;
  }
  return { pass: true, viewMax, summaryMax, ticks, over };
}

// ---------------------------------------------------------------- output helpers
function fmt(value) {
  return value === undefined || value === null || value === '' ? '-' : String(value);
}

function rangeOf(values) {
  const nums = values.filter(Number.isFinite);
  if (nums.length === 0) return '-';
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  return min === max ? String(min) : `${min}..${max}`;
}

function printTable(headers, rows) {
  const widths = headers.map((header, i) => Math.max(header.length, ...rows.map((row) => fmt(row[i]).length)));
  const format = (cells) => cells.map((cell, i) => fmt(cell).padEnd(widths[i])).join('  ').trimEnd();
  console.log(format(headers));
  for (const row of rows) console.log(format(row));
}

function routeRow(name, meta, result) {
  if (!meta) return [name, '-', '-', '-', '-', '-', '-', '-', 'missing'];
  const note = `${meta.steps} steps / ${meta.applications} app`;
  if (!meta.accepted) return [name, '-', '-', '-', '-', '-', '-', '-', `${note} / rejected`];
  if (!result || result.error) return [name, 'ERR', '-', '-', '-', '-', '-', '-', `${note} / error`];
  const s = result.summary ?? {};
  return [name, result.over ? 'yes' : 'no', result.winners.join(',') || '-', result.tick, fmt(s.wave), fmt(s.lives), fmt(s.coins), fmt(s.maxAlive), note];
}

function collectSpread(seedRows, name) {
  const runs = seedRows.map((row) => row.outcomes[name]).filter(Boolean);
  const ok = runs.filter((run) => !run.error);
  const wins = ok.filter((run) => run.over && run.winners.length > 0).length;
  const losses = ok.filter((run) => run.over && run.winners.length === 0).length;
  const errors = runs.length - ok.length;
  return {
    runs: runs.length,
    wins,
    losses,
    other: ok.length - wins - losses + errors,
    waves: ok.map((run) => Number(run.summary?.wave)),
    ticks: ok.map((run) => run.tick),
    lives: ok.map((run) => Number(run.summary?.lives)),
  };
}

function runSeeds(body, routes, count) {
  const rows = [];
  for (let i = 1; i <= count; i += 1) {
    const seed = `game-simulation-seed-${i}`;
    const outcomes = {};
    for (const name of ['reference', 'weak', 'idle']) {
      if (!routes[name]) continue;
      try {
        outcomes[name] = simulate(new LogicRuntime(body, seed, `${seed}:${name}`), routes[name]);
      } catch (error) {
        outcomes[name] = { error: error.message };
      }
    }
    rows.push({ seed, outcomes });
    const bits = ['reference', 'weak', 'idle'].map((name) => {
      const result = outcomes[name];
      if (!result) return `${name} skipped`;
      if (result.error) return `${name} ERROR`;
      const verdict = result.over ? (result.winners.length > 0 ? 'win' : 'loss') : 'open';
      return `${name} ${verdict}@t${result.tick} w${fmt(result.summary?.wave)}`;
    });
    console.log(`  ${seed}: ${bits.join(' | ')}`);
  }
  return rows;
}

// ---------------------------------------------------------------- main
function main(argv) {
  let seeds = 0;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--seeds') {
      seeds = Number(argv[i + 1]);
      i += 1;
      if (!Number.isInteger(seeds) || seeds < 1 || seeds > 50) {
        console.error('--seeds needs an integer 1-50');
        return 2;
      }
    } else if (arg === '--help' || arg === '-h') {
      console.log('usage: node design/harness/sim.mjs [--seeds N]');
      return 0;
    } else {
      console.error(`unknown argument: ${arg}`);
      return 2;
    }
  }

  let source;
  try {
    source = readFileSync(LOGIC_PATH, 'utf8');
  } catch (error) {
    console.error(`cannot read ${LOGIC_PATH}: ${error.message}`);
    return 1;
  }
  let body;
  try {
    body = prepare(source).body;
  } catch (error) {
    console.error(`logic.js rejected: ${error.message}`);
    return 1;
  }

  console.log('Marrow Road - determinism harness');
  console.log(`logic.js: ${LOGIC_PATH} (${source.split('\n').length} lines, ${source.length} chars)`);
  console.log(`seed: game-simulation | maxTicks ${MAX_TICKS} | per-call timeout ${CALL_TIMEOUT_MS} ms\n`);

  let routeReader;
  try {
    routeReader = new LogicRuntime(body, 'game-simulation', 'routes');
  } catch (error) {
    console.error(`runtime load failed: ${error.message}`);
    return 1;
  }

  const routes = { idle: [] };
  const routeSteps = {};
  const routeMeta = { reference: null, weak: null, idle: { steps: 0, applications: 0, accepted: true } };
  const routeErrors = {};
  const registerRoute = (name, value) => {
    const steps = validateRoute(value, name);
    const applications = applicationCount(steps);
    const accepted = applications <= MAX_APPLICATIONS;
    routeSteps[name] = steps;
    routeMeta[name] = { steps: steps.length, applications, accepted };
    if (accepted) {
      routes[name] = steps;
    } else {
      routeErrors[name] = `${name} route schedules ${applications} scripted input applications (limit ${MAX_APPLICATIONS}); the real simulate rejects it`;
    }
  };
  try {
    registerRoute('reference', routeReader.referenceRoute(0));
  } catch (error) {
    routeErrors.reference = error.message;
  }
  try {
    registerRoute('weak', routeReader.weakRoute());
  } catch (error) {
    routeErrors.weak = error.message;
  }

  let weakWritten = false;
  if (routeSteps.weak) {
    try {
      writeFileSync(WEAK_PATH, `${JSON.stringify(routeSteps.weak, null, 2)}\n`);
      weakWritten = true;
    } catch (error) {
      routeErrors.weakWrite = `cannot write weak-route.json: ${error.message}`;
    }
  }

  const results = {};
  for (const name of ['reference', 'weak', 'idle']) {
    if (!routes[name]) {
      results[name] = { error: routeErrors[name] ?? 'route missing' };
      continue;
    }
    try {
      results[name] = simulate(new LogicRuntime(body, 'game-simulation', name), routes[name]);
    } catch (error) {
      results[name] = { error: error.message };
    }
  }

  let selfTest = null;
  let selfTestError = null;
  try {
    selfTest = new LogicRuntime(body, 'game-simulation', 'selfTest').selfTest();
    if (selfTest && selfTest.exported === false) selfTestError = 'logic.js does not export selfTest()';
  } catch (error) {
    selfTestError = error.message;
  }

  let smokeResult;
  try {
    smokeResult = smoke(new LogicRuntime(body, 'validation', 'validation'));
  } catch (error) {
    smokeResult = { pass: false, error: error.message };
  }

  let seedRows = [];
  if (seeds > 0) {
    console.log(`seed spread (${seeds} extra seeds):`);
    seedRows = runSeeds(body, routes, seeds);
    console.log('');
  }

  console.log('routes (seed game-simulation):');
  printTable(
    ['route', 'over', 'winners', 'tick', 'wave', 'lives', 'coins', 'maxAlive', 'note'],
    ['reference', 'weak', 'idle'].map((name) => routeRow(name, routeMeta[name], results[name])),
  );
  const routeIssues = Object.entries(routeErrors);
  if (routeIssues.length > 0) {
    console.log('\nroute issues:');
    for (const [name, message] of routeIssues) console.log(`  ${name}: ${message}`);
  }

  console.log('\nmax ms per call kind (runtime calls cut at 50 ms; selfTest at 60 s):');
  const kinds = [...CALL_ORDER.filter((kind) => stats.has(kind)), ...[...stats.keys()].filter((kind) => !CALL_ORDER.includes(kind))];
  printTable(
    ['call', 'max ms', 'count', 'total ms'],
    kinds.map((kind) => {
      const entry = stats.get(kind);
      return [kind, entry.max.toFixed(2), entry.count, entry.total.toFixed(1)];
    }),
  );
  if (slow.length > 0) console.log(`\nover ${CALL_TIMEOUT_MS} ms: ${slow.join('; ')}`);

  console.log('\nselfTest:');
  const checks = selfTest && typeof selfTest === 'object' && selfTest.exported !== false ? selfTest : null;
  const missingChecks = checks ? CONTRACT_CHECKS.filter((name) => !(name in checks)) : CONTRACT_CHECKS;
  const selfTestPass = Boolean(checks) && missingChecks.length === 0 && Object.values(checks).every((check) => check && check.pass === true);
  if (selfTestError) {
    console.log(`  unavailable: ${selfTestError}`);
  } else if (!checks) {
    console.log('  no results returned');
  } else {
    for (const [name, check] of Object.entries(checks)) {
      const pass = Boolean(check && check.pass === true);
      console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${name}${check?.detail ? ` - ${String(check.detail).slice(0, 180)}` : ''}`);
    }
    for (const name of missingChecks) console.log(`  MISS  ${name} (required by contract.md)`);
  }

  console.log('\nsmoke (seed validation, 50 noop ticks):');
  if (smokeResult.pass) {
    console.log(`  PASS  ${smokeResult.ticks} ticks | view max ${(smokeResult.viewMax / 1024).toFixed(1)} KiB | summary max ${(smokeResult.summaryMax / 1024).toFixed(1)} KiB | over ${smokeResult.over.over}`);
  } else {
    console.log(`  FAIL  ${smokeResult.error}`);
  }

  if (seedRows.length > 0) {
    console.log('\nseed outcome spread:');
    printTable(
      ['route', 'runs', 'win', 'loss', 'other', 'wave', 'tick', 'lives'],
      ['reference', 'weak', 'idle'].map((name) => {
        const spread = collectSpread(seedRows, name);
        return [name, spread.runs, spread.wins, spread.losses, spread.other, rangeOf(spread.waves), rangeOf(spread.ticks), rangeOf(spread.lives)];
      }),
    );
  }

  console.log(`\nweak route artifact: ${weakWritten ? `${WEAK_PATH} (${routeSteps.weak.length} steps, plain JSON array${routeMeta.weak?.accepted ? '' : ', over budget'})` : 'not written'}`);

  const reference = results.reference;
  const weak = results.weak;
  const idle = results.idle;
  const gates = [
    {
      name: 'reference: over, exactly one winner, lives >= 1',
      pass: Boolean(reference && !reference.error && reference.over && reference.winners.length === 1 && Number(reference.summary?.lives) >= 1),
      detail: reference?.error ?? `over=${reference?.over} winners=[${reference?.winners ?? ''}] lives=${fmt(reference?.summary?.lives)} tick=${reference?.tick}`,
    },
    {
      name: 'weak: over, no winner, final wave 8-13',
      pass: Boolean(weak && !weak.error && weak.over && weak.winners.length === 0 && Number(weak.summary?.wave) >= 8 && Number(weak.summary?.wave) <= 13 && weakWritten),
      detail: weak?.error ?? `over=${weak?.over} winners=[${weak?.winners ?? ''}] wave=${fmt(weak?.summary?.wave)} tick=${weak?.tick}${weakWritten ? '' : ' (weak-route.json not written)'}`,
    },
    {
      name: 'idle: over, no winner, wave <= 3, tick < 2500',
      pass: Boolean(idle && !idle.error && idle.over && idle.winners.length === 0 && Number(idle.summary?.wave) <= 3 && idle.tick < 2500),
      detail: idle?.error ?? `over=${idle?.over} winners=[${idle?.winners ?? ''}] wave=${fmt(idle?.summary?.wave)} tick=${idle?.tick}`,
    },
    {
      name: `route budget: reference and weak <= ${MAX_APPLICATIONS} scripted input applications`,
      pass: (routeMeta.reference?.applications ?? 0) <= MAX_APPLICATIONS && (routeMeta.weak?.applications ?? 0) <= MAX_APPLICATIONS,
      detail: `reference ${routeMeta.reference ? routeMeta.reference.applications : 'n/a'}, weak ${routeMeta.weak ? routeMeta.weak.applications : 'n/a'} (limit ${MAX_APPLICATIONS})`,
    },
    {
      name: 'selfTest: every check passes',
      pass: selfTestPass,
      detail: selfTestError ?? (selfTestPass ? 'all checks pass' : `missing: [${missingChecks.join(', ')}]`),
    },
    {
      name: 'smoke: seed validation, 50 noop ticks, view < 1 MiB, summary < 32 KiB',
      pass: Boolean(smokeResult.pass),
      detail: smokeResult.pass ? `${smokeResult.ticks} ticks` : smokeResult.error,
    },
    {
      name: 'timing: every runtime call < 50 ms',
      pass: slow.length === 0,
      detail: slow.length === 0 ? 'no gated runtime call reached 50 ms (selfTest excluded)' : slow.join('; '),
    },
  ];

  console.log('\ngates:');
  for (const gate of gates) console.log(`  ${gate.pass ? 'PASS' : 'FAIL'}  ${gate.name}${gate.pass ? '' : ` - ${gate.detail}`}`);
  const failed = gates.filter((gate) => !gate.pass).length;
  console.log(`\nRESULT: ${failed === 0 ? 'PASS' : `FAIL (${failed} gate${failed === 1 ? '' : 's'})`}`);
  return failed === 0 ? 0 : 1;
}

process.exitCode = main(process.argv.slice(2));
