<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import MobileLogin from '@mobile-core/components/MobileLogin.vue'
import { isWechatPhoneLoginEnabled, wechatPhoneLoginError } from '@mobile-core/wechat-phone-login'
import { getErrorMessage } from '@/api/supabase'
import { usePageTheme } from '@/composables/usePageTheme'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'

const { themeName } = usePageTheme()
const auth = useAuthStore()
const profile = useProfileStore()

const brand = { name: 'SMIS 安全生产', badge: '', title: '账号登录', description: '' }
const artwork = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/') + 'static/smis-auth-art.svg'

function openHome() {
  uni.reLaunch({ url: '/pages/home/index' })
}

onLoad(() => {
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
  <MobileWorkspace container-class="page-shell" protect-weixin-capsule>
    <MobileLogin
      presentation="workbench"
      :backdrop-src="artwork"
      :theme-name="themeName"
      theme-scope="smis"
      :brand="brand"
      account-label="手机号或邮箱"
      account-placeholder="请输入手机号或邮箱"
      remember-key="smis-mobile-account"
      forgot-password-text="安全生产账号由系统管理员管理，请联系管理员重置密码。"
      :authenticate="authenticate"
      :authenticate-phone="isWechatPhoneLoginEnabled ? auth.loginWithWechatPhone : undefined"
      :explain-error="explainError"
      @success="openHome"
    />
  </MobileWorkspace>
</template>
