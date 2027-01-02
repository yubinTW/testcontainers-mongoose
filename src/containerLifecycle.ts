/**
 * A single container's teardown is shared by concurrent callers. Once teardown
 * begins it is no longer usable, but a failed stop can be retried.
 */
export const createContainerLifecycle = (stopContainer: () => Promise<unknown>) => {
  let active = true
  let stopped = false
  let pending: Promise<void> | undefined

  const teardown = (closeConnection?: () => Promise<void>): Promise<void> => {
    if (pending) return pending
    if (stopped) return Promise.resolve()

    active = false
    pending = Promise.resolve()
      .then(async () => {
        const errors: unknown[] = []
        try {
          await closeConnection?.()
        } catch (error) {
          errors.push(error)
        }
        try {
          await stopContainer()
          stopped = true
        } catch (error) {
          errors.push(error)
        }

        if (errors.length > 1) throw new AggregateError(errors, 'Failed to close connection and stop test container')
        if (errors.length === 1) throw errors[0]
      })
      .finally(() => {
        pending = undefined
      })

    return pending
  }

  return {
    isActive: () => active,
    isStopped: () => stopped,
    teardown
  }
}
