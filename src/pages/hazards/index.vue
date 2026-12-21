<script setup lang="ts">
import MobileMetricGrid from '@mobile-core/components/MobileMetricGrid.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileLoadingStatus from '@mobile-core/components/MobileLoadingStatus.vue'

import { usePageTheme } from '@/composables/usePageTheme'
import { useSmisList } from '@/composables/useSmisList'
import MobileTopBar from '@mobile-core/components/MobileTopBar.vue'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import SmisStatusTag from '@/components/business/SmisStatusTag.vue'
import MobileEmptyState from '@mobile-core/components/MobileEmptyState.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileSearch from '@mobile-core/components/MobileSearch.vue'
import MobileSegmented from '@mobile-core/components/MobileSegmented.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import { listHazards } from '@/api/smis'
import type { HazardOverview, HazardRecord, HazardStatus } from '@/api/types'
import { formatDate, hazardLevelBadge } from '@/utils/format'

const { themeName } = usePageTheme()

const {
  keyword, searchTerm, status, records: rows, total, overview, busy: loading, moreBusy: loadingMore,
  error: loadError, moreError, hasMore, search, select, refresh, append
} = useSmisList<HazardRecord, HazardOverview, HazardStatus>(listHazards)
const tabs: Array<{ value: HazardStatus | ''; label: string }> = [
  { value: '', label: '全部' },
  { value: 'pending_approval', label: '待核准' },
  { value: 'rectifying', label: '整改中' },
  { value: 'pending_acceptance', label: '待验收' },
  { value: 'completed', label: '已完成' }
]

function openDetail(id: string) { uni.navigateTo({ url: `/pages/hazards/detail?id=${id}` }) }
function openReport() { uni.navigateTo({ url: '/pages/quick-report/index' }) }

</script>

<template>
<wd-config-provider :theme="themeName">
  <MobileWorkspace container-class="page-shell">
    <MobileTopBar capsule="always" title="隐患治理" show-back />
    <view class="page-body hazard-body" role="main">
      <MobileLoadError v-if="loadError" :message="loadError" @retry="refresh" />
      <MobileMetricGrid :items="[{ label: '全部隐患', value: overview?.total ?? '—' }, { label: '整改中', value: overview?.rectifying ?? '—' }, { label: '待验收', value: overview?.pendingAcceptance ?? '—', tone: 'warning' }]" />

      <view class="hazard-tools">
        <MobileSearch v-model="keyword" name="hazard-keyword" label="搜索隐患" placeholder="输入隐患编号" live liquid @search="search" />
        <MobileSegmented label="筛选隐患状态" :model-value="status" :options="tabs" @update:model-value="select" />
      </view>

      <view v-if="loading" class="loading"><MobileLoadingStatus label="正在同步隐患台账…" /></view>
      <view v-else-if="rows.length" class="hazard-list">
        <MobileAction v-for="item in rows" :key="item.id" class="hazard surface-card" @click="openDetail(item.id)">
          <view class="hazard__head mobile-card-identity">
            <view class="hazard__identity mobile-card-identity__main">
              <view class="hazard__level">{{ hazardLevelBadge(item.hazardLevel) }}</view>
              <view><text translate="no">{{ item.hazardNo }}</text><text class="small">{{ formatDate(item.reportedAt, true) }}</text></view>
            </view>
            <SmisStatusTag :status="item.status" />
          </view>
          <text class="hazard__desc line-clamp-2">{{ item.description }}</text>
          <view class="hazard__place mobile-inline-pair mobile-inline-pair--start">
            <view class="mobile-inline-pair__icon" aria-hidden="true"><MobileIcon name="location" size="1em" align-to-label /></view>
            <text class="line-clamp-2">{{ item.location }}</text>
          </view>
          <view class="hazard__foot">
            <view class="hazard__people">
              <text>上报：{{ item.reporterEmployeeName || '—' }}</text>
              <text v-if="item.rectificationResponsibleEmployeeName">整改：{{ item.rectificationResponsibleEmployeeName }}</text>
            </view>
            <MobileIcon name="chevron" size="1em" aria-hidden="true" />
          </view>
        </MobileAction>
        <MobileListFooter
          :loading="loadingMore" :finished="!hasMore" :count="rows.length" :total="total"
          :can-load-more="!loadError && !moreError && hasMore" :error="moreError || undefined"
          error-title="无法加载更多隐患" @more="append()"
        />
      </view>
      <MobileEmptyState
        v-else-if="!loadError" icon="hazard" title="暂无隐患记录"
        :description="searchTerm || status ? '试试更换关键词或隐患状态' : '发现现场隐患时，可拍照记录并立即上报'"
      >
        <MobileAction v-if="!searchTerm && !status" class="smis-secondary-action" @click="openReport">随手拍上报</MobileAction>
      </MobileEmptyState>
    </view>
  </MobileWorkspace>
</wd-config-provider>
</template>

<style scoped lang="scss">
.hazard-tools { margin-top: var(--mobile-space-3); display: flex; flex-direction: column; gap: var(--mobile-space-2); }
.loading { min-height: 280rpx; display: flex; align-items: center; justify-content: center; font-size: var(--mobile-type-label); }
.hazard-list { margin-top: var(--mobile-space-3); display: flex; flex-direction: column; gap: var(--mobile-space-2); }
.hazard { width: 100%; min-width: 0; margin: 0; padding: var(--mobile-space-3); text-align: left; overflow: hidden; }
.hazard__identity { display: flex; align-items: center; gap: var(--mobile-space-2); }
.hazard__level { width: 58rpx; height: 58rpx; flex: 0 0 58rpx; border-radius: var(--mobile-control-radius); color: var(--smis-orange-strong); background: var(--smis-orange-soft); font-size: var(--mobile-type-name); font-weight: var(--mobile-font-bold); display: flex; align-items: center; justify-content: center; }
.hazard__identity > view:nth-child(2) { min-width: 0; flex: 1; display: flex; flex-direction: column; overflow-wrap: anywhere; }
.hazard__identity text { font-size: var(--mobile-type-label); font-weight: var(--mobile-font-bold); }
.hazard__head .small { margin-top: 4rpx; color: var(--smis-muted); font-size: var(--mobile-type-label); font-weight: 500; }
.hazard__desc { margin-top: var(--mobile-space-2); font-size: var(--mobile-type-name); line-height: 1.5; font-weight: var(--mobile-font-bold); overflow-wrap: anywhere; }
.hazard__place { margin-top: var(--mobile-space-2); color: var(--smis-text-secondary); font-size: var(--mobile-type-label); display: flex; }
.hazard__foot { margin-top: var(--mobile-space-2); padding-top: var(--mobile-space-2); border-top: var(--mobile-hairline) solid var(--smis-line); color: var(--smis-muted); font-size: var(--mobile-type-label); display: flex; align-items: center; gap: var(--mobile-space-1); }
.hazard__people { min-width: 0; flex: 1; display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--mobile-space-1) var(--mobile-space-2); overflow-wrap: anywhere; }
</style>
