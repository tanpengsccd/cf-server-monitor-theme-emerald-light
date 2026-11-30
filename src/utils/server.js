const BILLING_SHORT = {
  month: { zh: '月', en: 'mo' },
  quarter: { zh: '季', en: 'qtr' },
  half_year: { zh: '半年', en: '6m' },
  year: { zh: '年', en: 'yr' },
  two_years: { zh: '2年', en: '2yr' },
  three_years: { zh: '3年', en: '3yr' },
  four_years: { zh: '4年', en: '4yr' },
  five_years: { zh: '5年', en: '5yr' }
}

export function isStringFlagEnabled(value) {
  return value === '1' || value === 1 || value === true || value === 'true'
}

export function formatServerPrice(server, lang = 'zh') {
  const raw = String(server?.price ?? '').trim()
  if (!raw) return ''
  const isZh = String(lang || '').startsWith('zh')
  if (raw === '0' || raw === '-1' || raw === '0.00') {
    return isZh ? '免费' : 'Free'
  }
  const num = Number.parseFloat(raw.replace(/,/g, ''))
  if (!Number.isFinite(num)) return raw
  if (num <= 0) return isZh ? '免费' : 'Free'
  const currency = String(server?.currency || '¥').trim()
  const cycleKey = String(server?.billing_cycle || 'month').trim()
  const cycle = BILLING_SHORT[cycleKey] || BILLING_SHORT.month
  const cycleText = isZh ? cycle.zh : cycle.en
  return `${currency}${Number(num.toFixed(2))}/${cycleText}`
}

export function computeExpireSummary(expireDateStr, lang = 'zh', now = Date.now()) {
  const raw = String(expireDateStr || '').trim()
  const isZh = String(lang || '').startsWith('zh')
  if (!raw || raw.startsWith('9999') || raw.startsWith('0000')) {
    return { configured: false, label: '', status: 'none', daysLeft: null, date: '' }
  }
  const ts = Date.parse(raw)
  if (!Number.isFinite(ts)) {
    return { configured: true, label: raw, status: 'normal', daysLeft: null, date: raw }
  }
  const daysLeft = Math.ceil((ts - now) / 86_400_000)
  if (daysLeft < 0) {
    return {
      configured: true,
      label: isZh ? `已过期 ${Math.abs(daysLeft)}天` : `Expired ${Math.abs(daysLeft)}d`,
      status: 'expired',
      daysLeft,
      date: raw.slice(0, 10)
    }
  }
  if (daysLeft <= 7) {
    return {
      configured: true,
      label: isZh ? `剩 ${daysLeft}天` : `${daysLeft}d left`,
      status: 'danger',
      daysLeft,
      date: raw.slice(0, 10)
    }
  }
  if (daysLeft <= 30) {
    return {
      configured: true,
      label: isZh ? `剩 ${daysLeft}天` : `${daysLeft}d left`,
      status: 'warning',
      daysLeft,
      date: raw.slice(0, 10)
    }
  }
  return {
    configured: true,
    label: isZh ? `剩 ${daysLeft}天` : `${daysLeft}d left`,
    status: 'normal',
    daysLeft,
    date: raw.slice(0, 10)
  }
}

export function parseTags(tagsStr) {
  return String(tagsStr || '')
    .split(/[,;]/)
    .map(item => item.trim())
    .filter(Boolean)
}
