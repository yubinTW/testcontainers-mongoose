import { afterEach, describe, expect, it, vi } from 'vitest'
import { GenericContainer, type StartedTestContainer } from 'testcontainers'
import mongoose from 'mongoose'
import { startedMongoTestContainerOf } from '../src/startedMongoTestContainer'
import * as dbHandler from '../src/testcontainers-mongoose'

// Exercise the real MongoDBContainer and StartedMongoDBContainer implementation
// with only the Docker boundary mocked. Real server health is covered by integration tests.
const mockDocker = () => {
  const stop = vi.fn().mockResolvedValue(undefined)
  const getMappedPort = vi.fn().mockReturnValue(32768)
  const started = {
    getHost: () => 'localhost',
    getMappedPort,
    stop
  } as unknown as StartedTestContainer
  const start = vi.spyOn(GenericContainer.prototype, 'start').mockResolvedValue(started)
  const healthCheck = vi.spyOn(GenericContainer.prototype, 'withHealthCheck')
  return { start, healthCheck, stop, getMappedPort }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Testcontainers 12 MongoDB adapter compatibility', () => {
  it.each([
    [undefined, 'mongo admin'],
    ['registry.example.test/mongo:8.0', 'mongosh']
  ] as const)('sets up the replica-set health check and returns the mapped URI for %s', async (image, shell) => {
    const { start, healthCheck, stop, getMappedPort } = mockDocker()
    const container = await startedMongoTestContainerOf(image)
    try {
      expect(start).toHaveBeenCalledOnce()
      expect(healthCheck).toHaveBeenCalledWith(
        expect.objectContaining({ test: ['CMD-SHELL', expect.stringContaining(shell + ' ')] })
      )
      expect(container.getUri()).toBe('mongodb://localhost:32768')
      expect(container.getConnectionString()).toBe(container.getUri())
      expect(getMappedPort.mock.calls[0]?.[0]).toBe(27017)
    } finally {
      await container.stop()
    }
    await container.closeDatabase()
    expect(stop).toHaveBeenCalledOnce()
    await expect(container.clearDatabase()).rejects.toThrow('test container has been stopped')
  })

  it('passes the mapped endpoint and direct connection flag to Mongoose', async () => {
    const { start, stop } = mockDocker()
    const connect = vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose)
    try {
      await dbHandler.connect('mongo:8.0')
      expect(start).toHaveBeenCalledOnce()
      expect(connect).toHaveBeenCalledWith('mongodb://localhost:32768', { directConnection: true })
      expect(dbHandler.getMongodbConnectionString()).toBe('mongodb://localhost:32768')
    } finally {
      await dbHandler.closeDatabase()
    }
    await dbHandler.closeDatabase()
    expect(stop).toHaveBeenCalledOnce()
    expect(() => dbHandler.getMongodbConnectionString()).toThrow('Test container is not running')
  })
})
