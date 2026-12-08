import { randomBytes } from 'node:crypto'
import { arktypeValidator } from '@hono/arktype-validator'
import { escapeRegExp } from '@uaaa/core'
import { type } from 'arktype'
import { Hono } from 'hono'
import type { Filter } from 'mongodb'
import type { DbManager, IAppDoc } from '../../db/index.js'
import { tAppManifest } from '../../db/index.js'
import {
  BusinessError,
  formatUserSummary,
  type IUserSummary,
  terminateAppTokensExceptUsers,
  terminateAppTokensForUsers
} from '../../util/index.js'
import { idParamValidator, pageQueryValidator, searchQueryValidator } from '../_common.js'
import { verifyPermission } from '../_middleware.js'

const userIdsBodyValidator = arktypeValidator(
  'json',
  type({
    userIds: type('string[]').narrow((ids) => ids.length > 0 && ids.length <= 100)
  })
)

const whitelistModeBodyValidator = arktypeValidator(
  'json',
  type({
    enabled: 'boolean'
  })
)

const appUserParamValidator = arktypeValidator(
  'param',
  type({
    id: 'string',
    userId: 'string'
  })
)

async function hydrateUserSummaries(db: DbManager, userIds: string[]): Promise<IUserSummary[]> {
  if (!userIds.length) return []
  const docs = await db.users
    .find(
      { _id: { $in: userIds } },
      {
        projection: {
          _id: 1,
          disabled: 1,
          'claims.username.value': 1,
          'claims.realname.value': 1,
          'claims.email.value': 1
        }
      }
    )
    .toArray()
  const map = new Map(docs.map((doc) => [doc._id, formatUserSummary(doc)]))
  return userIds.map((id) => map.get(id) ?? { _id: id })
}

async function paginateUserSummaries(
  db: DbManager,
  userIds: string[],
  skip: number,
  limit: number,
  count?: boolean
) {
  const start = Math.max(0, skip)
  const pageIds = userIds.slice(start, start + limit)
  const users = await hydrateUserSummaries(db, pageIds)
  return { users, count: count ? userIds.length : 0 }
}

async function assertUsersExist(db: DbManager, userIds: string[]) {
  const count = await db.users.countDocuments({ _id: { $in: userIds } })
  if (count !== userIds.length) {
    throw new BusinessError('NOT_FOUND', { msg: 'One or more users not found' })
  }
}

function buildAppFilter(search?: string, disabled?: boolean): Filter<IAppDoc> {
  const filter: Filter<IAppDoc> = {}
  if (search) {
    const regex = { $regex: escapeRegExp(search), $options: 'i' }
    filter.$or = [{ _id: regex }, { name: regex }]
  }
  if (disabled !== undefined) {
    filter.disabled = disabled ? true : { $ne: true }
  }
  return filter
}

