<script setup lang="ts">
import { activateActionKey, preventActionKey } from '@mobile-core/action-keyboard'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import SmisStatusTag from './SmisStatusTag.vue'

defineOptions({ options: { styleIsolation: 'apply-shared' } })

defineProps<{
  title: string
  code: string
  status: string
  place?: string
  start?: string
  end?: string
  progress?: string
  dangerCount?: number
}>()
const emit = defineEmits<{ click: [] }>()
const open = () => emit('click')
</script>

<template>
  <button class="mobile-action card" :class="`card--${status}`" role="button" tabindex="0"
    hover-class="mobile-action--pressed" @click="open" @keydown="preventActionKey" @keyup="activateActionKey($event, open)"
  >
    <view class="card__identity mobile-card-identity"><text class="card__code mobile-card-identity__main" translate="no">{{ code }}</text><SmisStatusTag :status="status" /></view>
    <text class="card__title line-clamp-2">{{ title }}</text>
    <view v-if="place" class="card__meta mobile-inline-pair mobile-inline-pair--start">
      <view class="mobile-inline-pair__icon" aria-hidden="true"><MobileIcon name="location" size="1em" align-to-label /></view>
      <text class="line-clamp-2">{{ place }}</text>
    </view>
    <view class="card__foot">
      <text class="card__date">{{ start }}{{ end ? `${start ? ' — ' : '截止 '}${end}` : '' }}</text>
      <text v-if="dangerCount" class="card__danger">{{ dangerCount }} 项异常</text>
      <text v-else-if="progress" class="card__progress">{{ progress }}</text>
      <MobileIcon name="chevron" size="14px" />
    </view>
  </button>
</template>

<style scoped lang="scss">
.card.mobile-action { width: 100%; margin: 0; padding: var(--mobile-space-3); text-align: start; }
.card__title { color: var(--smis-text); font-size: var(--mobile-type-action); line-height: 1.5; font-weight: var(--mobile-font-bold); text-wrap: pretty; overflow-wrap: anywhere; }
.card__code { color: var(--smis-muted); font-size: var(--mobile-type-label); }
.card__meta { margin-top: var(--mobile-space-2); padding: var(--mobile-space-2) var(--mobile-space-2); border-radius: var(--mobile-control-radius); color: var(--smis-text-secondary); background: var(--smis-surface-muted); display: flex; font-size: var(--mobile-type-label); }
.card__foot { margin-top: var(--mobile-space-2); padding-top: var(--mobile-space-2); border-top: var(--mobile-hairline) solid var(--mobile-workspace-line); color: var(--smis-muted); font-size: var(--mobile-type-label); display: flex; align-items: center; gap: var(--mobile-space-1); }
.card__date { min-width: 0; flex: 1; overflow-wrap: anywhere; line-height: 1.5; font-variant-numeric: tabular-nums; }
.card__danger { flex-shrink: 1; overflow-wrap: anywhere; color: var(--smis-red-strong); font-weight: var(--mobile-font-bold); }
.card__progress { flex: 0 0 auto; color: var(--smis-text-secondary); font-weight: var(--mobile-font-bold); }
.card__identity { margin-bottom: var(--mobile-space-2); }
</style>
