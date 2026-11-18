/**
 * PKU IAAA sign-in through top-level navigation only.
 *
 * IAAA refuses to be framed and popups are not allowed, so every IAAA
 * interaction leaves the current page. A per-tab flow record in
 * sessionStorage remembers why IAAA was visited and where to resume.
 *
 * Direct mode: `redirectUrl` is this site's `/auth/redirect`. IAAA returns
 * `?token=` there and does not echo any state.
 * Relay mode (`crossOrigin`): `redirectUrl` is a relay stub on the origin
 * registered with IAAA. The stub forwards the token to
 * `/auth/redirect#token=…&state=…`, and the state must match the flow.
 */

export interface IAAAConfiguration {
  appID: string
  appName: string
  redirectUrl: string
  authorizeUrl: string
  crossOrigin?: boolean | 'auto'
  allowRebind?: boolean
}

export type IAAAAction = 'login' | 'verify' | 'bind'

interface IAAAFlow {
  id: string
  action: IAAAAction
  relay: boolean
  returnTo: string
  credentialId?: string
  createdAt: number
  token?: string
}

export type IAAAFlowResult =
  | { status: 'none' }
  | { status: 'abandoned' }
  | { status: 'completed'; token: string; credentialId?: string }

const FLOW_KEY = 'uaaa:iaaa-flow'
const FLOW_TTL = 15 * 60 * 1000
const CALLBACK_PATH = '/auth/redirect'
const TRANSIENT_QUERY = ['token', 'state', 'rand', '_rand']

function readFlow(): IAAAFlow | null {
  try {
    const flow = JSON.parse(sessionStorage.getItem(FLOW_KEY) ?? 'null')
    if (
      flow &&
      typeof flow.id === 'string' &&
      typeof flow.action === 'string' &&
      typeof flow.returnTo === 'string' &&
      typeof flow.createdAt === 'number'
    ) {
      return flow
    }
  } catch {
    // ignore malformed or unavailable storage
  }
  return null
}

function writeFlow(flow: IAAAFlow) {
  sessionStorage.setItem(FLOW_KEY, JSON.stringify(flow))
}

function clearFlow() {
  try {
    sessionStorage.removeItem(FLOW_KEY)
  } catch {
    // ignore unavailable storage
  }
}

function randomState() {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function isRelay(config: IAAAConfiguration) {
  return typeof config.crossOrigin === 'boolean'
    ? config.crossOrigin
    : new URL(config.redirectUrl).origin !== location.origin
}

function submitForm(action: string, fields: Record<string, string>) {
  const form = document.createElement('form')
  form.method = 'post'
  form.action = action
  form.style.display = 'none'
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = name
    input.value = value
    form.appendChild(input)
  }
  document.body.appendChild(form)
  form.submit()
}

let configPromise: Promise<IAAAConfiguration> | null = null

export function loadIAAAConfiguration() {
  configPromise ??= fetch('/.well-known/iaaa-configuration')
    .then((resp) => {
      if (!resp.ok) throw new Error('IAAA is not configured')
      return resp.json() as Promise<IAAAConfiguration>
    })
    .catch((err) => {
      configPromise = null
      throw err
    })
  return configPromise
}

export const useIAAA = () => {
  const route = useRoute()
  const router = useRouter()

  function resumePath(path: string) {
    const resolved = router.resolve(path)
    const query = Object.fromEntries(
      Object.entries(resolved.query).filter(([key]) => !TRANSIENT_QUERY.includes(key))
    )
    return router.resolve({ path: resolved.path, query, hash: resolved.hash }).fullPath
  }

  /** Leave the page for IAAA. Resolves only if navigation could not start. */
  async function start(
    action: IAAAAction,
    options: { returnTo?: string; credentialId?: string } = {}
  ) {
    const config = await loadIAAAConfiguration()
    const relay = isRelay(config)
    const flow: IAAAFlow = {
      id: randomState(),
      action,
      relay,
      returnTo: resumePath(options.returnTo ?? route.fullPath),
      credentialId: options.credentialId,
      createdAt: Date.now()
    }
    writeFlow(flow)
    if (relay) {
      const url = new URL(config.redirectUrl)
      url.searchParams.set('relay', '1')
      url.searchParams.set('state', flow.id)
      url.searchParams.set('return', new URL(CALLBACK_PATH, location.origin).href)
      url.searchParams.set('appID', config.appID)
      url.searchParams.set('appName', config.appName)
      location.assign(url.href)
    } else {
      submitForm(config.authorizeUrl, {
        appID: config.appID,
        appName: config.appName,
        redirectUrl: config.redirectUrl
      })
    }
  }

  /** Handle the IAAA callback on `/auth/redirect`; returns where to resume. */
  function receive(): string | null {
    localStorage.removeItem('authRedirect')
    const fragment = new URLSearchParams(location.hash.slice(1))
    const flow = readFlow()
    const reject = () => {
      clearFlow()
      // Never leave an unaccepted token in the address bar or history.
      history.replaceState(history.state, '', location.pathname)
      return null
    }
    if (!flow || flow.token || Date.now() - flow.createdAt > FLOW_TTL) return reject()
    const token = flow.relay ? fragment.get('token') : toSingle(route.query.token, '')
    if (!token || (flow.relay && fragment.get('state') !== flow.id)) return reject()
    writeFlow({ ...flow, token })
    return flow.returnTo
  }

  /** Consume the flow for `action` on the page that started it. */
  function take(action: IAAAAction): IAAAFlowResult {
    const flow = readFlow()
    if (!flow || flow.action !== action) return { status: 'none' }
    clearFlow()
    if (!flow.token || Date.now() - flow.createdAt > FLOW_TTL) return { status: 'abandoned' }
    return { status: 'completed', token: flow.token, credentialId: flow.credentialId }
  }

  return { start, receive, take, abandon: clearFlow }
}
