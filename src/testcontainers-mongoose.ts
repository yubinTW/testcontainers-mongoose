import { MongoDBContainer, StartedMongoDBContainer } from '@testcontainers/mongodb'
import mongoose from 'mongoose'
import { clearOwnedDatabase, closeOwnedConnection } from './ownedConnection.js'

let mongoContainer: StartedMongoDBContainer | undefined

/**
 * Connect to mongo container.
 */
export const connect = async (image = 'mongo:4.4.26') => {
  mongoContainer = await new MongoDBContainer(image).start()
  const uri = mongoContainer.getConnectionString()
  await mongoose.connect(uri, { directConnection: true })
}

/**
 * Close db connection
 */
export const closeDatabase = async () => {
  const container = mongoContainer
  if (!container) return
  mongoContainer = undefined
  try {
    await closeOwnedConnection(mongoose.connection, container.getConnectionString())
  } finally {
    await container.stop()
  }
}

/**
 * Delete db collections
 */
export const clearDatabase = async () => {
  if (!mongoContainer) throw new Error('Cannot clear database: test container is not running')
  await clearOwnedDatabase(mongoose.connection, mongoContainer.getConnectionString())
}

/**
 * Get Mongodb Connection String
 */
export const getMongodbConnectionString = () => {
  if (!mongoContainer) throw new Error('Test container is not running')
  return mongoContainer.getConnectionString()
}
