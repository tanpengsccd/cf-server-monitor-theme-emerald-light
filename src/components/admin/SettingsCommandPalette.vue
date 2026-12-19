<script setup>
import { Icon } from '@iconify/vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAdminSession } from '../../composables/useAdminSession.js'
import { currentLang, t } from '../../utils/i18n.js'

const router = useRouter()
const route = useRoute()
const {
  settingsPaletteOpen,
  closeSettingsPalette,
  openSettingsPalette,
  navigateAdmin,
  highlightSetting
} = useAdminSession()

const inputRef = ref(null)
const query = ref('')
const activeIndex = ref(0)

const CATALOG = [
  // Cloudflare & DDNS
  {
    id: 'cf_dns_enabled',
    tab: 'settings',
    section: 'cloudflare',
    groupZh: 'Cloudflare 与 DDNS',
    groupEn: 'Cloudflare & DDNS',
    titleZh: '启用全局 DNS 自动更新',
    titleEn: 'Enable Global DNS Auto-Update',
    pathZh: 'Cloudflare 与 DDNS → 顶部主开关',
    pathEn: 'Cloudflare & DDNS → Top Master Switch',
    icon: 'tabler:world-bolt',
    badgeType: 'switch',
    keywords: 'dns ddns cloudflare auto update 自动更新 开关 全局'
  },
  {
    id: 'cf_token_template',
    tab: 'settings',
    section: 'cloudflare',
    groupZh: 'Cloudflare 与 DDNS',
    groupEn: 'Cloudflare & DDNS',
    titleZh: '一键创建 CFSM 专用 Cloudflare API Token',
    titleEn: 'Create CFSM Cloudflare API Token (1-Click Template)',
    pathZh: 'Cloudflare 与 DDNS → 统一凭据模板',
    pathEn: 'Cloudflare & DDNS → Unified Credentials Template',
    icon: 'tabler:key',
    badgeType: 'action',
    keywords: 'cloudflare token api template cfsm 模板 权限 凭据 account id zone'
  },
  {
    id: 'cf_quota_test',
    tab: 'settings',
    section: 'cloudflare',
    groupZh: 'Cloudflare 与 DDNS',
    groupEn: 'Cloudflare & DDNS',
    titleZh: '测试 DNS 连接 & 查询 D1 / Workers 配额',
    titleEn: 'Test DNS Connection & Query D1 / Workers Quota',
    pathZh: 'Cloudflare 与 DDNS → 连接检测与今日/昨日配额',
    pathEn: 'Cloudflare & DDNS → Verification & Quota',
    icon: 'tabler:chart-bar',
    badgeType: 'action',
    keywords: 'd1 workers durable objects quota 配额 用量 测试 连接 dns test'
  },
  {
    id: 'cf_dns_zone_id',
    tab: 'settings',
    section: 'cloudflare',
    groupZh: 'Cloudflare 与 DDNS',
    groupEn: 'Cloudflare & DDNS',
    titleZh: '默认 Zone ID（可选覆盖）',
    titleEn: 'Default Zone ID (Optional)',
    pathZh: 'Cloudflare 与 DDNS → 统一凭据',
    pathEn: 'Cloudflare & DDNS → Unified Credentials',
    icon: 'tabler:world',
    badgeType: 'input',
    keywords: 'zone id cloudflare dns 区域 域名'
  },
  {
    id: 'sec_turnstile',
    tab: 'settings',
    section: 'cloudflare',
    groupZh: 'Cloudflare 与 DDNS',
    groupEn: 'Cloudflare & DDNS',
    titleZh: 'Cloudflare Turnstile 人机验证 & 一键自动配置',
    titleEn: 'Cloudflare Turnstile Bot Protection & 1-Click Auto Setup',
    pathZh: 'Cloudflare 与 DDNS → 03 Turnstile 人机验证',
    pathEn: 'Cloudflare & DDNS → 03 Turnstile Protection',
    icon: 'tabler:shield-check',
    badgeType: 'action',
    keywords: 'turnstile captcha site key secret key auto setup 一键配置 人机 校验 验证码 防护 cloudflare'
  },

  // Notifications & Alerts
  {
    id: 'notif_channels',
    tab: 'settings',
    section: 'notifications',
    groupZh: '通知与告警',
    groupEn: 'Notifications & Alerts',
    titleZh: '通知渠道配置（Telegram / SMTP / Webhook）',
    titleEn: 'Notification Channels (Telegram / SMTP / Webhook)',
    pathZh: '通知与告警 → 步骤 1 必选前置',
    pathEn: 'Notifications & Alerts → Step 1 Prerequisite',
    icon: 'tabler:brand-telegram',
    badgeType: 'input',
    keywords: 'telegram tg bot token chat id smtp webhook 渠道 通知 邮件 飞书 企微'
  },
  {
    id: 'cf_dns_notify',
    tab: 'settings',
    section: 'notifications',
    groupZh: '通知与告警',
    groupEn: 'Notifications & Alerts',
    titleZh: 'DNS 更新变动通知',
    titleEn: 'DNS Update Change Notifications',
    pathZh: '通知与告警 → 告警事件与推送策略（依赖通知渠道）',
    pathEn: 'Notifications & Alerts → Alert Rules (Requires Channel)',
    icon: 'tabler:bell-ringing',
    badgeType: 'locked',
    keywords: 'dns ddns notify notification 通知 变动 告警 cloudflare'
  },
  {
    id: 'notif_rules',
    tab: 'settings',
    section: 'notifications',
    groupZh: '通知与告警',
    groupEn: 'Notifications & Alerts',
    titleZh: '离线告警延迟 / 到期提醒 / 流量告警阈值',
    titleEn: 'Offline Delay / Expiration Reminder / Traffic Alert Threshold',
    pathZh: '通知与告警 → 告警事件与推送策略',
    pathEn: 'Notifications & Alerts → Alert Rules',
    icon: 'tabler:alert-triangle',
    badgeType: 'locked',
    keywords: 'offline expire traffic alert threshold 离线 到期 流量 提醒 告警 阈值 时间'
  },
  {
    id: 'notif_lang_template',
    tab: 'settings',
    section: 'notifications',
    groupZh: '通知与告警',
    groupEn: 'Notifications & Alerts',
    titleZh: '通知语言 / 消息模板 / 发送测试通知',
    titleEn: 'Notification Language / Template / Send Test',
    pathZh: '通知与告警 → 告警事件与推送策略',
    pathEn: 'Notifications & Alerts → Alert Rules',
    icon: 'tabler:message-2',
    badgeType: 'locked',
    keywords: 'language template test notification 语言 模板 测试通知'
  },

  // Appearance & Display
  {
    id: 'display_basic',
    tab: 'settings',
    section: 'display',
    groupZh: '外观与显示',
    groupEn: 'Appearance & Display',
    titleZh: '站点标题 & 时区（通知与 #CFSM 备注时间）',
    titleEn: 'Site Title & Timezone (Alerts & #CFSM Timestamps)',
    pathZh: '外观与显示 → 基础信息',
    pathEn: 'Appearance & Display → General',
    icon: 'tabler:clock',
    badgeType: 'input',
    keywords: 'title timezone tz asia shanghai 站点 标题 时区 备注时间'
  },
  {
    id: 'display_modes',
    tab: 'settings',
    section: 'display',
    groupZh: '外观与显示',
    groupEn: 'Appearance & Display',
    titleZh: '默认访客展示模式 / 默认明暗主题 / 默认语言',
    titleEn: 'Default Visitor View / Default Theme / Default Language',
    pathZh: '外观与显示 → 视觉偏好',
    pathEn: 'Appearance & Display → Visual Preferences',
    icon: 'tabler:palette',
    badgeType: 'input',
    keywords: 'display mode table card theme light dark auto language 表格 卡片 主题 语言'
  },
  {
    id: 'display_switches',
    tab: 'settings',
    section: 'display',
    groupZh: '外观与显示',
    groupEn: 'Appearance & Display',
    titleZh: '公开访问 / 自动发现 / 价格、到期、流量、三网细节开关',
    titleEn: 'Public Access / Auto-Discovery / Price, Expire, Traffic, 3-Net Switches',
    pathZh: '外观与显示 → 显示开关',
    pathEn: 'Appearance & Display → Visibility Switches',
    icon: 'tabler:adjustments',
    badgeType: 'switch',
    keywords: 'public auto discovery price expire traffic three net 公开 自动发现 价格 到期 流量 三网'
  },
  {
    id: 'display_wss',
    tab: 'settings',
    section: 'display',
    groupZh: '外观与显示',
    groupEn: 'Appearance & Display',
    titleZh: 'WebSocket 实时上报 / 前台 WS 超时 / 历史采样点数',
    titleEn: 'WebSocket Live Reporting / WS Timeout / History Points',
    pathZh: '外观与显示 → 实时通道与采样',
    pathEn: 'Appearance & Display → Realtime & History',
    icon: 'tabler:bolt',
    badgeType: 'switch',
    keywords: 'ws wss websocket timeout history points 实时 上报 超时 历史 采样'
  },
  {
    id: 'display_assets',
    tab: 'settings',
    section: 'display',
    groupZh: '外观与显示',
    groupEn: 'Appearance & Display',
    titleZh: '背景图 / Favicon / CSP 白名单 / 自定义 Head & Script',
    titleEn: 'Background / Favicon / CSP Allowlist / Custom Head & Script',
    pathZh: '外观与显示 → 进阶外观与安全头',
    pathEn: 'Appearance & Display → Advanced Assets & CSP',
    icon: 'tabler:photo',
    badgeType: 'input',
    keywords: 'background favicon csp head script theme_options 背景 图标 白名单 脚本'
  },
  {
    id: 'csp_frame_ancestors',
    tab: 'settings',
    section: 'display',
    groupZh: '外观与显示',
    groupEn: 'Appearance & Display',
    titleZh: 'Iframe 可信嵌入白名单（访客页与 /admin 独立控制）',
    titleEn: 'Trusted Iframe Embed Allowlist (Visitor vs /admin)',
    pathZh: '外观与显示 → 进阶外观与安全头 → frame-ancestors',
    pathEn: 'Appearance & Display → Advanced Assets & CSP → frame-ancestors',
    icon: 'tabler:app-window',
    badgeType: 'input',
    keywords: 'iframe embed frame-ancestors csp 控制台 嵌入 白名单 访客 admin 模态'
  },

  ...[
    ['sec_report', '探针独立隐藏上报入口', 'Private agent reporting', 'agent report host path ws 隐藏域 握手 迁移'],
    ['sec_edge', 'Cloudflare Edge 防护中心', 'Cloudflare Edge protection', 'waf zone token dns route 限流 规则 建路 零 CT'],
    ['sec_surge', '突发流量静态降级', 'Surge Shield', 'surge shield auto 静态 熔断 护盾 快照']
  ].map(([id, titleZh, titleEn, keywords]) => ({
    id, titleZh, titleEn, keywords, tab: 'settings', section: 'security',
    groupZh: '安全与边缘护盾', groupEn: 'Security & Edge Shield',
    pathZh: '安全与边缘护盾 → ' + titleZh, pathEn: 'Security & Edge Shield → ' + titleEn,
    icon: 'tabler:shield-check', badgeType: 'action'
  })),
  // Security & Edge Shield
  {
    id: 'sec_credentials',
    tab: 'settings',
    section: 'security',
    groupZh: '安全与边缘护盾',
    groupEn: 'Security & Edge Shield',
    titleZh: '管理员用户名 & 修改登录密码',
    titleEn: 'Admin Username & Change Password',
    pathZh: '安全与边缘护盾 → 管理员登录凭据',
    pathEn: 'Security & Edge Shield → Credentials',
    icon: 'tabler:user-shield',
    badgeType: 'input',
    keywords: 'username password login admin 用户名 密码 登录 管理员'
  },
  {
    id: 'sec_passkey',
    tab: 'settings',
    section: 'security',
    groupZh: '安全与边缘护盾',
    groupEn: 'Security & Edge Shield',
    titleZh: 'Passkey 通行密钥管理（Touch ID / Face ID / 硬件密钥）',
    titleEn: 'Passkey Management (WebAuthn)',
    pathZh: '安全与边缘护盾 → Passkey',
    pathEn: 'Security & Edge Shield → Passkey',
    icon: 'tabler:fingerprint',
    badgeType: 'action',
    keywords: 'passkey webauthn touch id face id 通行密钥 生物识别 登录'
  },
  {
    id: 'sec_advanced',
    tab: 'settings',
    section: 'security',
    groupZh: '安全与边缘护盾',
    groupEn: 'Security & Edge Shield',
    titleZh: '自定义探针 UA / 第三方 App 口令 / 重置 JWT 密钥',
    titleEn: 'Custom Agent UA / App Password / Reset JWT Secret',
    pathZh: '安全与边缘护盾 → 安全策略',
    pathEn: 'Security & Edge Shield → Advanced Security',
    icon: 'tabler:lock-cog',
    badgeType: 'input',
    keywords: 'ua user-agent app password jwt secret 探针 口令 密钥'
  },

  // Ping Nodes
  {
    id: 'ping_nodes',
    tab: 'settings',
    section: 'ping',
    groupZh: '测速节点',
    groupEn: 'Ping Nodes',
    titleZh: '全局三网与自定义测速节点（电信 / 联通 / 移动 / BGP / Node 1-4）',
    titleEn: 'Global Carrier & Custom Ping Targets (CT / CU / CM / BGP / Node 1-4)',
    pathZh: '测速节点 → 全局目标配置',
    pathEn: 'Ping Nodes → Global Targets',
    icon: 'tabler:radar-2',
    badgeType: 'input',
    keywords: 'ping ct cu cm bgp node 电信 联通 移动 测速 延迟 节点'
  },

  // Top-Level Navigation Shortcuts
  {
    id: 'nav_servers_ddns',
    tab: 'servers',
    section: '',
    groupZh: '页面跳转',
    groupEn: 'Navigation',
    titleZh: '单节点多域名 DDNS 开关、实时行表与批量管理',
    titleEn: 'Per-Node Multi-FQDN DDNS Toggles & Live Servers Table',
    pathZh: '服务器 → 实时行表 DDNS 列',
    pathEn: 'Servers → Live Table DDNS Column',
    icon: 'tabler:server-2',
    badgeType: 'page',
    keywords: 'server node ddns domain list batch sort 服务器 节点 域名 批量 排序'
  },
  {
    id: 'nav_api_mcp',
    tab: 'apiMcp',
    section: '',
    groupZh: '页面跳转',
    groupEn: 'Navigation',
    titleZh: 'API / MCP 服务（静态 Token 签发、OAuth 2.1、审计日志）',
    titleEn: 'API / MCP Service (Tokens, OAuth 2.1, Audit Log)',
    pathZh: 'API / MCP 服务控制台',
    pathEn: 'API / MCP Console',
    icon: 'tabler:plug-connected',
    badgeType: 'page',
    keywords: 'api mcp oauth token audit log openapi 智能体 令牌 审计'
  },
  {
    id: 'nav_database',
    tab: 'database',
    section: '',
    groupZh: '页面跳转',
    groupEn: 'Navigation',
    titleZh: '数据库管理（导出/导入 JSON 备份、升级表结构、清空历史）',
    titleEn: 'Database Management (Backup Export/Import, Schema Upgrade, Clear History)',
    pathZh: '数据库管理',
    pathEn: 'Database Management',
    icon: 'tabler:database',
    badgeType: 'page',
    keywords: 'database backup export import upgrade history 数据库 备份 导出 导入 升级 清空历史'
  },
  {
    id: 'nav_theme_store',
    tab: 'themeStore',
    section: '',
    groupZh: '页面跳转',
    groupEn: 'Navigation',
    titleZh: '主题商店（二代后台主题 & 访客主题切换 / 预览）',
    titleEn: 'Theme Store (Gen-2 Admin & Visitor Themes)',
    pathZh: '主题商店',
    pathEn: 'Theme Store',
    icon: 'tabler:brush',
    badgeType: 'page',
    keywords: 'theme store admin follow builtin preview 主题 商店 预览 后台主题'
  }
]

