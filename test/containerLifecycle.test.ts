import { afterEach, describe, expect, it, vi } from 'vitest'
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb'
import mongoose, { type Connection } from 'mongoose'
import * as dbHandler from '../src/testcontainers-mongoose'
import { startedMongoTestContainerOf } from '../src/startedMongoTestContainer'

const uri = 'mongodb://localhost:32768'

const deferred = <T>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

const mockContainer = () => {
  const stop = vi.fn().mockResolvedValue(undefined)
  const getConnectionString = vi.fn().mockReturnValue(uri)
  const container = { stop, getConnectionString } as unknown as StartedMongoDBContainer
  const start = vi.spyOn(MongoDBContainer.prototype, 'start').mockResolvedValue(container)
  return { container, start, stop, getConnectionString }
}

const mockOwnedConnection = (endpoint = uri) => {
  const client = new mongoose.mongo.MongoClient(endpoint, { directConnection: true })
  const close = vi.fn().mockResolvedValue(undefined)
  const connection = {
    readyState: 1,
    db: {},
    getClient: () => client,
    close
  } as unknown as Connection
  vi.spyOn(mongoose, 'connection', 'get').mockReturnValue(connection)
  return close
}

afterEach(async () => {
  try {
    await dbHandler.closeDatabase()
  } finally {
    vi.restoreAllMocks()
  }
})

describe('automatic container failure-safe lifecycle', () => {
  it('can close before connect and repeatedly without touching an unrelated connection', async () => {
    const { start, stop } = mockContainer()
    const close = mockOwnedConnection('mongodb://localhost:32769')
    await dbHandler.closeDatabase()
    await dbHandler.closeDatabase()
    expect(start).not.toHaveBeenCalled()
    expect(stop).not.toHaveBeenCalled()
    expect(close).not.toHaveBeenCalled()
    expect(() => dbHandler.getMongodbConnectionString()).toThrow('Test container is not running')
  })

  it('clears state after container start rejection and allows another connect', async () => {
    const failure = new Error('Docker start failed')
    const { start, stop } = mockContainer()
    start.mockRejectedValueOnce(failure)
    const connect = vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose)
    await expect(dbHandler.connect()).rejects.toBe(failure)
    expect(connect).not.toHaveBeenCalled()
    expect(stop).not.toHaveBeenCalled()
    await expect(dbHandler.clearDatabase()).rejects.toThrow('test container is not running')
    await dbHandler.connect()
    await dbHandler.closeDatabase()
    expect(stop).toHaveBeenCalledOnce()
  })

  it('stops a started container if reading its URI fails', async () => {
    const failure = new Error('mapped port unavailable')
    const { stop, getConnectionString } = mockContainer()
    getConnectionString.mockImplementationOnce(() => {
      throw failure
    })
    const connect = vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose)
    await expect(dbHandler.connect()).rejects.toBe(failure)
    expect(connect).not.toHaveBeenCalled()
    expect(stop).toHaveBeenCalledOnce()
    expect(() => dbHandler.getMongodbConnectionString()).toThrow('Test container is not running')
  })

  it('stops after connection rejection but never closes an unrelated default connection', async () => {
    const failure = new Error('connect failed')
    const { stop } = mockContainer()
    const close = mockOwnedConnection('mongodb://localhost:32769')
    vi.spyOn(mongoose, 'connect').mockRejectedValueOnce(failure)
    await expect(dbHandler.connect()).rejects.toBe(failure)
    expect(stop).toHaveBeenCalledOnce()
    expect(close).not.toHaveBeenCalled()
    await dbHandler.closeDatabase()
    expect(stop).toHaveBeenCalledOnce()
  })

  it('closes a verified owned connection if startup rejects after the connection becomes active', async () => {
    const failure = new Error('late startup failure')
    const { stop } = mockContainer()
    const close = mockOwnedConnection()
    vi.spyOn(mongoose, 'connect').mockRejectedValueOnce(failure)
    await expect(dbHandler.connect()).rejects.toBe(failure)
    expect(close).toHaveBeenCalledOnce()
    expect(stop).toHaveBeenCalledOnce()
  })

  it('preserves startup and stop errors and allows teardown retry without exposing stale URI', async () => {
    const startupError = new Error('connect failed')
    const stopError = new Error('stop failed')
    const { stop, start } = mockContainer()
    stop.mockRejectedValueOnce(stopError)
    vi.spyOn(mongoose, 'connect').mockRejectedValueOnce(startupError)
    await expect(dbHandler.connect()).rejects.toMatchObject({
      name: 'AggregateError',
      errors: [startupError, stopError]
    })
    expect(() => dbHandler.getMongodbConnectionString()).toThrow('Test container is not running')
    await expect(dbHandler.clearDatabase()).rejects.toThrow('test container is not running')
    await expect(dbHandler.connect()).rejects.toThrow('call closeDatabase()')
    expect(start).toHaveBeenCalledOnce()
    await dbHandler.closeDatabase()
    await dbHandler.closeDatabase()
    expect(stop).toHaveBeenCalledTimes(2)
  })

  it('stops even if owned connection close fails and keeps the original close error', async () => {
    const failure = new Error('close failed')
    const { stop } = mockContainer()
    const close = mockOwnedConnection()
    close.mockRejectedValueOnce(failure)
    vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose)
    await dbHandler.connect()
    await expect(dbHandler.closeDatabase()).rejects.toBe(failure)
    expect(stop).toHaveBeenCalledOnce()
    await dbHandler.closeDatabase()
    expect(close).toHaveBeenCalledOnce()
    expect(stop).toHaveBeenCalledOnce()
  })

  it('preserves both teardown errors and retries a failed container stop', async () => {
    const closeError = new Error('close failed')
    const stopError = new Error('stop failed')
    const { stop } = mockContainer()
    const close = mockOwnedConnection()
    close.mockRejectedValueOnce(closeError)
    stop.mockRejectedValueOnce(stopError)
    vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose)
    await dbHandler.connect()
    await expect(dbHandler.closeDatabase()).rejects.toMatchObject({
      name: 'AggregateError',
      errors: [closeError, stopError]
    })
    expect(() => dbHandler.getMongodbConnectionString()).toThrow('Test container is not running')
    await dbHandler.closeDatabase()
    expect(stop).toHaveBeenCalledTimes(2)
  })

  it('rejects overlapping connects and waits for in-flight startup on concurrent close', async () => {
    const { container, start, stop } = mockContainer()
    const pendingStart = deferred<StartedMongoDBContainer>()
    start.mockReturnValueOnce(pendingStart.promise)
    vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose)
    const connecting = dbHandler.connect()
    await expect(dbHandler.connect()).rejects.toThrow('call closeDatabase()')
    const closing = dbHandler.closeDatabase()
    const otherClose = dbHandler.closeDatabase()
    expect(() => dbHandler.getMongodbConnectionString()).toThrow('Test container is not running')
    pendingStart.resolve(container)
    await Promise.all([connecting, closing, otherClose])
    expect(start).toHaveBeenCalledOnce()
    expect(stop).toHaveBeenCalledOnce()
  })

  it('shares in-flight teardown and rejects clear and connect until stop finishes', async () => {
    const { stop } = mockContainer()
    const pendingStop = deferred<void>()
    stop.mockReturnValueOnce(pendingStop.promise)
    vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose)
    await dbHandler.connect()
    const closing = dbHandler.closeDatabase()
    const otherClose = dbHandler.closeDatabase()
    await expect(dbHandler.clearDatabase()).rejects.toThrow('test container is not running')
    await expect(dbHandler.connect()).rejects.toThrow('call closeDatabase()')
    pendingStop.resolve(undefined)
    await Promise.all([closing, otherClose])
    expect(stop).toHaveBeenCalledOnce()
    await dbHandler.connect()
    await dbHandler.closeDatabase()
    expect(stop).toHaveBeenCalledTimes(2)
  })
})

