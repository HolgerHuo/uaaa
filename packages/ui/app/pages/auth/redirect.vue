<template>
  <VContainer class="fill-height d-flex align-center flex-wrap justify-center">
    <VCard class="min-w-xs lg:min-w-md">
      <VCardTitle class="d-flex justify-center">
        <div>{{ t('pages.auth.redirect') }}</div>
      </VCardTitle>
      <VDivider />
      <VCardText>
        <VAlert v-if="expired" type="warning" :text="t('iaaa-request-expired')" />
        <VAlert v-else type="info">
          {{ t('msg.redirecting') }}
        </VAlert>
      </VCardText>
      <VCardActions v-if="expired">
        <VBtn block variant="tonal" :text="t('back-home')" to="/" />
      </VCardActions>
    </VCard>
  </VContainer>
</template>

<script setup lang="ts">
definePageMeta({
  layout: 'plain'
})
useHead({
  title: 'Redirect Callback'
})

const router = useRouter()
const { t } = useI18n()
const { receive } = useIAAA()
const expired = ref(false)

onMounted(() => {
  const returnTo = receive()
  if (returnTo) router.replace(returnTo)
  else expired.value = true
})
</script>

<i18n>
zh-Hans:
  iaaa-request-expired: 北京大学统一身份认证请求已失效或已完成，请重新发起。
  back-home: 返回首页
en:
  iaaa-request-expired: The PKU IAAA request has expired or was already completed. Please start again.
  back-home: Back to home
</i18n>
