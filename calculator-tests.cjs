'use strict';

// Run from the site root with node calculator-tests.cjs [path/to/index.html].
// Exercise the shipped calculator, with no browser, network or third-party modules.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const filename = process.argv[2] || 'index.html';
const html = fs.readFileSync(filename, 'utf8');
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
  .filter(([, attrs, code]) => !/\bsrc\s*=/i.test(attrs) && /\bmodule\.exports\s*=/.test(code));
assert.equal(scripts.length, 1, 'Expected exactly one inline calculator script exporting module.exports');
const context = vm.createContext(Object.create(null), {
  codeGeneration: { strings: false, wasm: false },
  microtaskMode: 'afterEvaluate',
});
const { catalog, estimate, assess, tier } = vm.runInContext(
  'var module = { exports: {} };\n' + scripts[0][2] + '\n;module.exports;',
  context, { timeout: 3000, filename }
);

const GiB = 2 ** 30;
const settings = Object.freeze({ q: 'q4', ctx: 4096, kv: 2, parallel: 1, margin: 0.15 });
const hardware = Object.freeze({ type: 'dedicated', ram: 32, os: 4, vram: 16, gpu: 1, disk: null });
function find(repo) {
  const model = catalog.find(m => m.repo === repo);
  assert.ok(model, 'Missing model ' + repo);
  return model;
}
function near(actual, expected, field = '') {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected)),
    field + ' expected ' + expected + ', received ' + actual);
}
function fit(estimate, overrides, label, pass, kind) {
  const result = assess(estimate, { ...hardware, ...overrides });
  assert.equal(result.label, label);
  assert.equal(result.pass, pass, label);
  if (kind) assert.equal(result.kind, kind, label);
}

const qwen = find('Qwen/Qwen3-8B');
const base = estimate(qwen, settings);

test('The original catalog and six additional text checkpoints have unique identities and expected architecture', () => {
  // Repository, layers, KV heads, head width, native or unscaled context length.
  const architectures = [
    ['Qwen/Qwen3-0.6B', 28, 8, 128, 32768],
    ['Qwen/Qwen3-1.7B', 28, 8, 128, 32768],
    ['microsoft/Phi-4-mini-instruct', 32, 8, 128, 131072],
    ['Qwen/Qwen3-4B', 36, 8, 128, 32768],
    ['mistralai/Mistral-7B-Instruct-v0.3', 32, 8, 128, 32768],
    ['deepseek-ai/DeepSeek-R1-Distill-Qwen-7B', 28, 4, 128, 131072],
    ['Qwen/Qwen3-8B', 36, 8, 128, 32768],
    ['microsoft/phi-4', 40, 10, 128, 16384],
    ['Qwen/Qwen3-14B', 40, 8, 128, 32768],
    ['Qwen/Qwen3-30B-A3B', 48, 4, 128, 32768],
    ['Qwen/Qwen3-32B', 64, 8, 128, 32768],
    ['meta-llama/Llama-3.3-70B-Instruct', 80, 8, 128, 131072],
    ['meta-llama/Llama-3.2-1B-Instruct', 16, 8, 64, 131072],
    ['meta-llama/Llama-3.2-3B-Instruct', 28, 8, 128, 131072],
    ['meta-llama/Llama-3.1-8B-Instruct', 32, 8, 128, 131072],
    ['Qwen/Qwen2.5-Coder-7B-Instruct', 28, 4, 128, 32768],
    ['Qwen/Qwen2.5-Coder-14B-Instruct', 48, 8, 128, 32768],
    ['deepseek-ai/DeepSeek-R1-Distill-Qwen-14B', 48, 8, 128, 131072],
  ];
  assert.equal(new Set(catalog.map(m => m.n)).size, catalog.length, 'Duplicate display name');
  assert.equal(new Set(catalog.map(m => m.repo)).size, catalog.length, 'Duplicate repository');
  for (const [repo, ...expected] of architectures) {
    const m = find(repo);
    assert.deepEqual([m.l, m.h, m.d, m.c], expected, repo);
    assert.ok(Number.isFinite(m.p) && m.p > 0, repo);
  }
});

test('Qwen3 8B cache scales with context, sessions and element width independently of weights', () => {
  near(base.kv, 0.5625);
  for (const [change, multiplier] of [
    [{ ctx: 8192 }, 2], [{ parallel: 2 }, 2], [{ kv: 1.07 }, 1.07 / 2],
    [{ kv: 0.6, parallel: 4, ctx: 8192 }, 2.4],
  ]) {
    const e = estimate(qwen, { ...settings, ...change });
    near(e.kv, base.kv * multiplier);
    near(e.weights, base.weights);
    near(e.disk, base.disk);
  }
});

test('Weight precision changes model storage independently of the KV cache', () => {
  let prior = 0;
  for (const [q, bits] of [['q4', 4.9], ['q5', 5.7], ['q6', 6.56], ['q8', 8.5], ['fp16', 16]]) {
    const e = estimate(qwen, { ...settings, q });
    near(e.weights, qwen.p * 1e9 * bits / 8 / GiB, q);
    assert.ok(e.weights > prior, q);
    near(e.kv, base.kv);
    prior = e.weights;
  }
});

test('A measured file overrides quantization and converts decimal GB to binary GiB once', () => {
  for (const q of ['q4', 'fp16']) {
    const e = estimate(qwen, { ...settings, q }, 4.294967296);
    near(e.weights, 4);
    near(e.disk, 4.294967296 * 1.2 + 2);
    near(e.kv, base.kv);
  }
});

