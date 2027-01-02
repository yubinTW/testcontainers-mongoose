import { describe, expect, it, vi } from 'vitest'
import mongoose, { Schema } from 'mongoose'
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb'
import { startedMongoTestContainerOf } from '../src/startedMongoTestContainer'
import * as dbHandler from '../src/testcontainers-mongoose'

const schema = new Schema({ name: String })
// Run the ownership safety regression against an upstream-supported server.
const image = 'mongo:8.0'

describe('database ownership regression tests', () => {
  it('connects, writes, clears and closes an owned MongoDB 8 database', async () => {
    await dbHandler.connect(image)
    try {
      const hello = await mongoose.connection.db?.admin().command({ hello: 1 })
      expect(hello).toMatchObject({ setName: 'rs0', isWritablePrimary: true })
      const Owned = mongoose.model('ModernOwnedRecord', schema)
      await Owned.create({ name: 'remove me' })
      expect(await Owned.countDocuments()).toBe(1)
      await dbHandler.clearDatabase()
      expect(await Owned.countDocuments()).toBe(0)
    } finally {
      await dbHandler.closeDatabase()
    }
    expect(mongoose.connection.readyState).toBe(0)
  })

  it('cleans up a real container and owned connection after a late initialization failure', async () => {
    const failure = new Error('simulated failure after real MongoDB connection')
    const realStart = MongoDBContainer.prototype.start
    const realConnect = mongoose.connect.bind(mongoose)
    let started: StartedMongoDBContainer | undefined
    const startSpy = vi.spyOn(MongoDBContainer.prototype, 'start').mockImplementationOnce(async function (
      this: MongoDBContainer
    ) {
      started = await realStart.call(this)
      vi.spyOn(started, 'stop')
      return started
    })
    const connectSpy = vi.spyOn(mongoose, 'connect').mockImplementationOnce(async (uri, options) => {
      await realConnect(uri, options)
      throw failure
    })

    try {
      await expect(dbHandler.connect(image)).rejects.toBe(failure)
      expect(started).toBeDefined()
      expect(started?.stop).toHaveBeenCalledOnce()
      expect(mongoose.connection.readyState).toBe(0)
      expect(() => dbHandler.getMongodbConnectionString()).toThrow('Test container is not running')
      await dbHandler.closeDatabase()
      expect(started?.stop).toHaveBeenCalledOnce()
    } finally {
      connectSpy.mockRestore()
      startSpy.mockRestore()
      try {
        await dbHandler.closeDatabase()
      } finally {
        if (mongoose.connection.readyState !== 0) await mongoose.disconnect()
      }
    }

    // A new startup after successful rollback must still work.
    await dbHandler.connect(image)
    try {
      expect(mongoose.connection.readyState).toBe(1)
    } finally {
      await Promise.all([dbHandler.closeDatabase(), dbHandler.closeDatabase()])
    }
    expect(mongoose.connection.readyState).toBe(0)
  })

  it('supports manual direct connections to MongoDB 8', async () => {
    const container = await startedMongoTestContainerOf(image)
    try {
      await mongoose.connect(container.getUri(), { directConnection: true })
      const hello = await mongoose.connection.db?.admin().command({ hello: 1 })
      expect(hello).toMatchObject({ setName: 'rs0', isWritablePrimary: true })
      const Owned = mongoose.model('ModernManualRecord', schema)
      await Owned.create({ name: 'remove me' })
      expect(await Owned.countDocuments()).toBe(1)
      await container.clearDatabase()
      expect(await Owned.countDocuments()).toBe(0)
    } finally {
      await container.closeDatabase()
    }
    expect(mongoose.connection.readyState).toBe(0)
  })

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
