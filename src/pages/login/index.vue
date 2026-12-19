<script setup lang="ts">
import { staticAsset } from '@mobile-core/static-asset'
import { ref } from 'vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileAuthMark from '@mobile-core/components/MobileAuthMark.vue'
import SmisPrivacySheet from '@/components/business/SmisPrivacySheet.vue'
import { onLoad } from '@dcloudio/uni-app'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import MobileLogin from '@mobile-core/components/MobileLogin.vue'
import MobileWorkspaceLogin from '@mobile-core/components/MobileWorkspaceLogin.vue'
import { workspaceAccount } from '@mobile-core/workspace-account'
import { isWechatPhoneLoginEnabled, wechatPhoneLoginError } from '@mobile-core/wechat-phone-login'
import { getErrorMessage } from '@/api/supabase'
import { usePageTheme } from '@/composables/usePageTheme'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'

const { theme, themeName } = usePageTheme()
const privacyVisible = ref(false)
const auth = useAuthStore()
const fromWorkspace = workspaceAccount()
const profile = useProfileStore()

const brand = { name: 'SMIS 安全生产', badge: '', title: '账号登录', description: '' }

function openHome() {
  uni.reLaunch({ url: '/pages/workbench/index' })
}

onLoad(() => {
  if (fromWorkspace) return
  auth.hydrate()
  if (auth.isLoggedIn) openHome()
})

async function authenticate(account: string, password: string) {
  await auth.login(account, password)
  await profile.load(auth.token, true)
}

function explainError(error: unknown, channel?: 'phone') {
  if (channel === 'phone') return wechatPhoneLoginError(error)
  return getErrorMessage(error, '登录失败，请稍后重试')
}
</script>

<template>
  <MobileWorkspace :container-class="['page-shell mobile-workbench-auth', 'smis-theme-' + theme.preset]" scroll-body-id="smis-login-body" protect-weixin-capsule>
    <MobileWorkspaceLogin v-if="fromWorkspace" name="安全生产管理" :mark="staticAsset('favicon.svg')" :enter="auth.enterFromWorkspace" @success="openHome" />
    <MobileLogin v-else
      presentation="workbench"
      :backdrop-src="staticAsset('smis-auth-art.svg')"
      :theme-name="themeName"
      theme-scope="smis"
      :brand="brand"
      account-label="手机号或邮箱"
      account-placeholder="手机号或邮箱"
      remember-key="smis-mobile-account"
      forgot-password-text="安全生产账号由系统管理员管理，请联系管理员重置密码。"
      :authenticate="authenticate"
      :authenticate-phone="isWechatPhoneLoginEnabled ? auth.loginWithWechatPhone : undefined"
      :explain-error="explainError"
      @success="openHome"
    >
      <template #logo>
        <MobileAuthMark :fallback="staticAsset('favicon.svg')" />
      </template>
      <template #login-options>
        <MobileAction variant="link" @click="privacyVisible = true">隐私与权限</MobileAction>
      </template>
    </MobileLogin>
    <SmisPrivacySheet v-model="privacyVisible" />
  </MobileWorkspace>
</template>
