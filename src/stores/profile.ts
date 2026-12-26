import { defineStore } from 'pinia'
import { computed } from 'vue'
import { getReportingOptions } from '@/api/smis'
import { useReportingData } from './reporting-data'

export const useProfileStore = defineStore('profile', () => {
  const { data: options, ...resource } = useReportingData(getReportingOptions)
  const profile = computed(() => options.value?.profile || null)
  return { options, profile, ...resource }
})