test('The custom architecture uses the supplied dimensions and fixed or proportional buffer floors', () => {
  const custom = { p: 7, l: 32, h: 8, d: 128, c: 4096 };
  const small = estimate(custom, settings, 4.294967296);
  near(small.kv, 0.5);
  near(small.low, 5);
  near(small.headroom, 0.9);
  near(small.high, 6.9);
  const large = estimate(custom, settings, 21.47483648);
  near(large.weights, 20);
  near(large.low, 21.5);
  near(large.high, 22.9 * 1.15);
  assert.equal(small.contextOK, true);
  assert.equal(estimate(custom, { ...settings, ctx: 4097 }).contextOK, false);
});

test('MoE weight estimates include inactive experts', () => {
  const moe = find('Qwen/Qwen3-30B-A3B');
  const e = estimate(moe, settings);
  assert.ok(e.weights > 15);
  near(e.weights, moe.p * 1e9 * 4.9 / 8 / GiB);
});

test('Every checkpoint accepts its own context cap and rejects a one-token overrun', () => {
  for (const m of catalog) {
    assert.equal(estimate(m, { ...settings, ctx: m.c }).contextOK, true, m.n);
    assert.equal(estimate(m, { ...settings, ctx: m.c + 1 }).contextOK, false, m.n);
  }
  const over = estimate(qwen, { ...settings, ctx: 65536 });
  fit(over, {}, 'Context exceeds cap', false, 'bad');
  fit(over, { disk: 0, vram: 0 }, 'Context exceeds cap', false, 'bad');
});

test('Larger planning margins raise only the high estimate and headroom, across the catalog', () => {
  for (const m of catalog) {
    for (const q of ['q4', 'fp16']) {
      for (const ctx of [2048, m.c]) {
        const s = { ...settings, q, ctx, parallel: 16 };
        const a = estimate(m, { ...s, margin: 0.10 });
        const b = estimate(m, { ...s, margin: 0.25 });
        for (const field of ['weights', 'kv', 'low', 'disk']) near(a[field], b[field], m.n);
        assert.ok(a.low > 0 && a.low < a.high && a.high < b.high, m.n);
        near(a.high / 1.1, b.high / 1.25, m.n);
        near(b.high - a.high, b.headroom - a.headroom, m.n);
      }
    }
  }
});

test('Original GPU, fallback, unified and CPU scenarios return the expected verdicts', () => {
  fit(base, {}, 'GPU memory fit', true, 'good');
  fit(base, { vram: 2 }, 'RAM fit · CPU/offload', true);
  fit(base, { type: 'unified', vram: 0, gpu: 0 }, 'Unified memory fit', true, 'good');
  fit(base, { type: 'cpu', vram: 0, gpu: 0 }, 'CPU memory fit', true, 'good');
  fit(base, { type: 'cpu', ram: 6, vram: 0, gpu: 0 }, 'Memory shortfall', false, 'bad');
});

// Exactly representable test limits keep boundary checks independent of decimal rounding.
const example = Object.freeze({ weights: 4, low: 6, high: 8, disk: 8, contextOK: true });

test('GPU fit is inclusive at each boundary and subtracts reserved VRAM and host RAM', () => {
  fit(example, { vram: 9 }, 'GPU memory fit', true, 'good');
  fit(example, { vram: 9, gpu: 1.5 }, 'GPU fit may be tight', true, 'tight');
  fit(example, { vram: 7 }, 'GPU fit may be tight', true, 'tight');
  fit(example, { vram: 6.5 }, 'RAM fit · CPU/offload', true);
  fit(example, { ram: 6 }, 'GPU memory fit', true, 'good');
  fit(example, { ram: 6, os: 4.5 }, 'Host RAM too tight', false, 'bad');
});

test('CPU and unified modes use memory once, ignoring any stale GPU values', () => {
  for (const [type, name] of [['cpu', 'CPU'], ['unified', 'Unified']]) {
    fit(example, { type, ram: 12 }, name + ' memory fit', true, 'good');
    fit(example, { type, ram: 12, os: 4.5 }, name + ' fit may be tight', true, 'tight');
    fit(example, { type, ram: 10 }, name + ' fit may be tight', true, 'tight');
    fit(example, { type, ram: 9 }, 'Memory shortfall', false, 'bad');
  }
});

test('Dedicated RAM fallback must fit in RAM alone and split-only offload is unverified', () => {
  fit(example, { vram: 4, ram: 10 }, 'CPU fit may be tight', true, 'tight');
  fit(example, { vram: 4, ram: 7 }, 'Split offload unverified', false);
  fit(example, { vram: 4, ram: 7, gpu: 1.5 }, 'Memory shortfall', false, 'bad');
});

test('Disk checks distinguish file size, planning space and omitted input without overriding failed memory', () => {
  fit(base, { disk: 1 }, 'Insufficient storage', false, 'bad');
  fit(example, { disk: 0 }, 'Insufficient storage', false, 'bad');
  fit(example, { disk: 4.294967295 }, 'Insufficient storage', false, 'bad');
  fit(example, { disk: 4.294967296 }, 'GPU memory fit · disk tight', true, 'tight');
  fit(example, { disk: 7.99 }, 'GPU memory fit · disk tight', true, 'tight');
  fit(example, { disk: 8 }, 'GPU memory fit', true, 'good');
  fit(example, { disk: null }, 'GPU memory fit', true, 'good');
  fit(example, { type: 'cpu', ram: 6, disk: 5 }, 'Memory shortfall', false, 'bad');
});

test('Hardware targets round up to an available tier or a multiple of 16 above the list', () => {
  const tiers = [8, 12, 16];
  for (const [need, target] of [[1, 8], [8, 8], [9, 12], [12, 12], [12.01, 16], [16, 16],
    [16.01, 32], [32, 32], [32.01, 48]]) {
    assert.equal(tier(need, tiers), target, String(need));
  }
});
