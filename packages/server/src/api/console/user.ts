import { escapeRegExp } from '@uaaa/core'
import { Hono } from 'hono'
import { type } from 'arktype'
import type { Filter } from 'mongodb'
import type { DbManager, IUserDoc } from '../../db/index.js'
import {
  BusinessError,
  formatAppSummary,
  type IAppSummary,
  terminateUserTokensExceptApps,
  terminateUserTokensForApps
} from '../../util/index.js'
import { idParamValidator, pageQueryValidator, searchQueryValidator } from '../_common.js'
import { arktypeValidator, verifyPermission } from '../_middleware.js'

const appIdsBodyValidator = arktypeValidator(
  'json',
  type({
    appIds: type('string[]').narrow((ids) => ids.length > 0 && ids.length <= 100)
  })
)

const whitelistModeBodyValidator = arktypeValidator(
  'json',
  type({
    enabled: 'boolean'
  })
)

const userAppParamValidator = arktypeValidator(
  'param',
  type({
    id: 'string',
    appId: 'string'
  })
)

async function hydrateAppSummaries(db: DbManager, appIds: string[]): Promise<IAppSummary[]> {
  if (!appIds.length) return []
  const docs = await db.apps
    .find(
      { _id: { $in: appIds } },
      { projection: { _id: 1, name: 1, description: 1, disabled: 1 } }
    )
    .toArray()
  const map = new Map(docs.map((doc) => [doc._id, formatAppSummary(doc)]))
  return appIds.map((id) => map.get(id) ?? { _id: id })
}

async function assertAppsExist(db: DbManager, appIds: string[]) {
  const count = await db.apps.countDocuments({ _id: { $in: appIds } })
  if (count !== appIds.length) {
    throw new BusinessError('NOT_FOUND', { msg: 'One or more apps not found' })
  }
}

function buildUserFilter(
  searchableClaims: string[],
  search?: string,
  disabled?: boolean
): Filter<IUserDoc> {
  const filter: Filter<IUserDoc> = {}
  if (search) {
    const regex = { $regex: escapeRegExp(search), $options: 'i' }
    filter.$or = [
      { _id: regex },
      ...searchableClaims.map((name) => ({ [`claims.${name}.value`]: regex }))
    ]
  }
  if (disabled !== undefined) {
    filter.disabled = disabled ? true : { $ne: true }
  }
  return filter
}

