<script setup lang="ts">
import MobileMetricGrid from '@mobile-core/components/MobileMetricGrid.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileLoadingStatus from '@mobile-core/components/MobileLoadingStatus.vue'

import { usePageTheme } from '@/composables/usePageTheme'
import { useSmisList } from '@/composables/useSmisList'
import MobileTopBar from '@mobile-core/components/MobileTopBar.vue'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import SmisTaskCard from './SmisTaskCard.vue'
import MobileEmptyState from '@mobile-core/components/MobileEmptyState.vue'
import MobileSearch from '@mobile-core/components/MobileSearch.vue'
import MobileSegmented from '@mobile-core/components/MobileSegmented.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import { listHazardInspectionTasks, listRiskTasks } from '@/api/smis'
import type { HazardInspectionTask, RiskTask, TaskOverview, TaskStatus } from '@/api/types'
import { formatDate } from '@/utils/format'

const { themeName } = usePageTheme()

const props = defineProps<{ kind: 'risk' | 'inspection' }>()
const {
  keyword, searchTerm, status, records: rows, total, overview, busy: loading, moreBusy: loadingMore,
  error: loadError, moreError, hasMore, search, select, refresh, append
} = useSmisList<RiskTask | HazardInspectionTask, TaskOverview, TaskStatus>(
  (token, filters) => props.kind === 'risk' ? listRiskTasks(token, filters) : listHazardInspectionTasks(token, filters)
)
const tabs: Array<{ value: TaskStatus | ''; label: string }> = [
  { value: '', label: '全部' },
  { value: 'not_started', label: '待执行' },
  { value: 'in_progress', label: '执行中' },
  { value: 'overdue', label: '已逾期' },
  { value: 'completed', label: '已完成' }
]

function title(item: RiskTask | HazardInspectionTask) {
  return props.kind === 'risk' ? (item as RiskTask).riskPointName : (item as HazardInspectionTask).inspectionObject
}

function place(item: RiskTask | HazardInspectionTask) {
  if (props.kind === 'inspection') return (item as HazardInspectionTask).inspectionTypeName
  const level = (item as RiskTask).riskLevelName
  return level ? `风险等级 ${level}` : ''
}

function progress(item: RiskTask | HazardInspectionTask) {
  if (!Number.isFinite(item.itemCount)) return ''
  const checked = props.kind === 'risk'
    ? (item as RiskTask).completedItemCount
    : (item as HazardInspectionTask).normalCount + item.abnormalCount
  return `${Number.isFinite(checked) ? checked : '—'}/${item.itemCount} 项`
}

function abnormal(item: RiskTask | HazardInspectionTask) {
  return item.abnormalCount
}

function open(item: RiskTask | HazardInspectionTask) {
  uni.navigateTo({ url: `/pages/${props.kind}/detail?id=${item.id}` })
}

</script>

<template>
<wd-config-provider :theme="themeName">
  <MobileWorkspace container-class="page-shell">
    <MobileTopBar capsule="always"
      :title="kind === 'risk' ? '风险巡查' : '隐患排查'"
      show-back
    />
    <view class="page-body task-body" role="main">
      <MobileLoadError v-if="loadError" :message="loadError" @retry="refresh" />
      <MobileMetricGrid :items="[{ label: '任务总数', value: overview?.total ?? '—' }, { label: '执行中', value: overview?.inProgress ?? '—' }, { label: '已逾期', value: overview?.overdue ?? '—', tone: 'danger' }]" />

      <view class="task-tools">
        <MobileSearch
          v-model="keyword"
          name="task-keyword"
          label="搜索任务"
          :placeholder="kind === 'risk' ? '任务编号或风险点' : '输入任务编号'"
          live liquid @search="search"
        />
        <MobileSegmented label="筛选任务状态" :model-value="status" :options="tabs" @update:model-value="select" />
      </view>

      <view v-if="loading" class="loading surface-card">
        <MobileLoadingStatus label="正在同步任务…" />
      </view>
      <view v-else-if="rows.length" class="task-list">
        <SmisTaskCard
          v-for="item in rows"
          :key="item.id"
          :title="title(item)"
          :code="item.taskNo"
          :status="item.status"
          :place="place(item)"
          :start="formatDate(item.plannedStartAt)"
          :end="formatDate(item.plannedEndAt)"
          :progress="progress(item)"
          :danger-count="abnormal(item)"
          @click="open(item)"
        />
        <MobileListFooter
          :loading="loadingMore" :finished="!hasMore" :count="rows.length" :total="total"
          :can-load-more="!loadError && !moreError && hasMore" :error="moreError || undefined"
          error-title="无法加载更多任务" @more="append()"
        />
      </view>
      <MobileEmptyState
        v-else-if="!loadError"
        icon="shield"
        :title="kind === 'risk' ? '暂无巡查任务' : '暂无排查任务'"
        :description="searchTerm || status ? '试试更换关键词或任务状态' : '任务发布后会同步到这里'"
      />
    </view>
  </MobileWorkspace>
</wd-config-provider>
</template>

<style scoped lang="scss">
.task-tools { margin-top: var(--mobile-space-3); display: flex; flex-direction: column; gap: var(--mobile-space-2); }
.task-list { margin-top: var(--mobile-space-3); display: flex; flex-direction: column; gap: var(--mobile-space-2); }
.loading { min-height: 280rpx; margin-top: var(--mobile-space-3); display: flex; align-items: center; justify-content: center; font-size: var(--mobile-type-label); }
</style>