describe('manual container failure-safe lifecycle', () => {
  it('retries failed stop and does not close the default connection when stopping only', async () => {
    const failure = new Error('stop failed')
    const { stop } = mockContainer()
    stop.mockRejectedValueOnce(failure)
    const close = mockOwnedConnection()
    const container = await startedMongoTestContainerOf()
    await expect(container.stop()).rejects.toBe(failure)
    await expect(container.clearDatabase()).rejects.toThrow('test container has been stopped')
    await container.stop()
    await container.closeDatabase()
    expect(close).not.toHaveBeenCalled()
    expect(stop).toHaveBeenCalledTimes(2)
  })

  it('reports both failures, retries stop, and shares concurrent close and stop', async () => {
    const closeError = new Error('close failed')
    const stopError = new Error('stop failed')
    const { stop } = mockContainer()
    const close = mockOwnedConnection()
    close.mockRejectedValueOnce(closeError)
    stop.mockRejectedValueOnce(stopError)
    const container = await startedMongoTestContainerOf()
    const closing = container.closeDatabase()
    const stopping = container.stop()
    const outcomes = await Promise.allSettled([closing, stopping])
    expect(outcomes).toEqual([
      { status: 'rejected', reason: expect.objectContaining({ errors: [closeError, stopError] }) },
      { status: 'rejected', reason: expect.objectContaining({ errors: [closeError, stopError] }) }
    ])
    expect(close).toHaveBeenCalledOnce()
    expect(stop).toHaveBeenCalledOnce()
    await container.closeDatabase()
    await container.stop()
    expect(stop).toHaveBeenCalledTimes(2)
  })
})
