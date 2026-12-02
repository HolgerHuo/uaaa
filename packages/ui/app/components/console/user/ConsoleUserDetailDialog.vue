<template>
  <VDialog v-model="model" max-width="900" scrollable>
    <VCard>
      <VCardTitle class="d-flex align-center">
        <VIcon icon="mdi-account-details" class="mr-2" />
        {{ t('console.user-detail') }}
        <VSpacer />
        <VBtn icon="mdi-close" variant="text" @click="model = false" />
      </VCardTitle>

      <VTabs v-model="tab" grow>
        <VTab value="info">{{ t('console.user-info') }}</VTab>
        <VTab value="credentials">{{ t('console.user-credentials') }}</VTab>
        <VTab value="sessions">{{ t('console.user-sessions') }}</VTab>
        <VTab value="installations">{{ t('console.user-installations') }}</VTab>
        <VTab value="access">{{ t('console.user-app-access') }}</VTab>
      </VTabs>

      <VDivider />

      <VCardText style="min-height: 400px">
        <div v-if="loading" class="d-flex justify-center align-center" style="height: 300px">
          <VProgressCircular indeterminate />
        </div>

        <VTabsWindow v-else v-model="tab">
          <!-- User Info Tab -->
          <VTabsWindowItem value="info">
            <VTable v-if="user" density="compact">
              <thead>
                <tr>
                  <th>{{ t('console.claim-name') }}</th>
                  <th>{{ t('console.claim-value') }}</th>
                  <th class="text-end">{{ t('msg.actions') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(claim, name) in user.claims" :key="name">
                  <td>
                    <code>{{ name }}</code>
                    <VChip
                      v-if="claim?.verified"
                      size="x-small"
                      color="success"
                      class="ml-1"
                      text="Verified"
                    />
                  </td>
                  <td>{{ claim?.value }}</td>
                  <td class="text-end">
                    <VBtn
                      v-if="!claim?.verified"
                      icon="mdi-pencil"
                      variant="text"
                      size="small"
                      @click="openClaimEdit(String(name), claim?.value ?? '')"
                    />
                  </td>
                </tr>
              </tbody>
            </VTable>
          </VTabsWindowItem>

          <!-- Credentials Tab -->
          <VTabsWindowItem value="credentials">
            <div v-if="!credentials?.length" class="text-center text-medium-emphasis pa-8">
              {{ t('console.no-credentials') }}
            </div>
            <VTable v-else density="compact">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>{{ t('console.credential-type') }}</th>
                  <th>{{ t('console.credential-remark') }}</th>
                  <th>{{ t('console.credential-security-level') }}</th>
                  <th>{{ t('msg.created-at') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="cred of credentials" :key="cred._id">
                  <td><code class="text-caption">{{ cred._id }}</code></td>
                  <td>{{ t(`credentials.${cred.type}`, cred.type) }}</td>
                  <td>{{ cred.remark || '—' }}</td>
                  <td>{{ cred.securityLevel }}</td>
                  <td>{{ new Date(cred.createdAt).toLocaleString() }}</td>
                </tr>
              </tbody>
            </VTable>
          </VTabsWindowItem>

          <!-- Sessions Tab -->
          <VTabsWindowItem value="sessions">
            <div v-if="!sessions?.length" class="text-center text-medium-emphasis pa-8">
              {{ t('console.no-sessions') }}
            </div>
            <VTable v-else density="compact">
              <thead>
                <tr>
                  <th>{{ t('msg.session-id') }}</th>
                  <th>{{ t('msg.created-at') }}</th>
                  <th>{{ t('msg.expires-at') }}</th>
                  <th>{{ t('msg.is-disabled') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="sess of sessions" :key="sess._id">
                  <td><code class="text-caption">{{ sess._id }}</code></td>
                  <td>{{ new Date(sess.createdAt).toLocaleString() }}</td>
                  <td>{{ new Date(sess.expiresAt).toLocaleString() }}</td>
                  <td>
                    <VChip
                      size="small"
                      :color="sess.terminated ? 'default' : sess.expiresAt < Date.now() ? 'success' : 'warning'"
                      :text="sess.terminated ? t('msg.terminated') : sess.expiresAt < Date.now() ? t('msg.expired') : t('msg.active')"
                    />
                  </td>
                </tr>
              </tbody>
            </VTable>
          </VTabsWindowItem>

          <!-- Installations Tab -->
          <VTabsWindowItem value="installations">
            <div v-if="!installations?.length" class="text-center text-medium-emphasis pa-8">
              {{ t('console.no-installations') }}
            </div>
            <VTable v-else density="compact">
              <thead>
                <tr>
                  <th>{{ t('console.installation-app') }}</th>
                  <th>{{ t('console.installation-version') }}</th>
                  <th>{{ t('console.granted-permissions') }}</th>
                  <th>{{ t('console.granted-claims') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="inst of installations" :key="inst.appId">
                  <td><code>{{ inst.appId }}</code></td>
                  <td>{{ inst.version }}</td>
                  <td>{{ inst.grantedPermissions.join(', ') || '—' }}</td>
                  <td>{{ inst.grantedClaims.join(', ') || '—' }}</td>
                </tr>
              </tbody>
            </VTable>
          </VTabsWindowItem>

          <!-- App Access Tab -->
          <VTabsWindowItem value="access">
            <VAlert
              type="info"
              variant="tonal"
              density="compact"
              class="mb-4"
              :text="t('console.user-app-access-hint')"
            />

            <div class="text-subtitle-2 font-weight-bold mb-2">{{ t('console.app-whitelist') }}</div>
            <VSwitch
              :model-value="appWhitelistEnabled"
              :label="t('console.enable-user-app-whitelist')"
              color="primary"
              hide-details
              class="mb-3"
              :loading="accessSubmitting"
              @update:model-value="onToggleUserAppWhitelist"
            />

            <div class="d-flex align-center ga-2 mb-3">
              <ConsoleAppPicker
                v-model="selectedWhitelistApps"
                class="flex-1"
                :exclude-ids="appWhitelist.map((a) => a._id)"
              />
              <VBtn
                color="primary"
                variant="tonal"
                prepend-icon="mdi-plus"
                :disabled="!selectedWhitelistApps.length"
                :loading="accessSubmitting"
                :text="t('actions.add')"
                @click="onAddUserAppWhitelist"
              />
            </div>

            <div v-if="!appWhitelist.length" class="text-center text-medium-emphasis pa-4 mb-4">
              {{ t('console.no-whitelisted-apps') }}
            </div>
            <VTable v-else density="compact" class="mb-4">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>{{ t('msg.app') }}</th>
                  <th class="text-end">{{ t('msg.actions') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="appItem of appWhitelist" :key="appItem._id">
                  <td><code class="text-caption">{{ appItem._id }}</code></td>
                  <td>{{ appItem.name || '—' }}</td>
                  <td class="text-end">
                    <VBtn
                      icon="mdi-delete"
                      variant="text"
                      size="small"
                      color="error"
                      :disabled="accessSubmitting"
                      @click="onRemoveUserAppWhitelist(appItem._id)"
                    />
                  </td>
                </tr>
              </tbody>
            </VTable>

            <VDivider class="my-4" />

            <div class="text-subtitle-2 font-weight-bold mb-2">{{ t('console.app-blacklist') }}</div>
            <div class="d-flex align-center ga-2 mb-3">
              <ConsoleAppPicker
                v-model="selectedBlacklistApps"
                class="flex-1"
                :exclude-ids="appBlacklist.map((a) => a._id)"
              />
              <VBtn
                color="error"
                variant="tonal"
                prepend-icon="mdi-plus"
                :disabled="!selectedBlacklistApps.length"
                :loading="accessSubmitting"
                :text="t('actions.add')"
                @click="onAddUserAppBlacklist"
              />
            </div>

            <div v-if="!appBlacklist.length" class="text-center text-medium-emphasis pa-4">
              {{ t('console.no-blacklisted-apps') }}
            </div>
            <VTable v-else density="compact">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>{{ t('msg.app') }}</th>
                  <th class="text-end">{{ t('msg.actions') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="appItem of appBlacklist" :key="appItem._id">
                  <td><code class="text-caption">{{ appItem._id }}</code></td>
                  <td>{{ appItem.name || '—' }}</td>
                  <td class="text-end">
                    <VBtn
                      icon="mdi-delete"
                      variant="text"
                      size="small"
                      color="error"
                      :disabled="accessSubmitting"
                      @click="onRemoveUserAppBlacklist(appItem._id)"
                    />
                  </td>
                </tr>
              </tbody>
            </VTable>
          </VTabsWindowItem>
        </VTabsWindow>
      </VCardText>
    </VCard>

    <ConsoleUserClaimEditDialog
      v-model="claimEditOpen"
      :user-id="props.userId"
      :claim-name="editingClaimName"
      :claim-value="editingClaimValue"
      @updated="loadUser()"
    />
  </VDialog>
</template>

<script setup lang="ts">
import type {
  IAppSummary,
  ICredentialDoc,
  IInstallationDoc,
  ISessionDoc,
  IUserDoc
} from '@uaaa/server'

const props = defineProps<{
  userId: string
}>()

const emit = defineEmits<{
  updated: []
}>()

const model = defineModel<boolean>()
const { t } = useI18n()
const toast = useToast()
const errToast = useErrorToast()

const tab = ref('info')
const loading = ref(false)
const accessSubmitting = ref(false)
const user = ref<Omit<IUserDoc, 'salt'> | null>(null)
const credentials = ref<Omit<ICredentialDoc, 'secret'>[]>([])
const sessions = ref<ISessionDoc[]>([])
const installations = ref<IInstallationDoc[]>([])
const appWhitelistEnabled = ref(false)
const appWhitelist = ref<IAppSummary[]>([])
const appBlacklist = ref<IAppSummary[]>([])
const selectedWhitelistApps = ref<string[]>([])
const selectedBlacklistApps = ref<string[]>([])

const claimEditOpen = ref(false)
const editingClaimName = ref('')
const editingClaimValue = ref('')

function openClaimEdit(name: string, value: string) {
  editingClaimName.value = name
  editingClaimValue.value = value
  claimEditOpen.value = true
}

async function loadUserAccess() {
  if (!props.userId) return
  const resp = await api.console.user[':id'].access.$get({ param: { id: props.userId } })
  await api.checkResponse(resp)
  const data = await resp.json()
  appWhitelistEnabled.value = data.appWhitelistEnabled
  appWhitelist.value = data.appWhitelist
  appBlacklist.value = data.appBlacklist
}

async function loadUser() {
  if (!props.userId) return
  loading.value = true
  try {
    const [userResp, credResp, sessResp, instResp, accessResp] = await Promise.all([
      api.console.user[':id'].$get({ param: { id: props.userId } }),
      api.console.user[':id'].credential.$get({ param: { id: props.userId } }),
      api.console.user[':id'].session.$get({
        param: { id: props.userId },
        query: { skip: '0', limit: '20', count: '0' }
      }),
      api.console.user[':id'].installation.$get({ param: { id: props.userId } }),
      api.console.user[':id'].access.$get({ param: { id: props.userId } })
    ])
    await Promise.all([
      api.checkResponse(userResp),
      api.checkResponse(credResp),
      api.checkResponse(sessResp),
      api.checkResponse(instResp),
      api.checkResponse(accessResp)
    ])
    const userData = await userResp.json()
    const credData = await credResp.json()
    const sessData = await sessResp.json()
    const instData = await instResp.json()
    const accessData = await accessResp.json()
    user.value = userData.user
    credentials.value = credData.credentials
    sessions.value = sessData.sessions
    installations.value = instData.installations
    appWhitelistEnabled.value = accessData.appWhitelistEnabled
    appWhitelist.value = accessData.appWhitelist
    appBlacklist.value = accessData.appBlacklist
  } catch (e) {
    errToast.notify(e)
  } finally {
    loading.value = false
  }
}

async function onToggleUserAppWhitelist(val: boolean | null) {
  const enabled = !!val
  const msg = enabled
    ? t('console.confirm-enable-user-app-whitelist')
    : t('console.confirm-disable-user-app-whitelist')
  if (!confirm(msg)) return
  accessSubmitting.value = true
  try {
    const resp = await api.console.user[':id'].access.whitelist.mode.$put({
      param: { id: props.userId },
      json: { enabled }
    })
    await api.checkResponse(resp)
    toast.success(t('msg.task-succeeded'))
    await loadUserAccess()
    emit('updated')
  } catch (e) {
    errToast.notify(e)
  } finally {
    accessSubmitting.value = false
  }
}

async function onAddUserAppWhitelist() {
  if (!selectedWhitelistApps.value.length) return
  if (!appWhitelistEnabled.value && !confirm(t('console.confirm-enable-user-app-whitelist'))) return
  accessSubmitting.value = true
  try {
    const resp = await api.console.user[':id'].access.whitelist.$post({
      param: { id: props.userId },
      json: { appIds: selectedWhitelistApps.value }
    })
    await api.checkResponse(resp)
    selectedWhitelistApps.value = []
    toast.success(t('msg.task-succeeded'))
    await loadUserAccess()
    emit('updated')
  } catch (e) {
    errToast.notify(e)
  } finally {
    accessSubmitting.value = false
  }
}

async function onRemoveUserAppWhitelist(appId: string) {
  if (!confirm(t('console.confirm-remove-user-app-whitelist'))) return
  accessSubmitting.value = true
  try {
    const resp = await api.console.user[':id'].access.whitelist[':appId'].$delete({
      param: { id: props.userId, appId }
    })
    await api.checkResponse(resp)
    toast.success(t('msg.task-succeeded'))
    await loadUserAccess()
    emit('updated')
  } catch (e) {
    errToast.notify(e)
  } finally {
    accessSubmitting.value = false
  }
}

async function onAddUserAppBlacklist() {
  if (!selectedBlacklistApps.value.length) return
  if (!confirm(t('console.confirm-add-user-app-blacklist'))) return
  accessSubmitting.value = true
  try {
    const resp = await api.console.user[':id'].access.blacklist.$post({
      param: { id: props.userId },
      json: { appIds: selectedBlacklistApps.value }
    })
    await api.checkResponse(resp)
    selectedBlacklistApps.value = []
    toast.success(t('msg.task-succeeded'))
    await loadUserAccess()
    emit('updated')
  } catch (e) {
    errToast.notify(e)
  } finally {
    accessSubmitting.value = false
  }
}

async function onRemoveUserAppBlacklist(appId: string) {
  if (!confirm(t('console.confirm-remove-user-app-blacklist'))) return
  accessSubmitting.value = true
  try {
    const resp = await api.console.user[':id'].access.blacklist[':appId'].$delete({
      param: { id: props.userId, appId }
    })
    await api.checkResponse(resp)
    toast.success(t('msg.task-succeeded'))
    await loadUserAccess()
    emit('updated')
  } catch (e) {
    errToast.notify(e)
  } finally {
    accessSubmitting.value = false
  }
}

watch(
  () => [model.value, props.userId],
  ([open]) => {
    if (open && props.userId) {
      tab.value = 'info'
      selectedWhitelistApps.value = []
      selectedBlacklistApps.value = []
      loadUser()
    }
  },
  { immediate: true }
)
</script>
