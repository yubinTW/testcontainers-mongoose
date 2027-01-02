import mongoose from 'mongoose'
import { StartedTestContainer } from 'testcontainers'
import { MongoDBContainer } from '@testcontainers/mongodb'
import { createContainerLifecycle } from './containerLifecycle.js'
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
  const lifecycle = createContainerLifecycle(() => startedMongoTestContainer.stop())

  /**
   * Close db connection
   */
  const closeDatabase = async () => {
    await lifecycle.teardown(() => closeOwnedConnection(mongoose.connection, getUri()))
  }

  /**
   * Delete db collections
   */
  const clearDatabase = async () => {
    if (!lifecycle.isActive()) throw new Error('Cannot clear database: test container has been stopped')
    await clearOwnedDatabase(mongoose.connection, getUri())
  }

  /**
   * Stop the container
   */
  const stop = async () => {
    await lifecycle.teardown()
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
