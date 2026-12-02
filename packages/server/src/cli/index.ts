#!/usr/bin/env node
import { SECURITY_LEVEL } from '@uaaa/core'
import { Builtins, Cli, Command, Option } from 'clipanion'
import bcrypt from 'bcrypt'
import type { Document } from 'mongodb'
import { nanoid } from 'nanoid'
import { readFile } from 'node:fs/promises'
import * as t from 'typanion'
import { App, type IUserClaims } from '../index.js'
import {
  rAppId,
  terminateAppTokensExceptUsers,
  terminateAppTokensForUsers
} from '../util/index.js'

abstract class BaseCommand extends Command {
  configJson = Option.String(`--config-json`, {
    env: 'UAAA_SERVER_CONFIG_JSON',
    hidden: true,
    required: false
  })
  config = Option.String(`--config`, { env: 'UAAA_SERVER_CONFIG_PATH' })
  private _app?: Promise<App>

  private async _getConfigText() {
    if (this.configJson) return this.configJson
    if (this.config) return readFile(this.config, `utf8`)
    throw new Error(`Config path is required`)
  }

  private async _getApp() {
    const configText = await this._getConfigText()
    const config = JSON.parse(configText)
    const app = new App(config)
    await app.init()
    return app
  }

  async getApp() {
    return (this._app ??= this._getApp())
  }
}

class ServeCommand extends BaseCommand {
  static paths = [[`serve`], [`s`]]
  static usage = Command.Usage({})

  async execute() {
    const app = await this.getApp()
    await app.start()
  }
}

class FindUserCommand extends BaseCommand {
  static paths = [[`find-user`], [`fu`]]
  static usage = Command.Usage({})

  userId = Option.String(`-u,--id`, { required: false })
  userName = Option.String(`-n,--username`, { required: false })
  realName = Option.String(`-r,--realname`, { required: false })
  userEmail = Option.String(`-e,--email`, { required: false })
  isAdmin = Option.Boolean(`-a,--admin`, { required: false })
  fields = Option.Array(`-f,--fields`, { required: false })
  pageSize = Option.String(`-s,--size`, '10', { validator: t.isNumber() })
  page = Option.String(`-p,--page`, '1', { validator: t.isNumber() })

