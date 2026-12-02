<template>
  <VAutocomplete
    v-model="selected"
    v-model:search="search"
    :items="filteredItems"
    :loading="loading"
    :label="label || t('console.search-users')"
    :placeholder="t('console.search-users-placeholder')"
    item-value="_id"
    :item-title="formatTitle"
    multiple
    chips
    closable-chips
    clearable
    no-filter
    hide-details
    variant="outlined"
    density="compact"
    @focus="onFocus"
  >
    <template #item="{ props: itemProps, item }">
      <VListItem v-bind="itemProps" :title="formatTitle(item)" :subtitle="formatSubtitle(item)">
        <template v-if="item.disabled" #append>
          <VChip size="x-small" color="error" :text="t('actions.disable')" />
        </template>
      </VListItem>
    </template>
  </VAutocomplete>
</template>

<script setup lang="ts">
import type { IUserSummary } from '@uaaa/server'

const props = defineProps<{
  label?: string
  excludeIds?: string[]
}>()

const selected = defineModel<string[]>({ default: () => [] })
const { t } = useI18n()
const errToast = useErrorToast()

const search = ref('')
const loading = ref(false)
const items = ref<IUserSummary[]>([])
const itemCache = ref<Record<string, IUserSummary>>({})

const excludeSet = computed(() => new Set(props.excludeIds ?? []))

const filteredItems = computed(() => {
  const map = new Map<string, IUserSummary>()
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

function formatTitle(user: IUserSummary) {
  if (user.username && user.realname) return `${user.username} (${user.realname})`
  return user.username || user.realname || user._id
}

function formatSubtitle(user: IUserSummary) {
  return [user._id, user.email].filter(Boolean).join(' · ')
}

async function fetchUsers(query: string) {
  loading.value = true
  try {
    const trimmed = query.trim()
    const resp = await api.console.user.$get({
      query: {
        skip: '0',
        limit: '20',
        count: '0',
        ...(trimmed ? { search: trimmed } : {})
      }
    })
    await api.checkResponse(resp)
    const data = await resp.json()
    const users: IUserSummary[] = data.users.map((u) => ({
      _id: u._id,
      username: u.claims?.username?.value,
      realname: u.claims?.realname?.value,
      email: u.claims?.email?.value,
      disabled: u.disabled ? true : undefined
    }))
    items.value = users
    for (const user of users) {
      itemCache.value[user._id] = user
    }
  } catch (e) {
    errToast.notify(e)
  } finally {
    loading.value = false
  }
}

const debouncedFetch = useDebounceFn((q: string) => {
  fetchUsers(q)
}, 250)

watch(search, (val) => {
  debouncedFetch(val ?? '')
})

function onFocus() {
  if (!items.value.length) {
    fetchUsers(search.value)
  }
}
</script>
