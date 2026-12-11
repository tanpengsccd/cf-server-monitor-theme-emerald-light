import {
  formatAgentVersion,
  formatBytes,
  formatBytesCompact,
  formatMb,
  formatMbCompact,
  formatSpeed,
  formatSpeedCompact,
  hasValidDiskIo,
  parseGpuInfo,
  parseLoadAvg
} from './format.js'
import { extractActiveProbes } from './latencyTriState.js'
import { getOSDisplayName } from './osIcon.js'
import { computeExpireSummary, formatServerPrice, isStringFlagEnabled, parseTags } from './server.js'
import { formatDateTime, formatShortDate, formatUptime } from './time.js'
import { computeTrafficForecast, formatDaysLeft, formatEstimatedDays } from './trafficForecast.js'

/**
 * Builds the comprehensive list of symbol-coded parameter badges for Row Detail Mode.
 * Every badge carries:
 *   - key, icon (Iconify name), symbol (compact visual cue), value (concise text), tone
 *   - tooltip: { title, purpose, detail } explaining WHAT the parameter is, WHAT it is used for, and full breakdown!
 */
export function buildDetailMetricChips(server, {
  sysConfig = {},
  isLoggedIn = false,
  lang = 'zh',
  now = Date.now()
} = {}) {
  const isZh = String(lang || '').startsWith('zh')
  const chips = []

  const cpu = Number(server?.cpu) || 0
  const cores = Number(server?.cpu_cores) || 0
  const { load1, load5, load15 } = parseLoadAvg(server?.load_avg)
  const ramUsed = Number(server?.ram_used) || 0
  const ramTotal = Number(server?.ram_total) || 0
  const ramPct = ramTotal > 0 ? (ramUsed / ramTotal) * 100 : 0
  const swapUsed = Number(server?.swap_used) || 0
  const swapTotal = Number(server?.swap_total) || 0
  const swapPct = swapTotal > 0 ? (swapUsed / swapTotal) * 100 : 0
  const diskUsed = Number(server?.disk_used) || 0
  const diskTotal = Number(server?.disk_total) || 0
  const diskPct = diskTotal > 0 ? (diskUsed / diskTotal) * 100 : 0

  // 1. CPU & Cores
  chips.push({
    key: 'cpu',
    icon: 'tabler:cpu',
    value: `${cpu.toFixed(1)}%${cores ? `/${cores}C` : ''}`,
    tone: cpu >= 90 ? 'danger' : cpu >= 75 ? 'warn' : 'default',
    tooltip: {
      title: isZh ? 'CPU 占用率与核心数' : 'CPU Usage & Cores',
      purpose: isZh
        ? '反映处理器当前计算繁忙程度，持续接近 100% 说明算力受限或存在高耗进程。'
        : 'Measures active processor utilization; sustained near 100% indicates CPU saturation.',
      detail: `${cpu.toFixed(1)}%${cores ? ` · ${cores} ${isZh ? '核' : 'Cores'}` : ''}${server?.cpu_info ? `\n${server.cpu_info}` : ''}`
    }
  })

  // 2. Load Average
  const loadWarn = cores > 0 ? load1 >= cores : load1 >= 4
  const loadDanger = cores > 0 ? load1 >= cores * 1.5 : load1 >= 8
  chips.push({
    key: 'load',
    icon: 'tabler:activity',
    value: `${load1.toFixed(2)}/${load5.toFixed(2)}/${load15.toFixed(2)}`,
    tone: loadDanger ? 'danger' : loadWarn ? 'warn' : 'default',
    tooltip: {
      title: isZh ? '系统平均负载 (1 / 5 / 15 分钟)' : 'System Load Average (1 / 5 / 15m)',
      purpose: isZh
        ? '衡量等待 CPU 执行或磁盘 I/O 的进程队列平均长度；一般低于 CPU 核心数表示系统充裕。'
        : 'Average runnable and uninterruptible process queue length; ideally below CPU core count.',
      detail: `1m: ${load1.toFixed(2)} · 5m: ${load5.toFixed(2)} · 15m: ${load15.toFixed(2)}${cores ? ` (${cores}C)` : ''}`
    }
  })

  // 3. RAM
  chips.push({
    key: 'ram',
    icon: 'tabler:memory',
    value: `${ramPct.toFixed(0)}% ${formatMbCompact(ramUsed)}/${formatMbCompact(ramTotal)}`,
    tone: ramPct >= 90 ? 'danger' : ramPct >= 80 ? 'warn' : 'default',
    tooltip: {
      title: isZh ? '物理内存占用 (RAM)' : 'Physical Memory (RAM)',
      purpose: isZh
        ? '当前运行程序与系统缓存占用的物理内存；接近上限时容易触发 OOM 或频繁使用 Swap 导致卡顿。'
        : 'Active physical RAM usage; nearing capacity triggers swapping or OOM killer.',
      detail: `${formatMb(ramUsed)} / ${formatMb(ramTotal)} (${ramPct.toFixed(1)}%)`
    }
  })

  // 4. Swap
  if (swapTotal > 0 || swapUsed > 0) {
    chips.push({
      key: 'swap',
      icon: 'tabler:arrows-exchange',
      value: `${formatMbCompact(swapUsed)}/${formatMbCompact(swapTotal)}`,
      tone: swapPct >= 80 ? 'warn' : 'muted',
      tooltip: {
        title: isZh ? '虚拟交换空间 (Swap)' : 'Swap Memory',
        purpose: isZh
          ? '物理内存不足时用于临时换出冷数据的磁盘空间；长期高占用往往意味着物理内存偏紧。'
          : 'Disk-backed overflow space used when physical RAM is pressured.',
        detail: `${formatMb(swapUsed)} / ${formatMb(swapTotal)} (${swapPct.toFixed(1)}%)`
      }
    })
  }

  // 5. Disk Space
  chips.push({
    key: 'disk',
    icon: 'tabler:database',
    value: `${diskPct.toFixed(0)}% ${formatMbCompact(diskUsed)}/${formatMbCompact(diskTotal)}`,
    tone: diskPct >= 90 ? 'danger' : diskPct >= 80 ? 'warn' : 'default',
    tooltip: {
      title: isZh ? '硬盘空间占用' : 'Disk Storage Usage',
      purpose: isZh
        ? '服务器根/数据分区的已用容量与总容量；写满会导致日志、数据库和系统服务异常。'
        : 'Used vs total filesystem storage; reaching 100% can break services and writes.',
      detail: `${formatMb(diskUsed)} / ${formatMb(diskTotal)} (${diskPct.toFixed(1)}%)`
    }
  })

  // 6. Disk I/O (only when backend sends non-zero disk object)
  if (hasValidDiskIo(server?.disk)) {
    const d = server.disk
    chips.push({
      key: 'disk-io',
      icon: 'tabler:disc',
      value: `R${formatSpeedCompact(d.read_bps)} W${formatSpeedCompact(d.write_bps)}${d.util > 0 ? ` ${Number(d.util).toFixed(0)}%` : ''}`,
      tone: Number(d.util) >= 85 ? 'warn' : 'muted',
      tooltip: {
        title: isZh ? '实时磁盘 I/O 吞吐与繁忙度' : 'Disk I/O Throughput & Utilization',
        purpose: isZh
          ? '反映硬盘当前读写吞吐速率、每秒读写次数 (IOPS)、等待耗时 (await) 及设备繁忙度 (util%)，用于排查磁盘瓶颈。'
          : 'Live disk read/write throughput, IOPS, queue await latency, and device busy ratio.',
        detail: `Read: ${formatSpeed(d.read_bps)} (${Math.round(d.read_iops || 0)} IOPS)\nWrite: ${formatSpeed(d.write_bps)} (${Math.round(d.write_iops || 0)} IOPS)\nAwait: ${Number(d.await_ms || 0).toFixed(1)}ms · Util: ${Number(d.util || 0).toFixed(1)}%`
      }
    })
  }

  // 7. GPU (only when gpu_info is present)
  const gpus = parseGpuInfo(server?.gpu_info)
  if (gpus.length > 0) {
    const summary = gpus.map(g => `${g.name || `GPU${g.id ?? ''}`}${g.info != null ? ` ${Number(g.info).toFixed(0)}%` : ''}`).join(', ')
    chips.push({
      key: 'gpu',
      icon: 'tabler:device-desktop-analytics',
      value: gpus.length === 1 && gpus[0].info != null ? `GPU ${Number(gpus[0].info).toFixed(0)}%` : `GPU×${gpus.length}`,
      tone: 'accent',
      tooltip: {
        title: isZh ? 'GPU 显卡监控' : 'GPU Telemetry',
        purpose: isZh
          ? '展示节点搭载的独立显卡型号及实时核心占用率，适用于 AI 推理、视频转码等加速场景。'
          : 'Detected GPU devices and real-time compute utilization.',
        detail: summary
      }
    })
  }

  // 8. Monthly Traffic + Reset Day + Forecast (respects sysConfig.show_tf)
  if (sysConfig.show_tf !== false) {
    const fc = computeTrafficForecast(server, now)
    const calcMap = isZh
      ? { total: '双向合计', ul: '仅上行', dl: '仅下行', max: '取最大单向' }
      : { total: 'Up+Down', ul: 'Upload', dl: 'Download', max: 'Max(Up,Down)' }

    chips.push({
      key: 'traffic-quota',
      icon: 'tabler:chart-pie',
      value: fc.hasLimit
        ? `${fc.usagePercent.toFixed(0)}% 剩${formatBytesCompact(fc.remainingBytes)}`
        : `${formatBytesCompact(fc.usedBytes)}/∞`,
      tone: fc.status === 'danger' || fc.status === 'exhausted' ? 'danger' : fc.status === 'warn' ? 'warn' : 'ok',
      tooltip: {
        title: isZh ? '本周期流量占用与剩余配额' : 'Cycle Traffic Usage & Remaining Quota',
        purpose: isZh
          ? '统计当前计费周期内已消耗的月度流量与剩余可用额度，帮助提前防范超流限速或额外计费。'
          : 'Tracks monthly cycle traffic consumed vs quota limit to avoid throttling or overages.',
        detail: fc.hasLimit
          ? `${isZh ? '已用' : 'Used'}: ${formatBytes(fc.usedBytes)} / ${formatBytes(fc.limitBytes)} (${fc.usagePercent.toFixed(1)}%)\n${isZh ? '剩余' : 'Remaining'}: ${formatBytes(fc.remainingBytes)}\n↑ ${formatBytes(fc.txMonthly)}  ↓ ${formatBytes(fc.rxMonthly)} (${calcMap[fc.calcType]})`
          : `${isZh ? '已用' : 'Used'}: ${formatBytes(fc.usedBytes)} (${isZh ? '不限配额' : 'Unlimited'})\n↑ ${formatBytes(fc.txMonthly)}  ↓ ${formatBytes(fc.rxMonthly)}`
      }
    })

    chips.push({
      key: 'traffic-reset',
      icon: 'tabler:calendar-repeat',
      value: isZh
        ? `${fc.resetDay}日·${fc.hasLimit ? formatEstimatedDays(fc.estimatedUsableDays, lang) : `余${formatDaysLeft(fc.daysUntilReset, lang)}`}`
        : `D${fc.resetDay}·${fc.hasLimit ? formatEstimatedDays(fc.estimatedUsableDays, lang) : `${formatDaysLeft(fc.daysUntilReset, lang)}`}`,
      tone: fc.willExceedBeforeReset ? (fc.status === 'danger' ? 'danger' : 'warn') : 'ok',
      tooltip: {
        title: isZh ? '流量重置日与可用时间预估' : 'Traffic Reset Day & Burn-Rate Forecast',
        purpose: isZh
          ? '依据每月重置日与本周期日均流量消耗，推算剩余配额还能持续使用多久，并预警是否会早于重置日耗尽。'
          : 'Projects remaining usable days from your monthly reset cycle and smoothed daily burn rate.',
        detail: isZh
          ? `重置日: 每月 ${fc.resetDay} 日（距下次重置 ${formatDaysLeft(fc.daysUntilReset, lang)}，${formatShortDate(fc.nextResetAt)}）\n日均消耗: ${formatBytes(fc.dailyAvgBytes)}/天${fc.hasLimit ? `\n预估可用: ${formatEstimatedDays(fc.estimatedUsableDays, lang)}${fc.willExceedBeforeReset ? `（早于重置日，预计 ${formatShortDate(fc.estimatedExhaustAt)} 耗尽）` : '（预计够用到下次重置）'}` : ''}`
          : `Reset: Day ${fc.resetDay} (${formatDaysLeft(fc.daysUntilReset, lang)} left, ${formatShortDate(fc.nextResetAt)})\nDaily avg: ${formatBytes(fc.dailyAvgBytes)}/d${fc.hasLimit ? `\nForecast: ${formatEstimatedDays(fc.estimatedUsableDays, lang)}${fc.willExceedBeforeReset ? ` (exhausts ~${formatShortDate(fc.estimatedExhaustAt)})` : ' (lasts to reset)'}` : ''}`
      }
    })
  }

  // 9. Realtime Speed
  const speedUp = Number(server?.net_out_speed) || 0
  const speedDown = Number(server?.net_in_speed) || 0
  chips.push({
    key: 'speed',
    icon: 'tabler:transfer-vertical',
    value: `↑${formatSpeedCompact(speedUp)} ↓${formatSpeedCompact(speedDown)}`,
    tone: 'default',
    tooltip: {
      title: isZh ? '实时网络带宽速率' : 'Real-Time Network Speed',
      purpose: isZh
        ? '服务器当前网卡的即时上行（出站）与下行（入站）吞吐速度。'
        : 'Current instantaneous outbound (upload) and inbound (download) interface speed.',
      detail: `↑ ${formatSpeed(speedUp)}  ·  ↓ ${formatSpeed(speedDown)}`
    }
  })

  // 10. Cumulative Net TX / RX
  const totalTx = Number(server?.net_tx) || 0
  const totalRx = Number(server?.net_rx) || 0
  chips.push({
    key: 'net-total',
    icon: 'tabler:arrows-up-down',
    value: `Σ↑${formatBytesCompact(totalTx)} ↓${formatBytesCompact(totalRx)}`,
    tone: 'muted',
    tooltip: {
      title: isZh ? '开机累计网络流量' : 'Cumulative Boot Traffic',
      purpose: isZh
        ? '自服务器上次开机以来网卡累计传输的总上行与下行字节数（区别于按重置日清零的月度统计）。'
        : 'Total bytes sent/received since last boot (distinct from reset-day monthly traffic).',
      detail: `↑ ${formatBytes(totalTx)}  ·  ↓ ${formatBytes(totalRx)}`
    }
  })

  // 11. TCP / UDP Connections & Processes
  const tcp = Number(server?.tcp_conn) || 0
  const udp = Number(server?.udp_conn) || 0
  const procs = Number(server?.processes) || 0
  chips.push({
    key: 'conn',
    icon: 'tabler:plug-connected',
    value: `T${tcp}/U${udp}`,
    tone: 'muted',
    tooltip: {
      title: isZh ? 'TCP / UDP 网络连接数' : 'TCP / UDP Connections',
      purpose: isZh
        ? '当前活跃的 TCP 与 UDP 套接字连接数量；异常飙升常提示高并发访问、代理连接激增或异常扫描。'
        : 'Active TCP and UDP socket counts; spikes reveal high concurrency or abnormal traffic.',
      detail: `TCP: ${tcp.toLocaleString()} · UDP: ${udp.toLocaleString()}`
    }
  })

  chips.push({
    key: 'procs',
    icon: 'tabler:list-numbers',
    value: `P${procs}`,
    tone: 'muted',
    tooltip: {
      title: isZh ? '系统进程数 (Processes)' : 'Running Processes',
      purpose: isZh
        ? '操作系统当前驻留的进程总数；持续异常增长可能存在僵尸进程或进程泄漏。'
        : 'Total OS processes currently active; unbounded growth may signal leaked workers.',
      detail: `${procs.toLocaleString()} ${isZh ? '个进程' : 'processes'}`
    }
  })

  // 12. IPv4 / IPv6 Reachability
  const hasV4 = isStringFlagEnabled(server?.ip_v4)
  const hasV6 = isStringFlagEnabled(server?.ip_v6)
  chips.push({
    key: 'ip',
    icon: 'tabler:world',
    value: `${hasV4 ? 'v4' : ''}${hasV4 && hasV6 ? '+' : ''}${hasV6 ? 'v6' : ''}${!hasV4 && !hasV6 ? 'NoIP' : ''}`,
    tone: hasV4 || hasV6 ? 'muted' : 'warn',
    tooltip: {
      title: isZh ? '公网 IPv4 / IPv6 连通性' : 'IPv4 / IPv6 Stack Availability',
      purpose: isZh
        ? '标识探针检测到的公网 IPv4 与 IPv6 协议栈可达状态（公开接口仅返回连通状态，不暴露真实 IP）。'
        : 'Public IPv4 / IPv6 reachability reported by the probe (raw IPs stay private).',
      detail: `IPv4: ${hasV4 ? (isZh ? '可用' : 'Available') : (isZh ? '不可用' : 'N/A')} · IPv6: ${hasV6 ? (isZh ? '可用' : 'Available') : (isZh ? '不可用' : 'N/A')}`
    }
  })

  // 13. Uptime
  if (server?.boot_time) {
    chips.push({
      key: 'uptime',
      icon: 'tabler:clock',
      value: formatUptime(server.boot_time, lang, now),
      tone: 'muted',
      tooltip: {
        title: isZh ? '连续运行时长 (Uptime)' : 'System Uptime',
        purpose: isZh
          ? '自上次系统重启以来持续稳定运行的时间，用于评估机器稳定性与是否发生意外重启。'
          : 'Continuous duration since last system boot; helps spot unexpected reboots.',
        detail: `${formatUptime(server.boot_time, lang, now)}\n${isZh ? '开机时间' : 'Boot'}: ${formatDateTime(server.boot_time)}`
      }
    })
  }

  // 14. OS / Kernel / Arch
  if (server?.os || server?.arch || server?.kernel_version) {
    chips.push({
      key: 'sys',
      icon: 'tabler:terminal-2',
      value: `${getOSDisplayName(server?.os)}${server?.arch ? `·${server.arch}` : ''}`,
      tone: 'muted',
      tooltip: {
        title: isZh ? '操作系统、架构与内核版本' : 'OS, Architecture & Kernel',
        purpose: isZh
          ? '展示服务器发行版、CPU 指令集架构（如 x86_64/arm64）、内核及探针版本，便于运维排障与软件选型。'
          : 'Operating system distribution, CPU architecture, kernel build, and agent version.',
        detail: [
          server?.os ? `OS: ${server.os}` : '',
          server?.arch ? `Arch: ${server.arch}` : '',
          server?.kernel_version ? `Kernel: ${server.kernel_version}` : '',
          server?.agent_version ? `Agent: ${formatAgentVersion(server.agent_version)}` : ''
        ].filter(Boolean).join('\n')
      }
    })
  }

  // 15. Join Date (server.created_timestamp / server.timestamp)
  const joinTs = server?.created_timestamp || server?.timestamp
  if (joinTs) {
    chips.push({
      key: 'joined',
      icon: 'tabler:calendar-plus',
      value: formatShortDate(joinTs).slice(5),
      tone: 'muted',
      tooltip: {
        title: isZh ? '节点加入监控时间' : 'Node Join Timestamp',
        purpose: isZh
          ? '该服务器首次在监控平台中创建的日期时间，对应“按加入时间”排序依据。'
          : 'Timestamp when this server was first added to CF-Server-Monitor.',
        detail: formatDateTime(joinTs)
      }
    })
  }

  // 16. Price & Expire (respects sysConfig.show_price / show_expire)
  const canShowPrice = sysConfig.show_price !== false || isLoggedIn
  const priceText = canShowPrice ? formatServerPrice(server, lang) : ''
  const expireInfo = sysConfig.show_expire !== false ? computeExpireSummary(server?.expire_date, lang, now) : { configured: false }

  if (priceText || expireInfo.configured) {
    chips.push({
      key: 'billing',
      icon: 'tabler:currency-yen',
      value: [priceText, expireInfo.configured ? expireInfo.label : ''].filter(Boolean).join('·'),
      tone: expireInfo.status === 'expired' || expireInfo.status === 'danger' ? 'danger' : expireInfo.status === 'warning' ? 'warn' : 'muted',
      tooltip: {
        title: isZh ? '续费费用与到期时间' : 'Billing Cost & Expiration',
        purpose: isZh
          ? '展示实例计费价格、自动续费标记与距离到期的剩余天数，提醒及时续费或释放。'
          : 'Instance billing rate, auto-renewal status, and days remaining until expiration.',
        detail: [
          priceText ? `${isZh ? '价格' : 'Price'}: ${priceText}` : '',
          expireInfo.configured ? `${isZh ? '到期日' : 'Expire'}: ${expireInfo.date} (${expireInfo.label})` : '',
          isStringFlagEnabled(server?.auto_renewal) ? (isZh ? '已开启自动续费' : 'Auto-renewal enabled') : ''
        ].filter(Boolean).join('\n')
      }
    })
  }

  // 17. Active Probes (tri-state: false omitted, null -> Timeout, 0 -> valid!)
  const probes = extractActiveProbes(server, sysConfig)
  for (const probe of probes) {
    const pingText = probe.ping.state === 'timeout'
      ? (isZh ? '超时' : 'T/O')
      : probe.ping.state === 'ok'
        ? `${Math.round(probe.ping.value)}ms`
        : '--'
    const lossText = probe.loss.state === 'timeout'
      ? (isZh ? '超时' : 'T/O')
      : probe.loss.state === 'ok'
        ? `${Number(probe.loss.value).toFixed(probe.loss.value === 0 ? 0 : 1)}%`
        : ''

    chips.push({
      key: `probe-${probe.key}`,
      icon: 'tabler:radar-2',
      value: `${probe.label} ${pingText}${lossText ? `/${lossText}` : ''}`,
      tone: probe.ping.state === 'timeout' || (probe.loss.state === 'ok' && probe.loss.value >= 10)
        ? 'danger'
        : (probe.ping.state === 'ok' && probe.ping.value > 160)
            ? 'warn'
            : 'ok',
      tooltip: {
        title: `${probe.label} ${isZh ? '网络延迟与丢包率' : 'Latency & Packet Loss'}`,
        purpose: isZh
          ? '从该服务器主动探测目标线路的往返延迟 (RTT) 与丢包率，用于评估国内回程或专线网络质量；“超时”表示该轮未收到有效响应。'
          : 'Measured round-trip latency and packet loss toward this target route; Timeout means probe failed to get a reply.',
        detail: `${isZh ? '延迟' : 'Latency'}: ${pingText}${lossText ? ` · ${isZh ? '丢包' : 'Loss'}: ${lossText}` : ''}`
      }
    })
  }

  // 18. Custom Tags
  const tags = parseTags(server?.tags)
  if (tags.length > 0) {
    chips.push({
      key: 'tags',
      icon: 'tabler:tags',
      value: tags.slice(0, 3).join(' · ') + (tags.length > 3 ? ` +${tags.length - 3}` : ''),
      tone: 'muted',
      tooltip: {
        title: isZh ? '自定义节点标签' : 'Custom Node Tags',
        purpose: isZh
          ? '管理员为服务器标注的业务属性、线路特点或用途标签，支持在顶部搜索框快速过滤。'
          : 'Admin-defined tags describing workload, route quality, or purpose (searchable).',
        detail: tags.join(', ')
      }
    })
  }

  return chips
}
