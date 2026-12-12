<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'
import MobileEmptyState from '@mobile-core/components/MobileEmptyState.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileInlineLabel from '@mobile-core/components/MobileInlineLabel.vue'
import MobileTopBar from '@mobile-core/components/MobileTopBar.vue'
import MobileSearch from '@mobile-core/components/MobileSearch.vue'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import type { MobileIconName } from '@mobile-core/icons'
import SmisBottomNav from '@/components/business/SmisBottomNav.vue'
import { usePageTheme } from '@/composables/usePageTheme'
import { useAuthStore } from '@/stores/auth'

const { themeName } = usePageTheme()
const tabs = ['全部', '现场作业', '基础台账', 'Web 端'] as const
type Category = typeof tabs[number]
type AppItem = { title: string; group: Exclude<Category, '全部'>; summary?: string; subtitle: string; icon: MobileIconName; url?: string }
const query = ref('')
const category = ref<Category>('全部')
const actionsOpen = ref(false)
const entries: AppItem[] = [
  { title: '风险巡查', group: '现场作业', summary: '巡查记录', subtitle: '查看分派任务并记录结果', icon: 'risk', url: '/pages/risk/index' },
  { title: '隐患排查', group: '现场作业', summary: '逐项检查', subtitle: '逐项确认检查结果', icon: 'inspection', url: '/pages/inspection/index' },
  { title: '隐患治理', group: '现场作业', summary: '整改验收', subtitle: '跟进整改与验收', icon: 'hazard', url: '/pages/hazards/index' },
  { title: '随手拍', group: '现场作业', summary: '隐患上报', subtitle: '拍照记录并上报隐患', icon: 'camera', url: '/pages/quick-report/index' },
  { title: '设备台账', group: '基础台账', summary: '检验日期', subtitle: '查询设备状态和检验日期', icon: 'equipment', url: '/pages/equipment/index' },
  { title: '我的排班', group: '基础台账', summary: '班次安排', subtitle: '查看班次与休假安排', icon: 'schedule', url: '/pages/schedule/index' },
  { title: '风险辨识', group: 'Web 端', subtitle: '维护风险源与管控措施', icon: 'shield' },
  { title: '特殊作业', group: 'Web 端', subtitle: '管理作业票', icon: 'notice' }
]
function entryCaption(item: AppItem) {
  return item.summary || '仅 Web 端'
}
const visible = computed(() => {
  const terms = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return entries.filter(item => (category.value === '全部' || item.group === category.value)
    && terms.every(term => `${item.group} ${item.title} ${entryCaption(item)} ${item.subtitle}`.toLowerCase().includes(term)))
})
function resetFilters() {
  category.value = '全部'
  query.value = ''
}
function open(url?: string) {
  if (!url) return
  actionsOpen.value = false
  uni.navigateTo({ url })
}
onShow(() => useAuthStore().ensureValidSession())
</script>

<template>
  <wd-config-provider :theme="themeName">
    <MobileWorkspace container-class="page-shell page-shell--tabbed mobile-workbench-directory" protect-weixin-capsule>
      <MobileTopBar capsule="always" title="安全工作台" show-menu menu-label="工作台操作" @menu="actionsOpen = true" />
      <view class="page-body" role="main">
        <view class="search-section">
          <MobileSearch v-model="query" name="app-keyword" label="搜索应用" placeholder="搜索应用名称或用途" live />
        </view>
        <view class="tabs tabs--compact" role="group" aria-label="应用分类">
          <MobileAction v-for="tab in tabs" :key="tab" class="tab" wrap :aria-pressed="category === tab" @click="category = tab">
            <view class="tab-inner" :class="{ 'tab-inner--selected': category === tab }">
              <text class="tab-label">{{ tab }}</text>
            </view>
          </MobileAction>
        </view>
        <view v-if="visible.length" class="tiles" role="region" aria-label="应用入口">
          <MobileAction v-for="item in visible" :key="item.title" class="tile" wrap :disabled="!item.url"
            :class="{ 'mobile-workbench-entry--unavailable': !item.url }"
            :aria-label="item.title + '，' + item.subtitle + (item.url ? '' : '，仅在 Web 端提供')" @click="open(item.url)">
            <view class="tile-icon mobile-workbench-entry__icon" aria-hidden="true">
              <MobileIcon :name="item.icon" size="var(--mobile-control-icon-size)" :tone="item.url ? 'accent' : 'muted'" />
            </view>
            <text class="tile-label mobile-workbench-entry__label">{{ item.title }}</text>
            <text class="tile-code">{{ entryCaption(item) }}</text>
          </MobileAction>
        </view>
        <MobileEmptyState v-else icon="search" title="未找到相关应用" show-actions>
          <MobileAction variant="link" @click="resetFilters">查看全部应用</MobileAction>
        </MobileEmptyState>
      </view>
      <SmisBottomNav active="workbench" />
      <MobileBottomSheet v-model="actionsOpen" title="工作台操作" close-label="关闭工作台操作" compact-title material="glass">
        <view class="mobile-action-menu">
          <MobileAction class="mobile-action-menu__row" @click="open('/pages/messages/index')">
            <MobileInlineLabel icon="message" label="安全消息" icon-size="20px" />
          </MobileAction>
          <MobileAction class="mobile-action-menu__row" @click="open('/pages/settings/index')">
            <MobileInlineLabel icon="settings" label="外观设置" icon-size="20px" />
          </MobileAction>
        </view>
      </MobileBottomSheet>
    </MobileWorkspace>
  </wd-config-provider>
</template>
