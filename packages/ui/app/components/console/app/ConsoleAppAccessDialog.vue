<template>
  <VDialog v-model="model" max-width="900" scrollable>
    <VCard>
      <VCardTitle class="d-flex align-center">
        <VIcon icon="mdi-shield-account-outline" class="mr-2" />
        {{ t('console.app-access-title', { app: props.appName || props.appId }) }}
        <code class="text-caption ml-2 text-medium-emphasis">{{ props.appId }}</code>
        <VSpacer />
        <VBtn icon="mdi-close" variant="text" @click="model = false" />
      </VCardTitle>

      <VTabs v-model="tab" grow>
        <VTab value="whitelist">
          {{ t('console.whitelist') }}
          <VChip
            size="x-small"
            class="ml-2"
            :color="whitelistEnabled ? 'primary' : 'default'"
            :text="whitelistEnabled ? String(whitelistCount) : t('console.off')"
          />
        </VTab>
        <VTab value="blacklist">
          {{ t('console.blacklist') }}
          <VChip
            v-if="blacklistCount"
            size="x-small"
            class="ml-2"
            color="error"
            :text="String(blacklistCount)"
          />
        </VTab>
      </VTabs>

      <VDivider />

      <VCardText style="min-height: 420px">
        <div v-if="loadingMeta" class="d-flex justify-center align-center" style="height: 300px">
          <VProgressCircular indeterminate />
        </div>

        <VTabsWindow v-else v-model="tab">
          <!-- Whitelist Tab -->
          <VTabsWindowItem value="whitelist">
            <div class="d-flex align-center justify-space-between mb-3">
              <VSwitch
                :model-value="whitelistEnabled"
                :label="t('console.enable-whitelist')"
                color="primary"
                hide-details
                :loading="submitting"
                @update:model-value="onToggleWhitelist"
              />
            </div>

            <VAlert
              :type="whitelistEnabled ? 'warning' : 'info'"
              variant="tonal"
              density="compact"
              class="mb-4"
              :text="
                whitelistEnabled
                  ? t('console.whitelist-enabled-hint')
                  : t('console.whitelist-disabled-hint')
              "
            />

            <div class="d-flex align-center ga-2 mb-4">
              <ConsoleUserPicker
                v-model="selectedWhitelistUsers"
                class="flex-1"
                :exclude-ids="(whitelistData ?? []).map((u) => u._id)"
              />
              <VBtn
                color="primary"
                variant="tonal"
                prepend-icon="mdi-plus"
                :disabled="!selectedWhitelistUsers.length"
                :loading="submitting"
                :text="t('actions.add')"
                @click="onAddWhitelist"
              />
            </div>

            <VDataTableServer
              v-model:page="whitelistPage"
              v-model:items-per-page="whitelistPerPage"
              :headers="headers"
              :items="whitelistData ?? []"
              :items-length="whitelistCachedCount"
              :items-per-page-options="[10, 15, 30, 50, 100]"
              :loading="whitelistStatus === 'pending'"
              item-value="_id"
              density="compact"
            >
              <template #no-data>
                <div class="text-center text-medium-emphasis pa-6">
                  {{ t('console.no-whitelisted-users') }}
                </div>
              </template>
              <template #[`item._id`]="{ item }">
                <code class="text-caption">{{ item._id }}</code>
                <VChip
                  v-if="item.disabled"
                  size="x-small"
                  color="error"
                  class="ml-1"
                  :text="t('actions.disable')"
                />
              </template>
              <template #[`item.username`]="{ item }">
                {{ item.username || '—' }}
              </template>
              <template #[`item.realname`]="{ item }">
                {{ item.realname || '—' }}
              </template>
              <template #[`item.email`]="{ item }">
                {{ item.email || '—' }}
              </template>
              <template #[`item._actions`]="{ item }">
                <VBtn
                  icon="mdi-delete"
                  variant="text"
                  size="small"
                  color="error"
                  :disabled="submitting"
                  @click="onRemoveWhitelist(item._id)"
                />
              </template>
            </VDataTableServer>
          </VTabsWindowItem>

          <!-- Blacklist Tab -->
          <VTabsWindowItem value="blacklist">
            <VAlert
              type="warning"
              variant="tonal"
              density="compact"
              class="mb-4"
              :text="t('console.blacklist-hint')"
            />

            <div class="d-flex align-center ga-2 mb-4">
              <ConsoleUserPicker
                v-model="selectedBlacklistUsers"
                class="flex-1"
                :exclude-ids="(blacklistData ?? []).map((u) => u._id)"
              />
              <VBtn
                color="error"
                variant="tonal"
                prepend-icon="mdi-plus"
                :disabled="!selectedBlacklistUsers.length"
                :loading="submitting"
                :text="t('actions.add')"
                @click="onAddBlacklist"
              />
            </div>

            <VDataTableServer
              v-model:page="blacklistPage"
              v-model:items-per-page="blacklistPerPage"
              :headers="headers"
              :items="blacklistData ?? []"
              :items-length="blacklistCachedCount"
              :items-per-page-options="[10, 15, 30, 50, 100]"
              :loading="blacklistStatus === 'pending'"
              item-value="_id"
              density="compact"
            >
              <template #no-data>
                <div class="text-center text-medium-emphasis pa-6">
                  {{ t('console.no-blacklisted-users') }}
                </div>
              </template>
              <template #[`item._id`]="{ item }">
                <code class="text-caption">{{ item._id }}</code>
                <VChip
                  v-if="item.disabled"
                  size="x-small"
                  color="error"
                  class="ml-1"
                  :text="t('actions.disable')"
                />
              </template>
              <template #[`item.username`]="{ item }">
                {{ item.username || '—' }}
              </template>
              <template #[`item.realname`]="{ item }">
                {{ item.realname || '—' }}
              </template>
              <template #[`item.email`]="{ item }">
                {{ item.email || '—' }}
              </template>
              <template #[`item._actions`]="{ item }">
                <VBtn
                  icon="mdi-delete"
                  variant="text"
                  size="small"
                  color="error"
                  :disabled="submitting"
                  @click="onRemoveBlacklist(item._id)"
                />
              </template>
            </VDataTableServer>
          </VTabsWindowItem>
        </VTabsWindow>
      </VCardText>
    </VCard>
  </VDialog>
