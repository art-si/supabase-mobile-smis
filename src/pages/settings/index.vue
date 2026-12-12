<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import MobileAppearanceSettings from '@mobile-core/components/MobileAppearanceSettings.vue'
import MobileTopBar from '@mobile-core/components/MobileTopBar.vue'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import { usePageTheme } from '@/composables/usePageTheme'
import { useAuthStore } from '@/stores/auth'

const { theme, themeName } = usePageTheme()
const auth = useAuthStore()
onShow(() => { void auth.ensureValidSession() })
</script>

<template>
  <wd-config-provider :theme="themeName">
    <MobileWorkspace container-class="page-shell mobile-page mobile-business-account mobile-business-account--detail">
      <MobileTopBar capsule="always" title="外观设置" show-back />
      <view class="page-body" role="main">
        <MobileAppearanceSettings
          show-mode :show-hint="false"
          :model-value="theme.preset"
          :persist-preset="theme.selectPreset"
        />
      </view>
    </MobileWorkspace>
  </wd-config-provider>
</template>
