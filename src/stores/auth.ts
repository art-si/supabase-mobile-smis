import { defineStore } from 'pinia'
import { useBusinessAuth } from '@mobile-core/business-auth'
import { passwordLogin, refreshToken, signOut, SUPABASE_URL, wechatPhoneLogin } from '@/api/supabase'
import { getReportingOptions } from '@/api/smis'
import { listDictionaries } from '@/api/dictionary'
import { useDictionaryStore } from './dictionary'
import { useProfileStore } from './profile'

export const useAuthStore = defineStore('auth', () => useBusinessAuth({
  app: 'smis',
  api: SUPABASE_URL,
  storageKey: 'smis-mobile-session',
  password: passwordLogin,
  phone: wechatPhoneLogin,
  refresh: refreshToken,
  revoke: signOut,
  async verify(token) {
    const [options, dictionaries] = await Promise.all([getReportingOptions(token), listDictionaries(token)])
    return () => {
      useProfileStore().$patch({ options })
      useDictionaryStore().$patch({ ...dictionaries, loaded: true })
    }
  },
  clear() {
    useDictionaryStore().clear()
    useProfileStore().clear()
  }
}))
