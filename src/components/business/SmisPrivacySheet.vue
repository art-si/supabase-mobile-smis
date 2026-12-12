<script setup lang="ts">
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'

const visible = defineModel<boolean>({ required: true })
const items = [
  { title: '账号与权限', text: '员工资料和业务权限与 Web 端同步。勾选“记住账号”会在本机保存登录账号，不保存密码。' },
  { title: '现场位置', text: '随手拍中可手动填写位置。点“采集位置”时会请求定位权限，用于填写现场地址。' },
  // #ifdef H5
  { title: '地图服务', text: '启用高德地图服务时，定位坐标会发送给高德，用于查询地址和显示地图。' },
  // #endif
  { title: '现场照片', text: '拍摄或选择照片后会立即上传，用于隐患上报、巡检、整改与验收。请避开无关人员和敏感信息。' }
]
</script>

<template>
  <MobileBottomSheet v-model="visible" title="隐私与权限" close-label="关闭隐私与权限" compact-title>
    <view class="usage">
      <view v-for="item in items" :key="item.title" class="mobile-row mobile-row--static">
        <view class="mobile-row__body">
          <text class="mobile-row__label">{{ item.title }}</text>
          <text class="mobile-row__detail">{{ item.text }}</text>
        </view>
      </view>
    </view>
  </MobileBottomSheet>
</template>

<style scoped>
.usage { padding-bottom: var(--mobile-space-4); }
.usage .mobile-row__detail {
  display: block;
  white-space: normal;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
</style>
