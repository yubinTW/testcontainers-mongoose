import mongoose from 'mongoose'
import { StartedTestContainer } from 'testcontainers'
import { MongoDBContainer } from '@testcontainers/mongodb'
import { clearOwnedDatabase, closeOwnedConnection } from './ownedConnection.js'

export type StartedMongoTestContainer = {
  container: StartedTestContainer
  getUri: () => string
  getConnectionString: () => string
  closeDatabase: () => Promise<void>
  clearDatabase: () => Promise<void>
  stop: () => Promise<void>
}

export const startedMongoTestContainerOf: (imageName?: string) => Promise<StartedMongoTestContainer> = async (
  imageName = 'mongo:4.4.26'
) => {
  const startedMongoTestContainer = await new MongoDBContainer(imageName).start()

  const getUri = () => startedMongoTestContainer.getConnectionString()
  let active = true

  /**
   * Close db connection
   */
  const closeDatabase = async () => {
    if (!active) return
    active = false
    try {
      await closeOwnedConnection(mongoose.connection, getUri())
    } finally {
      await startedMongoTestContainer.stop()
    }
  }

  /**
   * Delete db collections
   */
  const clearDatabase = async () => {
    if (!active) throw new Error('Cannot clear database: test container has been stopped')
    await clearOwnedDatabase(mongoose.connection, getUri())
  }

  /**
   * Stop the container
   */
  const stop = async () => {
    if (!active) return
    active = false
    await startedMongoTestContainer.stop()
  }

  return {
    container: startedMongoTestContainer,
    getUri,
    getConnectionString: getUri,
    closeDatabase,
    clearDatabase,
    stop
  }
}
