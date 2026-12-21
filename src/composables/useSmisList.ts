import { ref, shallowRef } from 'vue'
import { onReachBottom, onShow } from '@dcloudio/uni-app'
import { useOffsetList } from '@mobile-core/offset-list'
import { usePullDownRefresh } from '@mobile-core/pull-down-refresh'
import { getErrorMessage } from '@/api/supabase'
import { useAuthStore } from '@/stores/auth'

const pageSize = 15
type Filters<Status> = { keyword: string; status?: Status; from: number; to: number }

export function useSmisList<Row extends { id: string }, Overview, Status extends string>(
  read: (token: string, filters: Filters<Status>) => Promise<{ records: Row[]; total: number; overview: Overview }>
) {
  const auth = useAuthStore()
  const keyword = ref('')
  const status = shallowRef<Status | ''>('')
  const searchTerm = ref('')
  const list = useOffsetList<Row, Overview>(async (from, current) => {
    const filters = { keyword: searchTerm.value, status: status.value || undefined, from, to: from + pageSize - 1 }
    if (!(await auth.ensureValidSession()) || !current()) return
    const data = await read(auth.token, filters)
    if (keyword.value.trim() === filters.keyword) return data
  }, undefined, cause => keyword.value.trim() === searchTerm.value ? getErrorMessage(cause) : '')

  const refresh = () => list.reload(true)
  function search(value: string) {
    if (searchTerm.value !== value) list.reset()
    searchTerm.value = value
    void refresh()
  }
  function select(value: Status | '') {
    if (status.value !== value) list.reset()
    status.value = value
    void refresh()
  }
  onShow(refresh)
  usePullDownRefresh(refresh, () => !list.busy.value)
  onReachBottom(() => { void list.append(true) })
  return { ...list, keyword, searchTerm, status, refresh, search, select }
}
