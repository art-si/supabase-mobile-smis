import { ref, shallowRef } from 'vue'
import { createSessionTask } from '@mobile-core/session-snapshot'

/** Reporting options and dictionaries share the lifetime of the verified employee. */
export function useReportingData<T extends object>(read: (token: string) => Promise<T>) {
  const data = shallowRef<T | null>(null)
  const loading = ref(false)
  const task = createSessionTask<T | null>()
  let revision = 0

  function replace(value: T | null) {
    revision++
    data.value = value
    loading.value = false
  }

  async function load(token: string, force = false) {
    if (!token) return null
    if (data.value && !force && !loading.value) return data.value
    const expected = revision
    return task(expected, async () => {
      loading.value = true
      try {
        const result = await read(token)
        if (expected !== revision) return null
        data.value = result
        return result
      } catch (error) {
        if (expected !== revision) return null
        throw error
      } finally {
        if (expected === revision) loading.value = false
      }
    })
  }

  return { data, loading, load, replace, clear: () => replace(null) }
}
