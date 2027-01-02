import { MongoDBContainer } from '@testcontainers/mongodb'
import mongoose from 'mongoose'
import { createContainerLifecycle } from './containerLifecycle.js'
import { clearOwnedDatabase, closeOwnedConnection } from './ownedConnection.js'

type Attempt = {
  startup?: Promise<void>
  lifecycle?: ReturnType<typeof createContainerLifecycle>
  uri?: string
  ready: boolean
  closing: boolean
}

let current: Attempt | undefined

const teardown = async (attempt: Attempt) => {
  try {
    await attempt.lifecycle?.teardown(async () => {
      if (attempt.uri) await closeOwnedConnection(mongoose.connection, attempt.uri)
    })
  } finally {
    // A failed stop retains the inactive attempt for a later cleanup retry.
    if (current === attempt && (!attempt.lifecycle || attempt.lifecycle.isStopped())) current = undefined
  }
}

/**
 * Connect to mongo container.
 */
export const connect = async (image = 'mongo:4.4.26') => {
  if (current) throw new Error('Test container lifecycle already exists; call closeDatabase() before connecting again')

  const attempt: Attempt = { ready: false, closing: false }
  current = attempt
  attempt.startup = (async () => {
    try {
      const container = await new MongoDBContainer(image).start()
      attempt.lifecycle = createContainerLifecycle(() => container.stop())
      attempt.uri = container.getConnectionString()
      await mongoose.connect(attempt.uri, { directConnection: true })
      attempt.ready = true
    } catch (startupError) {
      try {
        await teardown(attempt)
      } catch (cleanupError) {
        throw new AggregateError([startupError, cleanupError], 'Test container startup and cleanup failed')
      }
      throw startupError
    }
  })()

  await attempt.startup
}

/**
 * Close db connection. Wait for an in-flight startup rather than leaking it.
 */
export const closeDatabase = async () => {
  const attempt = current
  if (!attempt) return
  attempt.closing = true
  // The caller of connect receives the startup error; close can retry cleanup.
  await attempt.startup?.catch(() => undefined)
  await teardown(attempt)
}

/**
 * Get Mongodb Connection String
 */
export const getMongodbConnectionString = () => {
  const attempt = current
  if (!attempt?.ready || attempt.closing || !attempt.lifecycle?.isActive() || !attempt.uri) {
    throw new Error('Test container is not running')
  }
  return attempt.uri
}

/**
 * Delete db collections
 */
export const clearDatabase = async () => {
  const attempt = current
  if (!attempt?.ready || attempt.closing || !attempt.lifecycle?.isActive() || !attempt.uri) {
    throw new Error('Cannot clear database: test container is not running')
  }
  await clearOwnedDatabase(mongoose.connection, attempt.uri)
}
