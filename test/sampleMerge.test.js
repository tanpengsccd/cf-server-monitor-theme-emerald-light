import assert from 'node:assert/strict'
import test from 'node:test'
import { appendLiveLatencyPoint, mergeServerSample } from '../src/utils/sampleMerge.js'
import { getServerIpInfo } from '../src/utils/server.js'

test('mergeServerSample performs incremental merge without wiping omitted report-level fields or join timestamp', () => {
  const original = {
    id: 'srv-1',
    name: 'HK-01',
    timestamp: 1_700_000_000_000, // server join timestamp
    created_timestamp: 1_700_000_000_000,
    reset_day: 15,
    traffic_limit: '1000',
    ram_total: 8192,
    ram_used: 2048,
    disk_total: 102400,
    disk_used: 32000,
    disk: { read_bps: 4096, write_bps: 2048, read_iops: 10, write_iops: 5, await_ms: 1.2, util: 2.5 },
    gpu_info: '[{"id":"0","name":"RTX 4090","info":25}]',
    ping_ct: 22,
    loss_ct: 0,
    cpu: 10
  }

  // High-frequency tick carrying only CPU/RAM/speed + metric timestamp
  const merged = mergeServerSample(original, {
    cpu: 35.5,
    ram_used: 3000,
    net_in_speed: 12345,
    timestamp: 1_750_000_000_000
  }, 1_750_000_000_000)

  assert.equal(merged.cpu, 35.5)
  assert.equal(merged.ram_used, 3000)
  assert.equal(merged.net_in_speed, 12345)
  // Static/report-level fields must remain intact!
  assert.equal(merged.created_timestamp, 1_700_000_000_000)
  assert.equal(merged.timestamp, 1_700_000_000_000)
  assert.equal(merged.last_updated, 1_750_000_000_000)
  assert.equal(merged.reset_day, 15)
  assert.equal(merged.disk_used, 32000)
  assert.deepEqual(merged.disk, original.disk)
  assert.equal(merged.gpu_info, original.gpu_info)
  assert.equal(merged.ping_ct, 22)
  assert.equal(merged.loss_ct, 0)

  // Tri-state null timeout update on ping_ct must be preserved
  const mergedTimeout = mergeServerSample(merged, { ping_ct: null, loss_ct: 100 }, 1_750_000_060_000)
  assert.equal(mergedTimeout.ping_ct, null)
  assert.equal(mergedTimeout.loss_ct, 100)
})

test('appendLiveLatencyPoint appends bounded points when sample contains 3-net fields', () => {
  const srv = { ping: [{ ts: 1, ct: 20 }], loss: [{ ts: 1, ct: 0 }] }
  const next = appendLiveLatencyPoint(srv, { ping_ct: null, loss_ct: 100 }, 2000, 2)
  assert.equal(next.ping.length, 2)
  assert.equal(next.ping[1].ct, null)
  assert.equal(next.loss[1].ct, 100)

  const bounded = appendLiveLatencyPoint(next, { ping_ct: 30, loss_ct: 0 }, 3000, 2)
  assert.equal(bounded.ping.length, 2)
  assert.equal(bounded.ping[0].ct, null)
  assert.equal(bounded.ping[1].ct, 30)
})

test('getServerIpInfo resolves real IPv4/IPv6 with fallback and mergeServerSample protects real IPs from WS reachability flags', () => {
  const adminServer = {
    ip_v4: '1',
    ip_v6: '1',
    ip_v4_address: '203.0.113.88',
    ip_v6_address: '2001:db8::88'
  }
  const adminInfo = getServerIpInfo(adminServer)
  assert.equal(adminInfo.hasRealIp, true)
  assert.equal(adminInfo.ipv4, '203.0.113.88')
  assert.equal(adminInfo.ipv6, '2001:db8::88')
  assert.equal(adminInfo.primaryIp, '203.0.113.88')
  assert.equal(adminInfo.stackLabel, 'v4+v6')

  const guestInfo = getServerIpInfo({ ip_v4: '1', ip_v6: '0' })
  assert.equal(guestInfo.hasRealIp, false)
  assert.equal(guestInfo.primaryIp, '')
  assert.equal(guestInfo.stackLabel, 'v4')

  const merged = mergeServerSample({ id: 's1', ip_v4: '198.51.100.7', ip_v6: '2001:db8::7' }, { ip_v4: '1', ip_v6: '1' }, 4000)
  assert.equal(merged.ip_v4, '198.51.100.7')
  assert.equal(merged.ip_v6, '2001:db8::7')
})
