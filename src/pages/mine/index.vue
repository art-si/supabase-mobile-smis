<script setup lang="ts">
import { UserFacingError } from '@mobile-core/user-facing-error'
import { computed, ref } from 'vue'
import MobileAccountOverview from '@mobile-core/components/MobileAccountOverview.vue'
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'
import { themePreset } from '@mobile-core/theme'
import SmisPrivacySheet from '@/components/business/SmisPrivacySheet.vue'
import { onShow } from '@dcloudio/uni-app'
import MobileAccountIdentity from '@mobile-core/components/MobileAccountIdentity.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileSignOutDialog from '@mobile-core/components/MobileSignOutDialog.vue'
import { usePageTheme } from '@/composables/usePageTheme'
import SmisBottomNav from '@/components/business/SmisBottomNav.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileSectionHeading from '@mobile-core/components/MobileSectionHeading.vue'
import MobileTopBar from '@mobile-core/components/MobileTopBar.vue'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import { useSceneMotion } from '@mobile-core/native-motion'
// #ifdef MP-WEIXIN
import MobileWechatPhoneBinding from '@mobile-core/components/MobileWechatPhoneBinding.vue'
import { isWechatPhoneLoginEnabled } from '@mobile-core/wechat-phone-login'
// #endif
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'
import { bindWechatPhoneNumber, getErrorMessage } from '@/api/supabase'

const { theme, themeName } = usePageTheme()
const sceneMotion = useSceneMotion(() => 'mine')
const preset = computed(() => themePreset(theme.preset))
const privacyVisible = ref(false)
const profileVisible = ref(false)
const auth = useAuthStore()
const profile = useProfileStore()
const loading = ref(false)
const loadError = ref('')
const logoutVisible = ref(false)

const links = [
  { name: '我的排班', icon: 'schedule', url: '/pages/schedule/index' },
  { name: '安全消息', icon: 'message', url: '/pages/messages/index' }
] as const

async function load() {
  if (loading.value || !(await auth.ensureValidSession())) return
  loading.value = true
  loadError.value = ''
  try { await profile.load(auth.token, true) }
  catch (error) { loadError.value = getErrorMessage(error) }
  finally { loading.value = false }
}
// #ifdef MP-WEIXIN
async function bindWechatPhone(phoneCode: string) {
  if (!(await auth.ensureValidSession())) throw new UserFacingError('登录已过期，请重新登录')
  await bindWechatPhoneNumber(phoneCode, auth.token)
}
// #endif
function open(url: string) { uni.navigateTo({ url }) }
onShow(load)
</script>
<template>
  <wd-config-provider :theme="themeName">
    <MobileWorkspace container-class="page-shell page-shell--tabbed mobile-page mobile-business-account" protect-weixin-capsule>
      <MobileTopBar capsule="always" title="我的" />
      <view :style="sceneMotion" class="page-body page-body--tabbed" role="main">
        <MobileAccountOverview
          :name="profile.profile?.employeeName || '安全生产用户'"
          :detail="profile.profile?.employeeNo || auth.user?.email || auth.user?.phone || '账号已登录'"
          :initials="Boolean(profile.profile?.employeeName)"
          :loading="loading && !profile.profile" :error="loadError"
          :theme-name="preset.name" :theme-color="preset.color" appearance-label="外观设置"
          :can-open-profile="Boolean(profile.profile)" :can-sign-out="auth.isLoggedIn"
          @profile="profileVisible = true" @appearance="open('/pages/settings/index')"
          @retry="load" @sign-out="logoutVisible = true"
        >
          <template #services>
            <view v-if="profile.profile && !profile.profile.isEmployeeLinked" class="link-warning mobile-inline-pair mobile-inline-pair--start">
              <view class="mobile-inline-pair__icon" aria-hidden="true"><MobileIcon name="notice" size="1em" /></view>
              <text class="mobile-inline-pair__label">当前账号未关联员工档案，排班与现场任务可能不可用，请联系管理员在 Web 端绑定。</text>
            </view>
            <view class="mine-services mobile-group-section">
              <MobileSectionHeading title="常用服务" />
              <view class="mobile-group account-links">
                <MobileAction v-for="link in links" :key="link.url" class="mobile-row mobile-business-account__row" @click="open(link.url)">
                  <view class="mobile-row__icon" aria-hidden="true"><MobileIcon :name="link.icon" size="17px" /></view>
                  <view class="mobile-row__body"><text class="mobile-row__label">{{ link.name }}</text></view>
                  <MobileIcon class="mobile-row__chevron" name="chevron" size="14px" aria-hidden="true" />
                </MobileAction>
              </view>
            </view>
          </template>
          <template #settings>
            <MobileAction class="mobile-row mobile-business-account__row" @click="privacyVisible = true">
              <view class="mobile-row__icon" aria-hidden="true"><MobileIcon name="shield" size="17px" /></view>
              <view class="mobile-row__body"><text class="mobile-row__label">隐私与权限</text></view>
              <MobileIcon class="mobile-row__chevron" name="chevron" size="14px" aria-hidden="true" />
            </MobileAction>
            <!-- #ifdef MP-WEIXIN -->
            <MobileWechatPhoneBinding v-if="isWechatPhoneLoginEnabled && auth.isLoggedIn" :bind-phone="bindWechatPhone" />
            <!-- #endif -->
          </template>
        </MobileAccountOverview>
      </view>
      <SmisBottomNav active="mine" />
      <MobileBottomSheet v-model="profileVisible" title="个人资料" close-label="关闭个人资料" compact-title>
        <MobileAccountIdentity v-if="profile.profile" :name="profile.profile.employeeName || '安全生产用户'"
          :detail="profile.profile.employeeNo" :initials="Boolean(profile.profile.employeeName)">
          <template #details>
            <view class="mobile-row mobile-row--static">
              <view class="mobile-row__body">
                <text class="mobile-row__label">所属组织</text>
                <text class="mobile-row__detail">{{ profile.profile.organizationName || '未绑定组织' }}</text>
              </view>
            </view>
            <view class="mobile-row mobile-row--static">
              <view class="mobile-row__body">
                <text class="mobile-row__label">联系电话</text>
                <text class="mobile-row__detail">{{ profile.profile.phone || '未登记' }}</text>
              </view>
            </view>
          </template>
        </MobileAccountIdentity>
      </MobileBottomSheet>
      <SmisPrivacySheet v-model="privacyVisible" />
      <MobileSignOutDialog v-model="logoutVisible" :sign-out="auth.logout" />
    </MobileWorkspace>
  </wd-config-provider>
</template>
<style scoped lang="scss">
.mine-services, .link-warning { margin-top: var(--mobile-business-account-stack); }
.link-warning { --mobile-inline-pair-gap: var(--mobile-space-2); --mobile-inline-pair-leading: 1.6; padding: var(--mobile-space-3); border-radius: var(--mobile-control-radius); background: var(--smis-orange-soft); color: var(--mobile-workspace-ink, var(--smis-text-strong)); font-size: var(--mobile-type-label); }
.link-warning .mobile-inline-pair__icon { color: var(--smis-orange-strong); }
</style>