export const consoleAppApi = new Hono()
  .use(verifyPermission({ path: '/console/app' }))
  .get('/', searchQueryValidator, async (ctx) => {
    const { app } = ctx.var
    const { skip, limit, count, search, disabled } = ctx.req.valid('query')
    const filter = buildAppFilter(search, disabled)
    const apps = await app.db.apps
      .find(filter, { skip, limit, projection: { secret: 0 } })
      .toArray()
    return ctx.json({ apps, count: count ? await app.db.apps.countDocuments(filter) : 0 })
  })
  .get('/:id', idParamValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    const doc = await app.db.apps.findOne({ _id: id }, { projection: { secret: 0 } })
    if (!doc) throw new BusinessError('NOT_FOUND', { msg: 'App not found' })
    return ctx.json({ app: doc })
  })
  .post('/', arktypeValidator('json', tAppManifest.onDeepUndeclaredKey('delete')), async (ctx) => {
    const { app } = ctx.var
    const { appId, ...newApp } = ctx.req.valid('json')
    if (appId === app.appId) {
      throw new BusinessError('DUPLICATE', {
        msg: 'appId cannot be the same as the UAAA app'
      })
    }
    const secret = randomBytes(32).toString('hex')
    const { insertedId } = await app.db.apps.insertOne(
      { _id: appId, ...newApp, secret },
      { ignoreUndefined: true }
    )
    return ctx.json({ appId: insertedId, secret })
  })
  .patch(
    '/:id',
    idParamValidator,
    arktypeValidator('json', tAppManifest.onDeepUndeclaredKey('delete')),
    async (ctx) => {
      const { app } = ctx.var
      const { id } = ctx.req.valid('param')
      const { appId, ...manifest } = ctx.req.valid('json')
      if (appId && appId !== id) {
        throw new BusinessError('BAD_REQUEST', { msg: 'appId in body must match id in path' })
      }
      const result = await app.db.apps.updateOne(
        { _id: id, version: { $lte: manifest.version } },
        { $set: manifest },
        { ignoreUndefined: true }
      )
      if (!result.matchedCount) {
        throw new BusinessError('BAD_REQUEST', {
          msg: 'App not found or version is older than current'
        })
      }
      return ctx.json({})
    }
  )
  .put('/:id/secret', idParamValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    const secret = randomBytes(32).toString('hex')
    const result = await app.db.apps.updateOne({ _id: id }, { $set: { secret } })
    if (!result.matchedCount) throw new BusinessError('NOT_FOUND', { msg: 'App not found' })
    return ctx.json({ secret })
  })
  .put('/:id/enable', idParamValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    const result = await app.db.apps.updateOne({ _id: id }, { $unset: { disabled: '' } })
    if (!result.matchedCount) throw new BusinessError('NOT_FOUND', { msg: 'App not found' })
    return ctx.json({})
  })
  .put('/:id/disable', idParamValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    const result = await app.db.apps.updateOne({ _id: id }, { $set: { disabled: true } })
    if (!result.matchedCount) throw new BusinessError('NOT_FOUND', { msg: 'App not found' })
    await app.db.tokens.updateMany({ appId: id }, { $set: { terminated: true } })
    return ctx.json({})
  })
  .delete('/:id', idParamValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    await app.db.apps.deleteOne({ _id: id })
    await app.db.installations.deleteMany({ appId: id })
    await app.db.tokens.updateMany({ appId: id }, { $set: { terminated: true } })
    return ctx.json({})
  })
  // Per-app user whitelist / blacklist management
  .get('/:id/access', idParamValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    const doc = await app.db.apps.findOne(
      { _id: id },
      { projection: { userWhitelist: 1, userBlacklist: 1 } }
    )
    if (!doc) throw new BusinessError('NOT_FOUND', { msg: 'App not found' })
    return ctx.json({
      whitelistEnabled: doc.userWhitelist !== undefined,
      whitelistCount: doc.userWhitelist?.length ?? 0,
      blacklistCount: doc.userBlacklist?.length ?? 0
    })
  })
  .get('/:id/access/whitelist', idParamValidator, pageQueryValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    const { skip, limit, count } = ctx.req.valid('query')
    const doc = await app.db.apps.findOne({ _id: id }, { projection: { userWhitelist: 1 } })
    if (!doc) throw new BusinessError('NOT_FOUND', { msg: 'App not found' })
    return ctx.json(
      await paginateUserSummaries(app.db, doc.userWhitelist ?? [], skip, limit, count)
    )
  })
  .get('/:id/access/blacklist', idParamValidator, pageQueryValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    const { skip, limit, count } = ctx.req.valid('query')
    const doc = await app.db.apps.findOne({ _id: id }, { projection: { userBlacklist: 1 } })
    if (!doc) throw new BusinessError('NOT_FOUND', { msg: 'App not found' })
    return ctx.json(
      await paginateUserSummaries(app.db, doc.userBlacklist ?? [], skip, limit, count)
    )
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
        await app.db.apps.updateOne(
          { _id: id, userWhitelist: { $exists: false } },
          { $set: { userWhitelist: [] } }
        )
        const latest = await app.db.apps.findOne({ _id: id }, { projection: { userWhitelist: 1 } })
        if (!latest) throw new BusinessError('NOT_FOUND', { msg: 'App not found' })
        await terminateAppTokensExceptUsers(app.db.tokens, id, latest.userWhitelist ?? [])
      } else {
        const result = await app.db.apps.updateOne({ _id: id }, { $unset: { userWhitelist: '' } })
        if (!result.matchedCount) throw new BusinessError('NOT_FOUND', { msg: 'App not found' })
      }
      return ctx.json({})
    }
  )
  .post('/:id/access/whitelist', idParamValidator, userIdsBodyValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    const uniqueIds = [...new Set(ctx.req.valid('json').userIds)]
    await assertUsersExist(app.db, uniqueIds)
    const existing = await app.db.apps.findOne({ _id: id }, { projection: { userWhitelist: 1 } })
    if (!existing) throw new BusinessError('NOT_FOUND', { msg: 'App not found' })
    const wasEnabled = existing.userWhitelist !== undefined
    const updated = await app.db.apps.findOneAndUpdate(
      { _id: id },
      { $addToSet: { userWhitelist: { $each: uniqueIds } } },
      { returnDocument: 'after', projection: { userWhitelist: 1 } }
    )
    if (!updated) throw new BusinessError('NOT_FOUND', { msg: 'App not found' })
    if (!wasEnabled) {
      await terminateAppTokensExceptUsers(app.db.tokens, id, updated.userWhitelist ?? uniqueIds)
    }
    return ctx.json({ count: updated.userWhitelist?.length ?? 0 })
  })
  .delete('/:id/access/whitelist/:userId', appUserParamValidator, async (ctx) => {
    const { app } = ctx.var
    const { id, userId } = ctx.req.valid('param')
    const existing = await app.db.apps.findOne({ _id: id }, { projection: { userWhitelist: 1 } })
    if (!existing) throw new BusinessError('NOT_FOUND', { msg: 'App not found' })
    if (existing.userWhitelist !== undefined) {
      await app.db.apps.updateOne({ _id: id }, { $pull: { userWhitelist: userId } })
      await terminateAppTokensForUsers(app.db.tokens, id, [userId])
    }
    return ctx.json({})
  })
  .post('/:id/access/blacklist', idParamValidator, userIdsBodyValidator, async (ctx) => {
    const { app } = ctx.var
    const { id } = ctx.req.valid('param')
    const uniqueIds = [...new Set(ctx.req.valid('json').userIds)]
    await assertUsersExist(app.db, uniqueIds)
    const updated = await app.db.apps.findOneAndUpdate(
      { _id: id },
      { $addToSet: { userBlacklist: { $each: uniqueIds } } },
      { returnDocument: 'after', projection: { userBlacklist: 1 } }
    )
    if (!updated) throw new BusinessError('NOT_FOUND', { msg: 'App not found' })
    await terminateAppTokensForUsers(app.db.tokens, id, uniqueIds)
    return ctx.json({ count: updated.userBlacklist?.length ?? 0 })
  })
  .delete('/:id/access/blacklist/:userId', appUserParamValidator, async (ctx) => {
    const { app } = ctx.var
    const { id, userId } = ctx.req.valid('param')
    const result = await app.db.apps.updateOne({ _id: id }, { $pull: { userBlacklist: userId } })
    if (!result.matchedCount) throw new BusinessError('NOT_FOUND', { msg: 'App not found' })
    return ctx.json({})
  })
