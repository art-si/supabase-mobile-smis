<script setup lang="ts">
import MobileIcon from '@mobile-core/components/MobileIcon.vue'

defineOptions({ options: { styleIsolation: 'apply-shared' } })

withDefaults(defineProps<{
  title: string
  description?: string
  icon?: string
}>(), { description: '', icon: 'shield' })
</script>

<template>
  <view class="form-section surface-card">
    <view class="form-section__head">
      <view class="form-section__icon mobile-icon-box"><MobileIcon :name="icon" size="34rpx" /></view>
      <view class="form-section__copy">
        <text class="form-section__title">{{ title }}</text>
        <text v-if="description" class="form-section__description">{{ description }}</text>
      </view>
      <slot name="aside" />
    </view>
    <view class="form-section__body"><slot /></view>
  </view>
</template>

<style scoped lang="scss">
.form-section { padding: var(--mobile-space-3); overflow: visible; }
.form-section + .form-section { margin-top: var(--mobile-space-2); }
.form-section__head { display: flex; align-items: center; gap: var(--mobile-space-2); }
.form-section__icon { width: 58rpx; height: 58rpx; border-radius: var(--mobile-control-radius); color: var(--smis-primary); background: var(--mobile-workspace-accent-surface); }
.form-section__copy { min-width: 0; flex: 1; display: flex; flex-direction: column; }
.form-section__title { color: var(--smis-text); font-size: var(--mobile-type-action); font-weight: var(--mobile-font-bold); line-height: 1.4; }
.form-section__description { margin-top: 5rpx; color: var(--smis-muted); font-size: var(--mobile-type-label); line-height: 1.45; }
.form-section__body { margin-top: var(--mobile-space-3); padding-top: var(--mobile-space-3); border-top: var(--mobile-hairline) solid var(--smis-line); }
</style>
