import { ApiRequestError, createSupabaseRest } from '@mobile-core/supabase-rest'
export { ApiRequestError, getUserFacingErrorMessage as getErrorMessage } from '@mobile-core/supabase-rest'
export { toCamelKey, toSnakeKey, keysToCamel, keysToSnake, buildQuery, restPath } from '@mobile-core/supabase-rest'
import type { Session } from './types'

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY

const WECHAT_PHONE_AUTH_PATH = '/functions/v1/mobile-wechat-auth'
const client = createSupabaseRest<Session>(SUPABASE_URL, SUPABASE_KEY)
export const { request, rpc, refreshToken, signOut, getStoragePublicUrl } = client

export async function passwordLogin(account: string, password: string) {
  const identifier = account.trim()
  if (identifier.includes('@')) {
    await request('/functions/v1/check_user_status', { method: 'POST', body: { email: identifier.toLowerCase() } })
    return request<Session>('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: identifier.toLowerCase(), password } })
  }
  const payload = await request<{ session?: Session } | Session>('/functions/v1/login-with-phone', { method: 'POST', body: { phone: identifier, password } })
  return ('session' in payload && payload.session ? payload.session : payload) as Session
}

export async function wechatPhoneLogin(phoneCode: string) {
  const session = await request<Session>(WECHAT_PHONE_AUTH_PATH, {
    method: 'POST',
    body: { app: 'smis', phoneCode }
  })
  if (typeof session?.access_token !== 'string' || !session.access_token ||
    typeof session.refresh_token !== 'string' || !session.refresh_token ||
    typeof session.user?.id !== 'string' || !session.user.id) {
    throw new ApiRequestError({ code: 'invalid_session' }, '手机一键登录未完成，请重试或使用密码登录')
  }
  return session
}

export async function bindWechatPhoneNumber(phoneCode: string, token: string): Promise<{ bound: true }> {
  const response = await request<{ bound?: boolean }>(WECHAT_PHONE_AUTH_PATH, {
    method: 'POST',
    body: { app: 'smis', phoneCode, action: 'bind' },
    token
  })
  if (response?.bound !== true) throw new ApiRequestError({ code: 'WECHAT_PHONE_UNAVAILABLE' })
  return { bound: true }
}

export async function uploadFile(filePath: string, token: string, folder = 'smis/mobile') {
  const cleanPath = filePath.split('?')[0] || filePath
  const rawExtension = cleanPath.includes('.') ? cleanPath.slice(cleanPath.lastIndexOf('.') + 1).toLowerCase() : 'jpg'
  const ext = ['jpg', 'jpeg', 'png', 'webp', 'heic'].includes(rawExtension) ? rawExtension : 'jpg'
  const objectPath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`
  const result = await client.uploadFileToStorage('attachments', objectPath, filePath, token, {
    upsert: false, fallback: '图片上传失败'
  })
  return result.publicUrl
}
