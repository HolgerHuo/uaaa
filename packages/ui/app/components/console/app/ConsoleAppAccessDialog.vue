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
            :text="whitelistEnabled ? String(userWhitelist.length) : t('console.off')"
          />
        </VTab>
        <VTab value="blacklist">
          {{ t('console.blacklist') }}
          <VChip
            v-if="userBlacklist.length"
            size="x-small"
            class="ml-2"
            color="error"
            :text="String(userBlacklist.length)"
          />
        </VTab>
      </VTabs>

      <VDivider />

      <VCardText style="min-height: 420px">
        <div v-if="loading" class="d-flex justify-center align-center" style="height: 300px">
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
                  ? t('console.whitelist-strict-hint')
                  : t('console.whitelist-disabled-hint')
              "
            />

            <div class="d-flex align-center ga-2 mb-4">
              <ConsoleUserPicker
                v-model="selectedWhitelistUsers"
                class="flex-1"
                :exclude-ids="userWhitelist.map((u) => u._id)"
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

            <div v-if="!userWhitelist.length" class="text-center text-medium-emphasis pa-6">
              {{ t('console.no-whitelisted-users') }}
            </div>
            <VTable v-else density="compact">
              <thead>
                <tr>
                  <th>{{ t('msg.user-id') }}</th>
                  <th>{{ t('msg.username') }}</th>
                  <th>{{ t('claims.realname') }}</th>
                  <th>{{ t('claims.email') }}</th>
                  <th class="text-end">{{ t('msg.actions') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="user of userWhitelist" :key="user._id">
                  <td>
                    <code class="text-caption">{{ user._id }}</code>
                    <VChip
                      v-if="user.disabled"
                      size="x-small"
                      color="error"
                      class="ml-1"
                      :text="t('actions.disable')"
                    />
                  </td>
                  <td>{{ user.username || '—' }}</td>
                  <td>{{ user.realname || '—' }}</td>
                  <td>{{ user.email || '—' }}</td>
                  <td class="text-end">
                    <VBtn
                      icon="mdi-delete"
                      variant="text"
                      size="small"
                      color="error"
                      :disabled="submitting"
                      @click="onRemoveWhitelist(user._id)"
                    />
                  </td>
                </tr>
              </tbody>
            </VTable>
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
                :exclude-ids="userBlacklist.map((u) => u._id)"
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

            <div v-if="!userBlacklist.length" class="text-center text-medium-emphasis pa-6">
              {{ t('console.no-blacklisted-users') }}
            </div>
            <VTable v-else density="compact">
              <thead>
                <tr>
                  <th>{{ t('msg.user-id') }}</th>
                  <th>{{ t('msg.username') }}</th>
                  <th>{{ t('claims.realname') }}</th>
                  <th>{{ t('claims.email') }}</th>
                  <th class="text-end">{{ t('msg.actions') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="user of userBlacklist" :key="user._id">
                  <td>
                    <code class="text-caption">{{ user._id }}</code>
                    <VChip
                      v-if="user.disabled"
                      size="x-small"
                      color="error"
                      class="ml-1"
                      :text="t('actions.disable')"
                    />
                  </td>
                  <td>{{ user.username || '—' }}</td>
                  <td>{{ user.realname || '—' }}</td>
                  <td>{{ user.email || '—' }}</td>
                  <td class="text-end">
                    <VBtn
                      icon="mdi-delete"
                      variant="text"
                      size="small"
                      color="error"
                      :disabled="submitting"
                      @click="onRemoveBlacklist(user._id)"
                    />
                  </td>
                </tr>
              </tbody>
            </VTable>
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

const tab = ref('whitelist')
const loading = ref(false)
const submitting = ref(false)

const whitelistEnabled = ref(false)
const userWhitelist = ref<IUserSummary[]>([])
const userBlacklist = ref<IUserSummary[]>([])

const selectedWhitelistUsers = ref<string[]>([])
const selectedBlacklistUsers = ref<string[]>([])

async function loadData() {
  if (!props.appId) return
  loading.value = true
  try {
    const resp = await api.console.app[':id'].access.$get({ param: { id: props.appId } })
    await api.checkResponse(resp)
    const data = await resp.json()
    whitelistEnabled.value = data.whitelistEnabled
    userWhitelist.value = data.userWhitelist
    userBlacklist.value = data.userBlacklist
  } catch (e) {
    errToast.notify(e)
  } finally {
    loading.value = false
  }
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
    await loadData()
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
    await loadData()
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
    await loadData()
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
    await loadData()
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
    await loadData()
    emit('updated')
  } catch (e) {
    errToast.notify(e)
  } finally {
    submitting.value = false
  }
}

watch(
  () => [model.value, props.appId],
  ([open]) => {
    if (open && props.appId) {
      tab.value = 'whitelist'
      selectedWhitelistUsers.value = []
      selectedBlacklistUsers.value = []
      loadData()
    }
  },
  { immediate: true }
)
</script>