</template>

<script setup lang="ts">
import type { IUserSummary } from '@uaaa/server'

const props = defineProps<{
  appId: string
  appName?: string
}>()

const emit = defineEmits<{
  updated: []
}>()

const model = defineModel<boolean>()
const { t } = useI18n()
const toast = useToast()
const errToast = useErrorToast()

const headers = computed(() => [
  { title: t('msg.user-id'), key: '_id', sortable: false },
  { title: t('msg.username'), key: 'username', sortable: false },
  { title: t('claims.realname'), key: 'realname', sortable: false },
  { title: t('claims.email'), key: 'email', sortable: false },
  { title: t('msg.actions'), key: '_actions', align: 'end' as const, sortable: false }
])

const tab = ref<'whitelist' | 'blacklist'>('whitelist')
const loadingMeta = ref(false)
const submitting = ref(false)

const whitelistEnabled = ref(false)
const whitelistCount = ref(0)
const blacklistCount = ref(0)

const selectedWhitelistUsers = ref<string[]>([])
const selectedBlacklistUsers = ref<string[]>([])

let whitelistLoaded = false
let blacklistLoaded = false
let loadSeq = 0

const {
  page: whitelistPage,
  perPage: whitelistPerPage,
  data: whitelistData,
  cachedCount: whitelistCachedCount,
  status: whitelistStatus,
  refresh: refreshWhitelist,
  reset: resetWhitelist
} = usePagination<IUserSummary>(
  async (skip, limit, doCount) => {
    if (!props.appId) return { items: [], count: 0 }
    try {
      const resp = await api.console.app[':id'].access.whitelist.$get({
        param: { id: props.appId },
        query: { skip: '' + skip, limit: '' + limit, count: doCount ? '1' : '0' }
      })
      await api.checkResponse(resp)
      const { users, count } = await resp.json()
      return { items: users, count }
    } catch (e) {
      errToast.notify(e)
      throw e
    }
  },
  { syncRoute: false, defaultPerPage: 10, immediate: false }
)

const {
  page: blacklistPage,
  perPage: blacklistPerPage,
  data: blacklistData,
  cachedCount: blacklistCachedCount,
  status: blacklistStatus,
  refresh: refreshBlacklist,
  reset: resetBlacklist
} = usePagination<IUserSummary>(
  async (skip, limit, doCount) => {
    if (!props.appId) return { items: [], count: 0 }
    try {
      const resp = await api.console.app[':id'].access.blacklist.$get({
        param: { id: props.appId },
        query: { skip: '' + skip, limit: '' + limit, count: doCount ? '1' : '0' }
      })
      await api.checkResponse(resp)
      const { users, count } = await resp.json()
      return { items: users, count }
    } catch (e) {
      errToast.notify(e)
      throw e
    }
  },
  { syncRoute: false, defaultPerPage: 10, immediate: false }
)

