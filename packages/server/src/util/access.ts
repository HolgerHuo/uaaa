import type { Collection } from 'mongodb'
import type { IAppDoc, ITokenDoc, IUserDoc } from '../db/index.js'

export interface IUserSummary {
  _id: string
  username?: string | undefined
  realname?: string | undefined
  email?: string | undefined
  disabled?: boolean | undefined
}

export interface IAppSummary {
  _id: string
  name?: string | undefined
  description?: string | undefined
  disabled?: boolean | undefined
}

/**
 * Evaluate effective access permission for a user on an application.
 *
 * Uses the stricter permission between per-user lists (appWhitelist/appBlacklist)
 * and per-app lists (userWhitelist/userBlacklist). Operates in strict mode:
 * admins do not bypass app whitelists or blacklists.
 * Blacklist always takes precedence over whitelist.
 */
export function isUserAllowedForApp(
  clientApp: Pick<IAppDoc, '_id' | 'userWhitelist' | 'userBlacklist'>,
  user: Pick<IUserDoc, '_id' | 'appWhitelist' | 'appBlacklist'>
): boolean {
  // User-level restrictions
  if (user.appWhitelist !== undefined && !user.appWhitelist.includes(clientApp._id)) {
    return false
  }
  if (user.appBlacklist?.includes(clientApp._id)) {
    return false
  }
  // App-level restrictions (strict mode: no admin bypass)
  if (clientApp.userBlacklist?.includes(user._id)) {
    return false
  }
  if (clientApp.userWhitelist !== undefined && !clientApp.userWhitelist.includes(user._id)) {
    return false
  }
  return true
}

export async function terminateAppTokensForUsers(
  tokens: Collection<ITokenDoc>,
  appId: string,
  userIds: string[]
) {
  if (!userIds.length) return
  await tokens.updateMany(
    { appId, userId: { $in: userIds }, terminated: { $ne: true } },
    { $set: { terminated: true } }
  )
}

export async function terminateAppTokensExceptUsers(
  tokens: Collection<ITokenDoc>,
  appId: string,
  allowedUserIds: string[]
) {
  await tokens.updateMany(
    { appId, userId: { $nin: allowedUserIds }, terminated: { $ne: true } },
    { $set: { terminated: true } }
  )
}

export async function terminateUserTokensForApps(
  tokens: Collection<ITokenDoc>,
  userId: string,
  appIds: string[]
) {
  if (!appIds.length) return
  await tokens.updateMany(
    { userId, appId: { $in: appIds }, terminated: { $ne: true } },
    { $set: { terminated: true } }
  )
}

export async function terminateUserTokensExceptApps(
  tokens: Collection<ITokenDoc>,
  userId: string,
  allowedAppIds: string[],
  uaaaAppId: string
) {
  await tokens.updateMany(
    { userId, appId: { $nin: [uaaaAppId, ...allowedAppIds] }, terminated: { $ne: true } },
    { $set: { terminated: true } }
  )
}

export function formatUserSummary(
  doc: Pick<IUserDoc, '_id' | 'disabled'> & {
    claims?: {
      username?: { value: string } | undefined
      realname?: { value: string } | undefined
      email?: { value: string } | undefined
    }
  }
): IUserSummary {
  return {
    _id: doc._id,
    username: doc.claims?.username?.value,
    realname: doc.claims?.realname?.value,
    email: doc.claims?.email?.value,
    disabled: doc.disabled ? true : undefined
  }
}

export function formatAppSummary(
  doc: Pick<IAppDoc, '_id' | 'name' | 'description' | 'disabled'>
): IAppSummary {
  return {
    _id: doc._id,
    name: doc.name,
    description: doc.description,
    disabled: doc.disabled ? true : undefined
  }
}
