import type { Connection } from 'mongoose'

/**
 * Only trust a live, direct connection to the container's exact endpoint.
 * A replica-set seed or an unrelated default connection is not proof of ownership.
 */
export const getOwnedConnection = (connection: Connection, uri: string): Connection | undefined => {
  if (connection.readyState !== 1 || !connection.db) return

  const endpoint = new URL(uri)
  const options = connection.getClient()?.options
  const hosts = options?.hosts
  if (endpoint.protocol !== 'mongodb:' || !options?.directConnection || hosts?.length !== 1) return

  const host = hosts[0]
  if (
    options.proxyHost ||
    host.socketPath ||
    host.host?.toLowerCase() !== endpoint.hostname.replace(/^\[|\]$/g, '').toLowerCase() ||
    host.port !== Number(endpoint.port || 27017)
  ) {
    return
  }

  return connection
}

export const clearOwnedDatabase = async (connection: Connection, uri: string): Promise<void> => {
  const owned = getOwnedConnection(connection, uri)
  const db = owned?.db
  if (!db) {
    throw new Error('Cannot clear database: no active default Mongoose connection to the test container')
  }

  // Capture the native database and collection names before awaiting so a later
  // change to the default Mongoose connection cannot redirect a deletion.
  const names = Object.keys(connection.collections)
  for (const name of names) {
    await db.collection(name).deleteMany({})
  }
}

export const closeOwnedConnection = async (connection: Connection, uri: string): Promise<void> => {
  const owned = getOwnedConnection(connection, uri)
  if (owned) await owned.close()
}
