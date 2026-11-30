import assert from 'node:assert/strict'
import test from 'node:test'
import {
  extractActiveProbes,
  extractHistoryProbeSeries,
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