async function loadMeta(seq = loadSeq) {
  if (!props.appId) return
  const resp = await api.console.app[':id'].access.$get({ param: { id: props.appId } })
  await api.checkResponse(resp)
  const data = await resp.json()
  if (seq !== loadSeq) return
  whitelistEnabled.value = data.whitelistEnabled
  whitelistCount.value = data.whitelistCount
  blacklistCount.value = data.blacklistCount
}

async function onToggleWhitelist(val: boolean | null) {
  const enabled = !!val
  const msg = enabled
    ? t('console.confirm-enable-whitelist')
    : t('console.confirm-disable-whitelist')
  if (!confirm(msg)) return
  submitting.value = true
  try {
    const resp = await api.console.app[':id'].access.whitelist.mode.$put({
      param: { id: props.appId },
      json: { enabled }
    })
    await api.checkResponse(resp)
    toast.success(t('msg.task-succeeded'))
    await Promise.all([loadMeta(), refreshWhitelist()])
    emit('updated')
  } catch (e) {
    errToast.notify(e)
  } finally {
    submitting.value = false
  }
}

async function onAddWhitelist() {
  if (!selectedWhitelistUsers.value.length) return
  if (!whitelistEnabled.value && !confirm(t('console.confirm-enable-whitelist'))) return
  submitting.value = true
  try {
    const resp = await api.console.app[':id'].access.whitelist.$post({
      param: { id: props.appId },
      json: { userIds: selectedWhitelistUsers.value }
    })
    await api.checkResponse(resp)
    selectedWhitelistUsers.value = []
    toast.success(t('msg.task-succeeded'))
    await Promise.all([loadMeta(), refreshWhitelist()])
    emit('updated')
  } catch (e) {
    errToast.notify(e)
  } finally {
    submitting.value = false
  }
}

async function onRemoveWhitelist(userId: string) {
  if (!confirm(t('console.confirm-remove-whitelist'))) return
  submitting.value = true
  try {
    const resp = await api.console.app[':id'].access.whitelist[':userId'].$delete({
      param: { id: props.appId, userId }
    })
    await api.checkResponse(resp)
    toast.success(t('msg.task-succeeded'))
    await Promise.all([loadMeta(), refreshWhitelist()])
    emit('updated')
  } catch (e) {
    errToast.notify(e)
  } finally {
    submitting.value = false
  }
}

async function onAddBlacklist() {
  if (!selectedBlacklistUsers.value.length) return
  if (!confirm(t('console.confirm-add-blacklist'))) return
  submitting.value = true
  try {
    const resp = await api.console.app[':id'].access.blacklist.$post({
      param: { id: props.appId },
      json: { userIds: selectedBlacklistUsers.value }
    })
    await api.checkResponse(resp)
    selectedBlacklistUsers.value = []
    toast.success(t('msg.task-succeeded'))
    await Promise.all([loadMeta(), refreshBlacklist()])
    emit('updated')
  } catch (e) {
    errToast.notify(e)
  } finally {
    submitting.value = false
  }
}

async function onRemoveBlacklist(userId: string) {
  if (!confirm(t('console.confirm-remove-blacklist'))) return
  submitting.value = true
  try {
    const resp = await api.console.app[':id'].access.blacklist[':userId'].$delete({
      param: { id: props.appId, userId }
    })
    await api.checkResponse(resp)
    toast.success(t('msg.task-succeeded'))
    await Promise.all([loadMeta(), refreshBlacklist()])
    emit('updated')
  } catch (e) {
    errToast.notify(e)
  } finally {
    submitting.value = false
  }
}

watch(tab, async (newTab) => {
  if (!model.value || !props.appId) return
  if (newTab === 'whitelist' && !whitelistLoaded) {
    whitelistLoaded = true
    await refreshWhitelist()
  } else if (newTab === 'blacklist' && !blacklistLoaded) {
    blacklistLoaded = true
    await refreshBlacklist()
  }
})

watch(
  () => [model.value, props.appId] as const,
  async ([open, appId]) => {
    const seq = ++loadSeq
    if (open && appId) {
      tab.value = 'whitelist'
      selectedWhitelistUsers.value = []
      selectedBlacklistUsers.value = []
      whitelistLoaded = true
      blacklistLoaded = false
      resetWhitelist()
      resetBlacklist()
      loadingMeta.value = true
      try {
        await Promise.all([loadMeta(seq), refreshWhitelist()])
      } catch (e) {
        if (seq === loadSeq) errToast.notify(e)
      } finally {
        if (seq === loadSeq) loadingMeta.value = false
      }
    }
  },
  { immediate: true }
)
</script>
