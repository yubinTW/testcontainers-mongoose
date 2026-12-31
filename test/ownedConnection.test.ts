import { describe, expect, it, vi } from 'vitest'
import mongoose, { type Connection } from 'mongoose'
import { clearOwnedDatabase, closeOwnedConnection, getOwnedConnection } from '../src/ownedConnection'

const uri = 'mongodb://localhost:32768'

const fixture = (connectionUri = uri, directConnection = true, readyState = 1) => {
  const client = new mongoose.mongo.MongoClient(connectionUri, { directConnection })
  const deleteMany = vi.fn().mockResolvedValue({})
  const collection = vi.fn().mockReturnValue({ deleteMany })
  const close = vi.fn().mockResolvedValue(undefined)
  const connection = {
    readyState,
    db: { collection },
    collections: { cats: {}, dogs: {} },
    getClient: () => client,
    close
  } as unknown as Connection

  return { connection, collection, deleteMany, close }
}

describe('test container connection ownership', () => {
  it('clears registered collections on the owned database and closes only that connection', async () => {
    const { connection, collection, deleteMany, close } = fixture()
    await clearOwnedDatabase(connection, uri)
    expect(collection.mock.calls).toEqual([['cats'], ['dogs']])
    expect(deleteMany.mock.calls).toEqual([[{}], [{}]])
    await closeOwnedConnection(connection, uri)
    expect(close).toHaveBeenCalledOnce()
  })

  it.each([
    ['different port', 'mongodb://localhost:32769', true, 1],
    ['different host', 'mongodb://other-host:32768', true, 1],
    ['non-direct connection', uri, false, 1],
    ['disconnected connection', uri, true, 0],
    ['multiple seed hosts', 'mongodb://localhost:32768,other-host:32769', false, 1]
  ] as const)('fails closed for %s', async (_name, connectionUri, direct, readyState) => {
    const { connection, collection, deleteMany, close } = fixture(connectionUri, direct, readyState)
    expect(getOwnedConnection(connection, uri)).toBeUndefined()
    await expect(clearOwnedDatabase(connection, uri)).rejects.toThrow('no active default Mongoose connection')
    await closeOwnedConnection(connection, uri)
    expect(collection).not.toHaveBeenCalled()
    expect(deleteMany).not.toHaveBeenCalled()
    expect(close).not.toHaveBeenCalled()
  })

  it('recognizes the Driver 7 IPv6 endpoint and rejects a different endpoint', async () => {
    const endpoint = 'mongodb://[::1]:32768'
    const { connection, collection, close } = fixture(endpoint)
    expect(getOwnedConnection(connection, endpoint)).toBe(connection)
    expect(getOwnedConnection(connection, 'mongodb://[::1]:32769')).toBeUndefined()
    await expect(clearOwnedDatabase(connection, 'mongodb://[::1]:32769')).rejects.toThrow(
      'no active default Mongoose connection'
    )
    await closeOwnedConnection(connection, 'mongodb://[::1]:32769')
    expect(collection).not.toHaveBeenCalled()
    expect(close).not.toHaveBeenCalled()
  })

  it('does not redirect a pending clear to a replacement database', async () => {
    const { connection, collection, deleteMany } = fixture()
    const replacement = vi.fn()
    deleteMany.mockImplementationOnce(async () => {
      Object.assign(connection, { db: { collection: replacement } })
    })

    await clearOwnedDatabase(connection, uri)
    expect(collection.mock.calls).toEqual([['cats'], ['dogs']])
    expect(replacement).not.toHaveBeenCalled()
  })
})
