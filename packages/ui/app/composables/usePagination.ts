export interface UsePaginationOptions {
  key?: MaybeRefOrGetter<string>
  syncRoute?: boolean
  defaultPerPage?: number
  immediate?: boolean
}

export const usePagination = <T>(
  executor: (
    skip: number,
    limit: number,
    count: boolean,
    extra?: { search?: string; disabled?: string }
  ) => Promise<{
    items: T[]
    count: number
  }>,
  keyOrOptions?: MaybeRefOrGetter<string> | UsePaginationOptions
) => {
  const options: UsePaginationOptions =
    typeof keyOrOptions === 'object' && keyOrOptions !== null && !isRef(keyOrOptions)
      ? keyOrOptions
      : { key: keyOrOptions }
  const syncRoute = options.syncRoute ?? true
  const defaultPerPage = options.defaultPerPage ?? 10
  const page = syncRoute ? useRouteQuery('page', '1', { transform: Number }) : ref(1)
  const perPage = syncRoute
    ? useRouteQuery('perPage', String(defaultPerPage), { transform: Number })
    : ref(defaultPerPage)
  const search = ref('')
  const filters = ref<Record<string, string>>({})
  const cachedCount = ref(0)
  let countLoaded = false
  let suppressWatch = false
  const { data, error, execute, status } = useAsyncData(
    options.key ?? useId(),
    async () => {
      const skip = (page.value - 1) * perPage.value
      const extra: { search?: string; disabled?: string } = {}
      if (search.value) extra.search = search.value
      if (filters.value.disabled) extra.disabled = filters.value.disabled
      const { items, count } = await executor(skip, perPage.value, !countLoaded, extra)
      if (!countLoaded) {
        countLoaded = true
        cachedCount.value = count
        const maxPage = Math.max(1, Math.ceil(count / perPage.value))
        if (page.value > maxPage) {
          page.value = maxPage
        }
      }
      return items
    },
    {
      deep: true,
      immediate: options.immediate ?? true
    }
  )
  watch([page, perPage], () => {
    if (suppressWatch) return
    execute()
  })

  const debouncedSearch = refDebounced(search, 300)
  let lastSearch = ''
  let lastFilters = JSON.stringify(filters.value)
  watch(
    [debouncedSearch, filters],
    () => {
      if (suppressWatch) return
      const nextFilters = JSON.stringify(filters.value)
      if (debouncedSearch.value === lastSearch && nextFilters === lastFilters) return
      lastSearch = debouncedSearch.value
      lastFilters = nextFilters
      countLoaded = false
      page.value = 1
      execute()
    },
    { deep: true }
  )

  async function refresh() {
    countLoaded = false
    await execute()
  }

  function reset() {
    suppressWatch = true
    countLoaded = false
    cachedCount.value = 0
    data.value = undefined
    search.value = ''
    filters.value = {}
    lastSearch = ''
    lastFilters = '{}'
    page.value = 1
    nextTick(() => {
      suppressWatch = false
    })
  }

  return {
    page,
    perPage,
    search,
    filters,
    data,
    error,
    cachedCount,
    execute,
    refresh,
    reset,
    status
  }
}
