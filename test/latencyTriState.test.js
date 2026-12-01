import assert from 'node:assert/strict'
import test from 'node:test'
import {
  computeCarrierWindowSummary,
  extractActiveProbes,
  extractHistoryProbeSeries,
  getLatencyBarClass,
  getLatencyToneClass,
  normalizeProbeValue
} from '../src/utils/latencyTriState.js'

test('normalizeProbeValue distinguishes false (disabled), null (timeout), and 0 (valid)', () => {
  assert.deepEqual(normalizeProbeValue(false), { state: 'disabled', value: null })
  assert.deepEqual(normalizeProbeValue('false'), { state: 'disabled', value: null })
  assert.deepEqual(normalizeProbeValue(undefined), { state: 'disabled', value: null })
  assert.deepEqual(normalizeProbeValue(null), { state: 'timeout', value: null })
  assert.deepEqual(normalizeProbeValue(0), { state: 'ok', value: 0 })
  assert.deepEqual(normalizeProbeValue(23.5), { state: 'ok', value: 23.5 })
})

test('extractActiveProbes hides false, keeps null timeout, keeps 0, and applies custom names', () => {
  const server = {
    ping_ct: 28,
    loss_ct: 0, // 0% is valid!
    ping_cu: null, // timeout must be preserved!
    loss_cu: 100,
    ping_cm: false, // disabled must be omitted!
    loss_cm: false,
    ping_node_1: 12,
    loss_node_1: 0
  }
  const probes = extractActiveProbes(server, {
    custom_ct_name: 'CN2 GIA',
    custom_cu_name: '9929',
    node_1_name: 'Tokyo'
  })

  assert.deepEqual(probes.map(p => p.key), ['ct', 'cu', 'node_1'])
  assert.equal(probes[0].label, 'CN2 GIA')
  assert.deepEqual(probes[0].loss, { state: 'ok', value: 0 })
  assert.equal(probes[1].label, '9929')
  assert.deepEqual(probes[1].ping, { state: 'timeout', value: null })
  assert.equal(probes[2].label, 'Tokyo')
})

test('extractHistoryProbeSeries keeps timeout-only probes in chart legend and drops disabled ones', () => {
  const rows = [
    { timestamp: 1000, ping_ct: 20, loss_ct: 0, ping_cu: null, loss_cu: null, ping_cm: false, loss_cm: false },
    { timestamp: 2000, ping_ct: 25, loss_ct: 0, ping_cu: null, loss_cu: null, ping_cm: false, loss_cm: false }
  ]
  const series = extractHistoryProbeSeries(rows, { custom_ct_name: '电信', custom_cu_name: '联通' })
  assert.deepEqual(series.map(s => s.key), ['ct', 'cu'])
  assert.equal(series[0].avgPing, 22.5)
  assert.equal(series[0].avgLoss, 0)
  assert.equal(series[1].avgPing, null)
  assert.equal(series[1].timeoutCount, 2)
})

test('Latency color ladder uses green -> lime -> yellow -> orange and reserves red strictly for timeout', () => {
  // Reachable latencies: emerald -> lime -> yellow -> orange (NEVER red/rose)
  assert.match(getLatencyToneClass({ state: 'ok', value: 14 }), /emerald/)
  assert.match(getLatencyBarClass({ state: 'ok', value: 50 }), /emerald/)

  assert.match(getLatencyToneClass({ state: 'ok', value: 78 }), /lime/)
  assert.match(getLatencyBarClass({ state: 'ok', value: 100 }), /lime/)

  assert.match(getLatencyToneClass({ state: 'ok', value: 131 }), /yellow/)
  assert.match(getLatencyBarClass({ state: 'ok', value: 160 }), /yellow/)

  assert.match(getLatencyToneClass({ state: 'ok', value: 166 }), /orange/)
  assert.match(getLatencyToneClass({ state: 'ok', value: 242 }), /orange/)
  assert.match(getLatencyToneClass({ state: 'ok', value: 999 }), /orange/)
  assert.match(getLatencyBarClass({ state: 'ok', value: 242 }), /orange/)
  assert.doesNotMatch(getLatencyToneClass({ state: 'ok', value: 500 }), /rose|red/)
  assert.doesNotMatch(getLatencyBarClass({ state: 'ok', value: 500 }), /rose|red/)

  // Timeout ONLY -> rose/red
  assert.match(getLatencyToneClass({ state: 'timeout', value: null }), /rose/)
  assert.match(getLatencyBarClass({ state: 'timeout', value: null }), /rose/)
})

test('computeCarrierWindowSummary filters 30m / 1h / 2h sub-windows client-side and respects tri-state', () => {
  const now = 1_700_000_000_000
  const server = {
    ping_ct: 20,
    loss_ct: 0,
    ping_cu: null,
    loss_cu: 100,
    ping_cm: false,
    loss_cm: false,
    ping: [
      { ts: now - 100 * 60_000, ct: 100, cu: null, cm: false }, // 100m ago (only in 2h)
      { ts: now - 45 * 60_000, ct: 60, cu: null, cm: false },   // 45m ago (in 1h & 2h)
      { ts: now - 10 * 60_000, ct: 30, cu: null, cm: false }    // 10m ago (in 30m, 1h, 2h)
    ],
    loss: [
      { ts: now - 100 * 60_000, ct: 6, cu: 100, cm: false },
      { ts: now - 45 * 60_000, ct: 3, cu: 100, cm: false },
      { ts: now - 10 * 60_000, ct: 0, cu: 100, cm: false }
    ]
  }

  const ctNow = computeCarrierWindowSummary(server, 'ct', 'now', now)
  assert.equal(ctNow.active, true)
  assert.equal(ctNow.headline.value, 20)
  assert.equal(ctNow.bars.length, 3)

  const ct30m = computeCarrierWindowSummary(server, 'ct', '30m', now)
  assert.equal(ct30m.headline.value, 30)
  assert.equal(ct30m.bars.length, 1)
  assert.equal(ct30m.loss.value, 0)

  const ct1h = computeCarrierWindowSummary(server, 'ct', '1h', now)
  assert.equal(ct1h.headline.value, 45) // avg(60, 30)
  assert.equal(ct1h.bars.length, 2)

  const ct2h = computeCarrierWindowSummary(server, 'ct', '2h', now)
  assert.ok(Math.abs(ct2h.headline.value - (190 / 3)) < 0.01)
  assert.equal(ct2h.bars.length, 3)

  // Timeout carrier stays active & timeout
  const cu30m = computeCarrierWindowSummary(server, 'cu', '30m', now)
  assert.equal(cu30m.active, true)
  assert.equal(cu30m.headline.state, 'timeout')

  // Disabled carrier stays inactive (pure blank!)
  const cm2h = computeCarrierWindowSummary(server, 'cm', '2h', now)
  assert.equal(cm2h.active, false)

  // Live carrier with all-disabled history does not emit ghost muted bars
  const cmLiveOnly = computeCarrierWindowSummary({ ...server, ping_cm: 69, loss_cm: 0 }, 'cm', 'now', now)
  assert.equal(cmLiveOnly.active, true)
  assert.equal(cmLiveOnly.headline.value, 69)
  assert.equal(cmLiveOnly.bars.length, 0)
})
