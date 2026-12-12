import { readWebDictionaryTable } from '@mobile-core/web-dictionary'
import { keysToCamel, request } from './supabase'

export interface DictionaryType { id: string; code: string; name: string }
export interface DictionaryEntry { id: string; typeId: string; value: string; label: string; color?: string; tagType?: string }

export async function listDictionaries(token: string) {
  const read = (path: string) => request<unknown>(path, { token })
  const [types, entries] = await Promise.all([
    readWebDictionaryTable(read, 'sys_dict_type', 'id,code,name'),
    readWebDictionaryTable(read, 'sys_dictionary', 'id,type_id,value,label,color,tag_type')
  ])
  return { types: keysToCamel<DictionaryType[]>(types), entries: keysToCamel<DictionaryEntry[]>(entries) }
}
