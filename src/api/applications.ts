import { UserFacingError } from '@mobile-core/user-facing-error'
import { directoryRequest, parseApplicationDirectory } from '@mobile-core/application-directory'
import { useAuthStore } from '@/stores/auth'
import { request } from './supabase'

export async function loadApplications() {
  const auth = useAuthStore()
  if (!await auth.ensureValidSession()) throw new UserFacingError('请重新登录')
  const token = auth.token
  const rows = await request<unknown>('/rest/v1/rpc/get_accessible_applications', {
    method: 'POST', token, body: directoryRequest(),
  })
  if (token !== auth.token) throw new UserFacingError('登录状态已变更')
  return parseApplicationDirectory(rows)
}
