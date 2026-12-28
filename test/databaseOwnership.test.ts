import { describe, expect, it } from 'vitest'
import mongoose, { Schema } from 'mongoose'
import { MongoDBContainer } from '@testcontainers/mongodb'
import { startedMongoTestContainerOf } from '../src/startedMongoTestContainer'
import * as dbHandler from '../src/testcontainers-mongoose'

const schema = new Schema({ name: String })
const image = 'mongo:4.4.26'

describe('database ownership regression tests', () => {
  it('manual container cannot clear or close an unrelated default connection', async () => {
    const owned = await startedMongoTestContainerOf(image)
    try {
      const unrelated = await new MongoDBContainer(image).start()
      try {
        await mongoose.connect(unrelated.getConnectionString(), { directConnection: true })
        const Sentinel = mongoose.model('ManualOwnershipSentinel', schema)
        await Sentinel.create({ name: 'keep me' })

        await expect(owned.clearDatabase()).rejects.toThrow('no active default Mongoose connection')
        await owned.closeDatabase()

        expect(mongoose.connection.readyState).toBe(1)
        expect(await Sentinel.countDocuments()).toBe(1)
      } finally {
        await mongoose.connection.close()
        await unrelated.stop()
      }
    } finally {
      await owned.stop()
    }
  })

  it('automatic cleanup does not touch a replacement default connection', async () => {
    await dbHandler.connect(image)
    try {
      await mongoose.connection.close()
      const unrelated = await new MongoDBContainer(image).start()
      try {
        await mongoose.connect(unrelated.getConnectionString(), { directConnection: true })
        const Sentinel = mongoose.model('AutomaticOwnershipSentinel', schema)
        await Sentinel.create({ name: 'keep me' })

        await expect(dbHandler.clearDatabase()).rejects.toThrow('no active default Mongoose connection')
        await dbHandler.closeDatabase()

        expect(mongoose.connection.readyState).toBe(1)
        expect(await Sentinel.countDocuments()).toBe(1)
      } finally {
        await mongoose.connection.close()
        await unrelated.stop()
      }
    } finally {
      await dbHandler.closeDatabase()
    }
  })

  it('closing an owned default connection leaves independent connections open', async () => {
    await dbHandler.connect(image)
    try {
      const unrelated = await new MongoDBContainer(image).start()
      try {
        const independent = await mongoose
          .createConnection(unrelated.getConnectionString(), {
            directConnection: true
          })
          .asPromise()
        try {
          const Sentinel = independent.model('IndependentOwnershipSentinel', schema)
          await Sentinel.create({ name: 'keep me' })

          await dbHandler.clearDatabase()
          expect(await Sentinel.countDocuments()).toBe(1)
          await dbHandler.closeDatabase()
          expect(mongoose.connection.readyState).toBe(0)
          expect(independent.readyState).toBe(1)
          expect(await Sentinel.countDocuments()).toBe(1)
        } finally {
          await independent.close()
        }
      } finally {
        await unrelated.stop()
      }
    } finally {
      await dbHandler.closeDatabase()
    }
  })
})
