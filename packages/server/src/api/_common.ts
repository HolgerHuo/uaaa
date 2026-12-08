import { arktypeValidator } from '@hono/arktype-validator'
import { type } from 'arktype'
import { Hono } from 'hono'

export const idParamValidator = arktypeValidator(
  'param',
  type({
    id: 'string'
  })
)

export const pageQueryValidator = arktypeValidator(
  'query',
  type({
    skip: type('string.integer.parse').narrow((v) => v >= 0),
    limit: type('string.integer.parse').narrow((v) => 5 <= v && v <= 100),
    'count?': type('string.integer.parse')
      .narrow((v) => 0 <= v && v <= 1)
      .pipe((v) => !!v)
  })
)

export const searchQueryValidator = arktypeValidator(
  'query',
  type({
    skip: type('string.integer.parse').narrow((v) => v >= 0),
    limit: type('string.integer.parse').narrow((v) => 5 <= v && v <= 100),
    'count?': type('string.integer.parse')
      .narrow((v) => 0 <= v && v <= 1)
      .pipe((v) => !!v),
    'search?': type('string').narrow((v) => v.length <= 256 && !v.includes('\0')),
    'disabled?': type('string')
      .narrow((v) => v === '0' || v === '1')
      .pipe((v) => v === '1')
  })
)

declare module '../index.js' {
  interface IHookMap {
    'route:extendGlobal'(parent: Hono): void
    'route:extendPlugin'(parent: Hono): void
  }
}