export const consoleUserApi = new Hono()
  .use(verifyPermission({ path: '/console/user' }))
  .get('/', searchQueryValidator, async (ctx) => {
    const { app } = ctx.var
    const { skip, limit, count, search, disabled } = ctx.req.valid('query')
    const filter = buildUserFilter(app.claim.getSearchableClaimNames(), search, disabled)
    const users = await app.db.users.find(filter, { skip, limit, projection: { salt: 0 } }).toArray()
    return ctx.json({ users, count: count ? await app.db.users.countDocuments(filter) : 0 })
  })
  .get('/:id', idParamValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    const user = await app.db.users.findOne({ _id: id }, { projection: { salt: 0 } })
    if (!user) throw new BusinessError('NOT_FOUND', { msg: 'User not found' })
    return ctx.json({ user })
  })
  .get('/:id/credential', idParamValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    const credentials = await app.db.credentials
      .find({ userId: id }, { projection: { secret: 0 } })
      .toArray()
    return ctx.json({ credentials })
  })
  .get(
    '/:id/session',
    idParamValidator,
    pageQueryValidator,
    async (ctx) => {
      const { app } = ctx.var
      const { id } = ctx.req.valid('param')
      const { skip, limit, count } = ctx.req.valid('query')
      const filter = { userId: id }
      const sessions = await app.db.sessions
        .find(filter, { skip, limit, sort: { createdAt: -1 } })
        .toArray()
      return ctx.json({ sessions, count: count ? await app.db.sessions.countDocuments(filter) : 0 })
    }
  )
  .get('/:id/installation', idParamValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    const installations = await app.db.installations.find({ userId: id }).toArray()
    return ctx.json({ installations })
  })
  .patch(
    '/:id/claim/:name',
    arktypeValidator('param', type({ id: 'string', name: 'string' })),
    arktypeValidator('json', type({ value: 'string' })),
    async (ctx) => {
      const { app } = ctx.var
      const { id, name } = ctx.req.valid('param')
      const { value } = ctx.req.valid('json')
      if (!app.claim.hasClaim(name)) {
        throw new BusinessError('BAD_REQUEST', { msg: `Claim ${name} does not exist` })
      }
      const descriptor = app.claim.getClaimDescriptor(name)
      if (false === (descriptor.editable ?? false)) {
        throw new BusinessError('FORBIDDEN', { msg: `Claim ${name} is not editable` })
      }
      await app.claim.verifyClaim(ctx, name, value)
      await app.db.users.updateOne(
        { _id: id, [`claims.${name}.verified`]: { $ne: true } },
        { $set: { [`claims.${name}.value`]: value } }
      )
      return ctx.json({})
    }
  )
  .put('/:id/enable', idParamValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    await app.db.users.updateOne({ _id: id }, { $unset: { disabled: '' } })
    return ctx.json({})
  })
  .put('/:id/disable', idParamValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    await app.db.users.updateOne({ _id: id }, { $set: { disabled: true } })
    await app.db.sessions.updateMany({ userId: id }, { $set: { terminated: true } })
    await app.db.tokens.updateMany({ userId: id }, { $set: { terminated: true } })
    return ctx.json({})
  })
  // Per-user app whitelist / blacklist management
  .get('/:id/access', idParamValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    const user = await app.db.users.findOne(
      { _id: id },
      { projection: { appWhitelist: 1, appBlacklist: 1 } }
    )
    if (!user) throw new BusinessError('NOT_FOUND', { msg: 'User not found' })
    const [appWhitelist, appBlacklist] = await Promise.all([
      hydrateAppSummaries(app.db, user.appWhitelist ?? []),
      hydrateAppSummaries(app.db, user.appBlacklist ?? [])
    ])
    return ctx.json({
      appWhitelistEnabled: user.appWhitelist !== undefined,
      appWhitelist,
      appBlacklist
    })
  })
  .put(
    '/:id/access/whitelist/mode',
    idParamValidator,
    whitelistModeBodyValidator,
    async (ctx) => {
      const { app } = ctx.var
      const { id } = ctx.req.valid('param')
      const { enabled } = ctx.req.valid('json')
      if (enabled) {
        await app.db.users.updateOne(
          { _id: id, appWhitelist: { $exists: false } },
          { $set: { appWhitelist: [] } }
        )
        const latest = await app.db.users.findOne({ _id: id }, { projection: { appWhitelist: 1 } })
        if (!latest) throw new BusinessError('NOT_FOUND', { msg: 'User not found' })
        await terminateUserTokensExceptApps(
          app.db.tokens,
          id,
          latest.appWhitelist ?? [],
          app.appId
        )
      } else {
        const result = await app.db.users.updateOne({ _id: id }, { $unset: { appWhitelist: '' } })
        if (!result.matchedCount) throw new BusinessError('NOT_FOUND', { msg: 'User not found' })
      }
      return ctx.json({})
    }
  )
  .post('/:id/access/whitelist', idParamValidator, appIdsBodyValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    const uniqueIds = [...new Set(ctx.req.valid('json').appIds)]
    await assertAppsExist(app.db, uniqueIds)
    const existing = await app.db.users.findOne({ _id: id }, { projection: { appWhitelist: 1 } })
    if (!existing) throw new BusinessError('NOT_FOUND', { msg: 'User not found' })
    const wasEnabled = existing.appWhitelist !== undefined
    const updated = await app.db.users.findOneAndUpdate(
      { _id: id },
      { $addToSet: { appWhitelist: { $each: uniqueIds } } },
      { returnDocument: 'after', projection: { appWhitelist: 1 } }
    )
    if (!updated) throw new BusinessError('NOT_FOUND', { msg: 'User not found' })
    if (!wasEnabled) {
      await terminateUserTokensExceptApps(
        app.db.tokens,
        id,
        updated.appWhitelist ?? uniqueIds,
        app.appId
      )
    }
    const appWhitelist = await hydrateAppSummaries(app.db, updated.appWhitelist ?? [])
    return ctx.json({ appWhitelist })
  })
  .delete('/:id/access/whitelist/:appId', userAppParamValidator, async (ctx) => {
    const { app } = ctx.var
    const { id, appId } = ctx.req.valid('param')
    const existing = await app.db.users.findOne({ _id: id }, { projection: { appWhitelist: 1 } })
    if (!existing) throw new BusinessError('NOT_FOUND', { msg: 'User not found' })
    if (existing.appWhitelist !== undefined) {
      await app.db.users.updateOne({ _id: id }, { $pull: { appWhitelist: appId } })
      await terminateUserTokensForApps(app.db.tokens, id, [appId])
    }
    return ctx.json({})
  })
  .post('/:id/access/blacklist', idParamValidator, appIdsBodyValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    const uniqueIds = [...new Set(ctx.req.valid('json').appIds)]
    await assertAppsExist(app.db, uniqueIds)
    const updated = await app.db.users.findOneAndUpdate(
      { _id: id },
      { $addToSet: { appBlacklist: { $each: uniqueIds } } },
      { returnDocument: 'after', projection: { appBlacklist: 1 } }
    )
    if (!updated) throw new BusinessError('NOT_FOUND', { msg: 'User not found' })
    await terminateUserTokensForApps(app.db.tokens, id, uniqueIds)
    const appBlacklist = await hydrateAppSummaries(app.db, updated.appBlacklist ?? [])
    return ctx.json({ appBlacklist })
  })
  .delete('/:id/access/blacklist/:appId', userAppParamValidator, async (ctx) => {
    const { app } = ctx.var
    const { id, appId } = ctx.req.valid('param')
    const result = await app.db.users.updateOne({ _id: id }, { $pull: { appBlacklist: appId } })
    if (!result.matchedCount) throw new BusinessError('NOT_FOUND', { msg: 'User not found' })
    return ctx.json({})
  })