  async execute() {
    const app = await this.getApp()
    const filter: Document = {}
    if (this.userId) filter._id = this.userId
    if (this.userName) filter[`claims.username.value`] = this.userName
    if (this.realName) filter[`claims.realname.value`] = this.realName
    if (this.userEmail) filter[`claims.email.value`] = this.userEmail
    if (this.isAdmin) filter[`claims.is_admin.value`] = 'true'
    if (this.fields) {
      if (this.fields.length & 1) throw new Error(`Fields must be in pairs`)
      for (let i = 0; i < this.fields.length; i += 2) {
        const key = this.fields[i]
        const rawValue = this.fields[i + 1]
        const value = rawValue.match(/^[0-9\{\[]/) ? JSON.parse(rawValue) : rawValue
        filter[key] = value
      }
    }
    const skip = this.pageSize * (this.page - 1)
    const limit = this.pageSize
    const count = await app.db.users.countDocuments(filter)
    const items = await app.db.users.find(filter).skip(skip).limit(limit).toArray()
    await app.stop()
    console.group(`Total ${count} users found`)
    for (const item of items) {
      console.group(`User ${item._id}`)
      for (const [k, v] of Object.entries(item.claims)) {
        if (v) {
          console.log(`${k}${v.verified ? ' [verified]' : ''}: ${v.value}`)
        } else {
          console.log(`${k}: [not set]`)
        }
      }
      console.groupEnd()
    }
    console.groupEnd()
    const totalPages = Math.ceil(count / this.pageSize)
    console.log(`Page ${this.page}/${totalPages}`)
  }
}

class UpdateUserCommand extends BaseCommand {
  static paths = [[`update-user`], [`uu`]]
  static usage = Command.Usage({})

  userId = Option.String(`-u,--id`, { required: true })
  setUserName = Option.String(`-sn,--set-username`)
  setEmail = Option.String(`-se,--set-email`)
  setAdmin = Option.String(`-sa,--set-admin`, { validator: t.isBoolean() })
  setFields = Option.Array(`-sf,--set-fields`)

  async execute() {
    const app = await this.getApp()
    const filter: Document = { _id: this.userId }
    const update: Document = { $set: {}, $unset: {} }
    if (this.setUserName) update.$set[`claims.username.value`] = this.setUserName
    if (this.setEmail) update.$set[`claims.email.value`] = this.setEmail
    if (this.setAdmin !== undefined) {
      if (this.setAdmin) {
        update.$set[`claims.is_admin.value`] = 'true'
      } else {
        update.$unset[`claims.is_admin`] = ''
      }
    }
    if (this.setFields) {
      if (this.setFields.length & 1) throw new Error(`Fields must be in pairs`)
      for (let i = 0; i < this.setFields.length; i += 2) {
        const key = this.setFields[i]
        const rawValue = this.setFields[i + 1]
        const value = rawValue.match(/^[0-9\{\[]/) ? JSON.parse(rawValue) : rawValue
        update.$set[key] = value
      }
    }
    const result = await app.db.users.updateOne(filter, update)
    await app.stop()
    console.log(`Matched ${result.matchedCount} documents`)
    console.log(`Modified ${result.modifiedCount} documents`)
  }
}

class FindCredentialCommand extends BaseCommand {
  static paths = [[`find-credential`], [`fc`]]
  static usage = Command.Usage({})

  userId = Option.String(`-u,--id`, { required: false })
  credentialId = Option.String(`-c,--credential`, { required: false })
  credentialType = Option.String(`-t,--type`, { required: false })
  userIdentifier = Option.String(`-ui,--user-identifier`, { required: false })
  globalIdentifier = Option.String(`-gi,--global-identifier`, { required: false })
  securityLevel = Option.String(`-sl,--security-level`, {
    required: false,
    validator: t.isNumber()
  })
  fields = Option.Array(`-f,--fields`, { required: false })
  pageSize = Option.String(`-s,--size`, '10', { validator: t.isNumber() })
  page = Option.String(`-p,--page`, '1', { validator: t.isNumber() })

  async execute() {
    const app = await this.getApp()
    const filter: Document = {}
    if (this.userId) filter.userId = this.userId
    if (this.credentialId) filter._id = this.credentialId
    if (this.credentialType) filter.type = this.credentialType
    if (this.userIdentifier) filter.userIdentifier = this.userIdentifier
    if (this.globalIdentifier) filter.globalIdentifier = this.globalIdentifier
    if (this.securityLevel !== undefined) filter.securityLevel = this.securityLevel
    if (this.fields) {
      if (this.fields.length & 1) throw new Error(`Fields must be in pairs`)
      for (let i = 0; i < this.fields.length; i += 2) {
        const key = this.fields[i]
        const rawValue = this.fields[i + 1]
        const value = rawValue.match(/^[0-9\{\[]/) ? JSON.parse(rawValue) : rawValue
        filter[key] = value
      }
    }
    const skip = this.pageSize * (this.page - 1)
    const limit = this.pageSize
    const count = await app.db.credentials.countDocuments(filter)
    const items = await app.db.credentials.find(filter).skip(skip).limit(limit).toArray()
    await app.stop()
    console.group(`Total ${count} credentials found`)
    for (const item of items) {
      console.group(`Credential ${item._id}`)
      console.log(`User ID          : ${item.userId}`)
      console.log(`Type             : ${item.type}`)
      console.log(`User Identifier  : ${item.userIdentifier}`)
      console.log(`Global Identifier: ${item.globalIdentifier}`)
      console.log(`Data             : ${item.data}`)
      console.log(`Remark           : ${item.remark}`)
      console.log(`Security Level   : ${item.securityLevel}`)
      console.groupEnd()
    }
    console.groupEnd()
    const totalPages = Math.ceil(count / this.pageSize)
    console.log(`Page ${this.page}/${totalPages}`)
  }
}

class UpdateCredentialCommand extends BaseCommand {
  static paths = [[`update-credential`], [`uc`]]
  static usage = Command.Usage({})

  credentialId = Option.String(`-c,--credential`, { required: true })
  setRemark = Option.String(`-sr,--set-remark`)
  setSecurityLevel = Option.String(`-ssl,--set-security-level`, {
    validator: t.cascade(t.isNumber(), [t.isInteger(), t.isInInclusiveRange(0, 4)])
  })

  async execute() {
    const app = await this.getApp()
    const filter: Document = { _id: this.credentialId }
    const update: Document = { $set: {} }
    if (this.setRemark) update.$set.remark = this.setRemark
    if (this.setSecurityLevel !== undefined) update.$set.securityLevel = this.setSecurityLevel
    const result = await app.db.credentials.updateOne(filter, update)
    await app.stop()
    console.log(`Matched ${result.matchedCount} documents`)
    console.log(`Modified ${result.modifiedCount} documents`)
  }
}

class RegisterUserCommand extends BaseCommand {
  static paths = [[`register-user`], [`ru`]]
  static usage = Command.Usage({})

  username = Option.String(`-u,--username`, { required: true })
  claims = Option.Array(`-c,--claim`, { required: false, arity: 3 })
  appWhitelist = Option.Array(`-aw,--app-whitelist`, { required: false })
  appBlacklist = Option.Array(`-ab,--app-blacklist`, { required: false })

  async execute() {
    const app = await this.getApp()
    const now = Date.now()
    const claims: IUserClaims = {
      username: { value: this.username },
      ...Object.fromEntries(
        this.claims?.map(([name, value, verified]) => [
          name,
          {
            value,
            verified: ['1', 'true', 'verified'].includes(verified.toLowerCase()) ? true : undefined
          }
        ]) || []
      )
    }
    // Validate app IDs in whitelist
    if (this.appWhitelist) {
      for (const appId of this.appWhitelist) {
        if (!rAppId.test(appId)) {
          throw new Error(`Invalid app ID in whitelist: ${appId}`)
        }
      }
    }
    // Validate app IDs in blacklist
    if (this.appBlacklist) {
      for (const appId of this.appBlacklist) {
        if (!rAppId.test(appId)) {
          throw new Error(`Invalid app ID in blacklist: ${appId}`)
        }
      }
    }
    const { insertedId: userId } = await app.db.users.insertOne({
      _id: nanoid(),
      claims,
      salt: nanoid(),
      ...(this.appWhitelist && this.appWhitelist.length > 0 ? { appWhitelist: this.appWhitelist } : {}),
      ...(this.appBlacklist && this.appBlacklist.length > 0 ? { appBlacklist: this.appBlacklist } : {})
    })
    console.log(`User ${userId} registered username=${this.username} email=${claims.email?.value}`)
    if (claims.email?.verified) {
      // Add email credential
      const { insertedId } = await app.db.credentials.insertOne({
        _id: nanoid(),
        globalIdentifier: claims.email.value,
        userIdentifier: '',
        userId: userId,
        type: 'email',
        data: claims.email.value,
        secret: '',
        remark: '',
        validAfter: now,
        validBefore: now + 100 * 365 * 24 * 60 * 60 * 1000,
        validCount: Number.MAX_SAFE_INTEGER,
        createdAt: now,
        updatedAt: now,
        securityLevel: 2
      })
      console.log(`Credential ${insertedId} created for email ${claims.email.value}`)
    }
    if (claims.phone?.verified) {
      // Add phone credential
      const { insertedId } = await app.db.credentials.insertOne({
        _id: nanoid(),
        globalIdentifier: claims.phone.value,
        userIdentifier: '',
        userId: userId,
        type: 'sms',
        data: claims.phone.value,
        secret: '',
        remark: '',
        validAfter: now,
        validBefore: now + 100 * 365 * 24 * 60 * 60 * 1000,
        validCount: Number.MAX_SAFE_INTEGER,
        createdAt: now,
        updatedAt: now,
        securityLevel: 3
      })
      console.log(`Credential ${insertedId} created for phone ${claims.phone.value}`)
    }
    await app.stop()
    console.log(`User ${userId} registered successfully`)
  }
}

class SetPasswordCommand extends BaseCommand {
  static paths = [['set-password'], ['sp']]
  static usage = Command.Usage({})

  userId = Option.String('-u,--user', { required: true })
  password = Option.String('-p,--password', { required: true })

  async execute() {
    const app = await this.getApp()
    const user = await app.db.users.findOne({ _id: this.userId })
    if (!user) throw new Error(`User ${this.userId} not found`)

    const hashed = await bcrypt.hash(this.password, 10)
    const now = Date.now()

    const { upsertedCount, modifiedCount } = await app.db.credentials.updateOne(
      { userId: this.userId, type: 'password' as const },
      {
        $setOnInsert: {
          _id: nanoid(),
          createdAt: now
        },
        $set: {
          userIdentifier: '',
          data: '',
          secret: hashed,
          remark: '',
          securityLevel: SECURITY_LEVEL.MEDIUM,
          validAfter: now,
          validBefore: now + 100 * 365 * 24 * 60 * 60 * 1000,
          validCount: Number.MAX_SAFE_INTEGER,
          updatedAt: now
        },
        $unset: { disabled: '' as never }
      },
      { upsert: true }
    )

    if (upsertedCount) {
      console.log(`Password credential created for user ${this.userId}`)
    } else if (modifiedCount) {
      console.log(`Password credential updated for user ${this.userId}`)
    }
    await app.stop()
  }
}

class UpdateAppCommand extends BaseCommand {
  static paths = [[`update-app`], [`ua`]]
  static usage = Command.Usage({
    description: 'Manage per-app user whitelist and blacklist'
  })

  appId = Option.String(`-a,--app`, { required: true })
  enableWhitelist = Option.Boolean(`--enable-whitelist`, { required: false })
  disableWhitelist = Option.Boolean(`--disable-whitelist`, { required: false })
  addWhitelist = Option.Array(`--add-whitelist`, { required: false })
  removeWhitelist = Option.Array(`--remove-whitelist`, { required: false })
  addBlacklist = Option.Array(`--add-blacklist`, { required: false })
  removeBlacklist = Option.Array(`--remove-blacklist`, { required: false })

  async execute() {
    if (this.enableWhitelist && this.disableWhitelist) {
      throw new Error('Cannot specify both --enable-whitelist and --disable-whitelist')
    }
    const app = await this.getApp()
    try {
      const appDoc = await app.db.apps.findOne({ _id: this.appId })
      if (!appDoc) throw new Error(`App ${this.appId} not found`)

      const addedUserIds = [
        ...new Set([...(this.addWhitelist ?? []), ...(this.addBlacklist ?? [])])
      ]
      if (addedUserIds.length) {
        const count = await app.db.users.countDocuments({ _id: { $in: addedUserIds } })
        if (count !== addedUserIds.length) {
          throw new Error('One or more specified user IDs do not exist')
        }
      }

      if (this.disableWhitelist) {
        await app.db.apps.updateOne({ _id: this.appId }, { $unset: { userWhitelist: '' } })
      } else {
        if (this.enableWhitelist && appDoc.userWhitelist === undefined) {
          await app.db.apps.updateOne({ _id: this.appId }, { $set: { userWhitelist: [] } })
        }
        if (this.addWhitelist?.length) {
          await app.db.apps.updateOne(
            { _id: this.appId },
            { $addToSet: { userWhitelist: { $each: [...new Set(this.addWhitelist)] } } }
          )
        }
        if (this.removeWhitelist?.length) {
          await app.db.apps.updateOne(
            { _id: this.appId },
            { $pull: { userWhitelist: { $in: this.removeWhitelist } } }
          )
        }
      }

      if (this.addBlacklist?.length) {
        await app.db.apps.updateOne(
          { _id: this.appId },
          { $addToSet: { userBlacklist: { $each: [...new Set(this.addBlacklist)] } } }
        )
        await terminateAppTokensForUsers(app.db.tokens, this.appId, [...new Set(this.addBlacklist)])
      }
      if (this.removeBlacklist?.length) {
        await app.db.apps.updateOne(
          { _id: this.appId },
          { $pull: { userBlacklist: { $in: this.removeBlacklist } } }
        )
      }

      const updated = await app.db.apps.findOne({ _id: this.appId })
      if (updated?.userWhitelist !== undefined) {
        await terminateAppTokensExceptUsers(app.db.tokens, this.appId, updated.userWhitelist)
      }

      console.log(`Updated app ${this.appId}`)
      console.log(
        `User Whitelist : ${
          updated?.userWhitelist !== undefined ? JSON.stringify(updated.userWhitelist) : '[disabled]'
        }`
      )
      console.log(`User Blacklist : ${JSON.stringify(updated?.userBlacklist ?? [])}`)
    } finally {
      await app.stop()
    }
  }
}

const [node, app, ...args] = process.argv

const cli = new Cli({
  binaryLabel: `UAAA Server`,
  binaryName: `uaaa-server`
})

cli.register(ServeCommand)
cli.register(FindUserCommand)
cli.register(UpdateUserCommand)
cli.register(UpdateAppCommand)
cli.register(FindCredentialCommand)
cli.register(UpdateCredentialCommand)
cli.register(RegisterUserCommand)
cli.register(SetPasswordCommand)
cli.register(Builtins.HelpCommand)
cli.register(Builtins.VersionCommand)
cli.runExit(args)
