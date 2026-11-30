<script setup>
import { computed } from 'vue'
import { formatBytes } from '../utils/format.js'
import { currentLang, t } from '../utils/i18n.js'
import { formatShortDate } from '../utils/time.js'
import { formatDaysLeft, formatEstimatedDays } from '../utils/trafficForecast.js'

const props = defineProps({
  forecast: { type: Object, required: true }
})

const calcLabel = computed(() => {
  switch (props.forecast.calcType) {
    case 'ul': return t('trafficCalcUp')
    case 'dl': return t('trafficCalcDown')
    case 'max': return t('trafficCalcMax')
    default: return t('trafficCalcTotal')
  }
})

const forecastText = computed(() => {
  const fc = props.forecast
  if (!fc.hasLimit) return t('trafficUnlimited')
  if (fc.status === 'exhausted') return t('trafficExhausted')
  if (fc.estimatedUsableDays === Infinity) return `${t('trafficEnough')} (${t('trafficNoUsage')})`
  const est = formatEstimatedDays(fc.estimatedUsableDays, currentLang.value)
  return fc.willExceedBeforeReset
    ? `${est} · ${t('trafficWillExceed')}`
    : `${est} · ${t('trafficEnough')}`
})

const forecastToneClass = computed(() => {
  switch (props.forecast.status) {
    case 'danger':
    case 'exhausted':
      return 'text-rose-500 dark:text-rose-400 font-semibold'
    case 'warn':
      return 'text-amber-500 dark:text-amber-400 font-semibold'
    case 'ok':
      return 'text-emerald-600 dark:text-emerald-400 font-semibold'
    default:
      return 'text-muted-foreground'
  }
})
</script>

<template>
  <div class="w-72 space-y-1.5 text-[11px] leading-relaxed tabular-nums">
    <div class="flex items-center justify-between border-b border-border/60 pb-1 font-semibold text-foreground">
      <span>{{ t('trafficTitle') }}</span>
      <span v-if="forecast.hasLimit" :class="forecastToneClass">
        {{ forecast.usagePercent.toFixed(1) }}%
      </span>
    </div>

    <div class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
      <span class="whitespace-nowrap text-muted-foreground">{{ t('trafficUsed') }}</span>
      <span class="whitespace-nowrap text-right font-medium">
        {{ formatBytes(forecast.usedBytes) }}
        <template v-if="forecast.hasLimit"> / {{ formatBytes(forecast.limitBytes) }}</template>
      </span>

      <span class="whitespace-nowrap text-muted-foreground">{{ t('trafficRemaining') }}</span>
      <span class="whitespace-nowrap text-right font-medium">
        {{ forecast.hasLimit ? formatBytes(forecast.remainingBytes) : t('trafficUnlimited') }}
      </span>

      <span class="whitespace-nowrap text-muted-foreground">{{ t('trafficUpload') }} / {{ t('trafficDownload') }}</span>
      <span class="whitespace-nowrap text-right text-muted-foreground">
        ↑ {{ formatBytes(forecast.txMonthly) }} · ↓ {{ formatBytes(forecast.rxMonthly) }}
      </span>

      <span class="whitespace-nowrap text-muted-foreground">{{ t('trafficCalcType') }}</span>
      <span class="whitespace-nowrap text-right text-muted-foreground">{{ calcLabel }}</span>

      <span class="whitespace-nowrap text-muted-foreground">{{ t('trafficResetDay') }}</span>
      <span class="whitespace-nowrap text-right">
        {{ t('trafficResetDayFmt', { day: forecast.resetDay }) }} ({{ formatShortDate(forecast.nextResetAt) }})
      </span>

      <span class="whitespace-nowrap text-muted-foreground">{{ t('trafficDaysUntilReset') }}</span>
      <span class="whitespace-nowrap text-right">{{ formatDaysLeft(forecast.daysUntilReset, currentLang) }}</span>

      <span class="whitespace-nowrap text-muted-foreground">{{ t('trafficDailyAvg') }}</span>
      <span class="whitespace-nowrap text-right">{{ formatBytes(forecast.dailyAvgBytes) }}/{{ t('trafficDayUnit') }}</span>

      <span class="whitespace-nowrap text-muted-foreground">{{ t('trafficForecast') }}</span>
      <span class="whitespace-nowrap text-right" :class="forecastToneClass">{{ forecastText }}</span>

      <template v-if="forecast.hasLimit && forecast.willExceedBeforeReset && forecast.estimatedExhaustAt">
        <span class="whitespace-nowrap text-muted-foreground">{{ t('trafficExhaustDate') }}</span>
        <span class="whitespace-nowrap text-right font-medium text-rose-500 dark:text-rose-400">
          {{ formatShortDate(forecast.estimatedExhaustAt) }}
        </span>
      </template>
    </div>

    <div
      v-if="forecast.isResetDaySmoothed"
      class="border-t border-border/50 pt-1 text-[10px] text-muted-foreground"
    >
      {{ t('trafficSmoothedNote') }}
    </div>
  </div>
</template>