const filteredItems = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return CATALOG
  const terms = q.split(/\s+/).filter(Boolean)
  return CATALOG.filter((item) => {
    const haystack = [
      item.titleZh,
      item.titleEn,
      item.groupZh,
      item.groupEn,
      item.pathZh,
      item.pathEn,
      item.keywords
    ].join(' ').toLowerCase()
    return terms.every(term => haystack.includes(term))
  })
})

const groupedResults = computed(() => {
  const isZh = currentLang.value === 'zh'
  const groups = []
  const map = new Map()
  let flatIdx = 0
  for (const item of filteredItems.value) {
    const groupLabel = isZh ? item.groupZh : item.groupEn
    if (!map.has(groupLabel)) {
      const entry = { label: groupLabel, items: [] }
      map.set(groupLabel, entry)
      groups.push(entry)
    }
    map.get(groupLabel).items.push({ ...item, flatIndex: flatIdx++ })
  }
  return groups
})

watch(query, () => {
  activeIndex.value = 0
})

watch(settingsPaletteOpen, async (isOpen) => {
  if (!isOpen) return
  query.value = ''
  activeIndex.value = 0
  await nextTick()
  inputRef.value?.focus()
})

const badgeMeta = (type) => {
  if (type === 'switch') return { label: t('cmdkBadgeSwitch'), cls: 'border-border bg-muted/60 text-muted-foreground', lock: false }
  if (type === 'action') return { label: t('cmdkBadgeAction'), cls: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300', lock: false }
  if (type === 'locked') return { label: t('cmdkBadgeLocked'), cls: 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300', lock: true }
  if (type === 'page') return { label: t('cmdkBadgePage'), cls: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300', lock: false }
  return { label: t('cmdkBadgeInput'), cls: 'border-border bg-muted/60 text-muted-foreground', lock: false }
}

const selectItem = async (item) => {
  if (!item) return
  closeSettingsPalette()
  if (item.tab === 'servers') {
    navigateAdmin('servers')
    if (route.path !== '/admin' && route.path !== '/') {
      await router.push('/')
    }
    return
  }
  navigateAdmin(item.tab, item.section)
  const targetQuery = item.section ? { tab: item.tab, section: item.section } : { tab: item.tab }
  if (route.path !== '/admin') {
    await router.push({ path: '/admin', query: targetQuery })
  }
  if (item.tab === 'settings') {
    highlightSetting(item.id)
    setTimeout(() => {
      const el = document.querySelector(`[data-setting-id="${item.id}"]`)
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 120)
  }
}

const handleKeydown = (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    if (settingsPaletteOpen.value) closeSettingsPalette()
    else openSettingsPalette()
    return
  }
  if (!settingsPaletteOpen.value) return
  if (e.key === 'Escape') {
    e.preventDefault()
    closeSettingsPalette()
    return
  }
  const len = filteredItems.value.length
  if (len === 0) return
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    activeIndex.value = (activeIndex.value + 1) % len
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    activeIndex.value = (activeIndex.value - 1 + len) % len
  } else if (e.key === 'Enter') {
    e.preventDefault()
    selectItem(filteredItems.value[activeIndex.value])
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="settingsPaletteOpen"
        class="fixed inset-0 z-[70] flex items-start justify-center bg-black/45 px-4 pt-[12vh] supports-[height:100dvh]:pt-[12dvh] backdrop-blur-[3px]"
        @click.self="closeSettingsPalette"
      >
        <div
          role="dialog"
          aria-modal="true"
          class="w-full max-w-[600px] overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
        >
          <!-- Search Bar -->
          <div class="flex h-13 items-center gap-2.5 border-b border-border/80 px-4">
            <Icon icon="tabler:search" width="18" height="18" class="shrink-0 text-muted-foreground" />
            <input
              ref="inputRef"
              v-model="query"
              type="text"
              :placeholder="t('cmdkSearchPlaceholder')"
              class="h-full flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            >
            <button
              v-if="query"
              type="button"
              class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              @click="query = ''"
            >
              <Icon icon="tabler:x" width="14" height="14" />
            </button>
            <kbd class="rounded-md border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-muted-foreground">
              Esc
            </kbd>
          </div>

          <!-- Results List -->
          <div class="max-h-[54vh] supports-[height:100dvh]:max-h-[54dvh] overflow-y-auto px-2 py-2">
            <div v-if="groupedResults.length === 0" class="py-12 text-center text-xs text-muted-foreground">
              {{ t('cmdkNoResults') }}
            </div>

            <div v-for="group in groupedResults" :key="group.label" class="mb-2 last:mb-0">
              <div class="px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground">
                {{ group.label }} ({{ group.items.length }})
              </div>
              <button
                v-for="item in group.items"
                :key="item.id"
                type="button"
                class="flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors"
                :class="item.flatIndex === activeIndex
                  ? 'bg-accent text-accent-foreground'
                  : 'text-foreground hover:bg-muted/70'"
                @mouseenter="activeIndex = item.flatIndex"
                @click="selectItem(item)"
              >
                <div class="flex min-w-0 items-center gap-3">
                  <span
                    class="flex size-8 shrink-0 items-center justify-center rounded-lg border"
                    :class="item.flatIndex === activeIndex
                      ? 'border-emerald-500/35 bg-background text-emerald-600 dark:text-emerald-400'
                      : 'border-border/70 bg-muted/40 text-muted-foreground'"
                  >
                    <Icon :icon="item.icon" width="16" height="16" />
                  </span>
                  <div class="min-w-0">
                    <div class="truncate text-xs font-semibold">
                      {{ currentLang === 'zh' ? item.titleZh : item.titleEn }}
                    </div>
                    <div class="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {{ currentLang === 'zh' ? item.pathZh : item.pathEn }}
                    </div>
                  </div>
                </div>

                <div class="flex shrink-0 items-center gap-2">
                  <span
                    class="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium"
                    :class="badgeMeta(item.badgeType).cls"
                  >
                    <Icon v-if="badgeMeta(item.badgeType).lock" icon="tabler:lock" width="10" height="10" />
                    <span>{{ badgeMeta(item.badgeType).label }}</span>
                  </span>
                  <span
                    v-if="item.flatIndex === activeIndex"
                    class="font-mono text-xs text-emerald-600 dark:text-emerald-400"
                  >
                    ↵
                  </span>
                </div>
              </button>
            </div>
          </div>

          <!-- Keyboard Navigation Footer -->
          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-muted/40 px-4 py-2 text-[11px] text-muted-foreground">
            <span>{{ t('cmdkFooterNav') }}</span>
            <span class="hidden sm:inline">{{ t('cmdkFooterHint') }}</span>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
