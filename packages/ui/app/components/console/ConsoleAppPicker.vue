<template>
  <VAutocomplete
    v-model="selected"
    v-model:search="search"
    :items="filteredItems"
    :loading="loading"
    :label="label || t('console.search-apps')"
    item-value="_id"
    :item-title="formatTitle"
    multiple
    chips
    closable-chips
    clearable
    clear-on-select
    hide-selected
    no-filter
    hide-details
    variant="outlined"
    density="compact"
    @focus="onFocus"
  >
    <template #item="{ props: itemProps, item }">
      <VListItem v-bind="itemProps" :title="formatTitle(item)" :subtitle="item._id">
        <template v-if="item.disabled" #append>
          <VChip size="x-small" color="error" :text="t('actions.disable')" />
        </template>
      </VListItem>
    </template>
  </VAutocomplete>
</template>

<script setup lang="ts">
import type { IAppSummary } from '@uaaa/server'

const props = defineProps<{
  label?: string
  excludeIds?: string[]
}>()

const selected = defineModel<string[]>({ default: () => [] })
const { t } = useI18n()
const errToast = useErrorToast()

const search = ref('')
const loading = ref(false)
const items = ref<IAppSummary[]>([])
const itemCache = ref<Record<string, IAppSummary>>({})
let requestSeq = 0

const excludeSet = computed(() => new Set(props.excludeIds ?? []))

const filteredItems = computed(() => {
  const map = new Map<string, IAppSummary>()
  for (const id of selected.value) {
    const cached = itemCache.value[id]
    if (cached) map.set(id, cached)
  }
  for (const item of items.value) {
    if (!excludeSet.value.has(item._id) || selected.value.includes(item._id)) {
      map.set(item._id, item)
    }
  }
  return [...map.values()]
})

function formatTitle(app: IAppSummary) {
  return app.name ? `${app.name} (${app._id})` : app._id
}

async function fetchApps(query: string, seq: number) {
  loading.value = true
  try {
    const resp = await api.console.app.$get({
      query: {
        skip: '0',
        limit: '20',
        count: '0',
        ...(query.trim() ? { search: query.trim() } : {})
      }
    })
    await api.checkResponse(resp)
    const { apps } = await resp.json()
    if (seq !== requestSeq) return
    const summaries: IAppSummary[] = apps.map((a) => ({
      _id: a._id,
      name: a.name,
      description: a.description,
      disabled: a.disabled
    }))
    items.value = summaries
    for (const app of summaries) {
      itemCache.value[app._id] = app
    }
  } catch (e) {
    if (seq === requestSeq) errToast.notify(e)
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

const debouncedFetch = useDebounceFn((q: string, seq: number) => {
  if (seq !== requestSeq) return
  fetchApps(q, seq)
}, 250)

watch(search, (val) => {
  const seq = ++requestSeq
  debouncedFetch(val ?? '', seq)
})

function onFocus() {
  if (!items.value.length) {
    fetchApps(search.value, ++requestSeq)
  }
}
</script>
