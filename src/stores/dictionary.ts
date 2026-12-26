import { defineStore } from 'pinia'
import { computed } from 'vue'
import { listDictionaries } from '@/api/dictionary'
import { useReportingData } from './reporting-data'

export const useDictionaryStore = defineStore('dictionary', () => {
  const resource = useReportingData(listDictionaries)
  const types = computed(() => resource.data.value?.types ?? [])
  const entries = computed(() => resource.data.value?.entries ?? [])
  const loaded = computed(() => resource.data.value !== null)
  const typeIdByCode = computed(() => Object.fromEntries(types.value.map(item => [item.code, item.id])))

  function label(typeCode: string, value?: string | null, fallback = '--') {
    if (!value) return fallback
    const typeId = typeIdByCode.value[typeCode]
    return entries.value.find(item => item.typeId === typeId && item.value === value)?.label || value
  }
  function labelAny(typeCodes: string[], value?: string | null, fallback = '--') {
    if (!value) return fallback
    for (const code of typeCodes) {
      const name = label(code, value, '')
      if (name && name !== value) return name
    }
    return value
  }
  return { ...resource, types, entries, loaded, typeIdByCode, label, labelAny }
})
