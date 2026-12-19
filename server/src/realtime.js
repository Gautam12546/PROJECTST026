// In-memory pub/sub hub: works for a single server instance only.
// Multi-instance deployments would need a shared broker (for example Redis pub/sub).

const MAX_CONNECTIONS_PER_USER = 5
const HEARTBEAT_MS = 20000
const MAX_TIMEOUT_MS = 2147483647

export function createHub() {
  const channels = new Map()
  const byUser = new Map()
  const bySession = new Map()

  const addTo = (map, key, client) => {
    if (!key) return
    let set = map.get(key)
    if (!set) {
      set = new Set()
      map.set(key, set)
    }
    set.add(client)
  }

  const removeFrom = (map, key, client) => {
    if (!key) return
    const set = map.get(key)
    if (!set) return
    set.delete(client)
    if (set.size === 0) map.delete(key)
  }

  function cleanup(client) {
    if (client.closed) return
    client.closed = true
    clearInterval(client.heartbeat)
    clearTimeout(client.expiryTimer)
    for (const ch of client.channels) removeFrom(channels, ch, client)
    client.channels.clear()
    removeFrom(byUser, client.userId, client)
    removeFrom(bySession, client.sessionHash, client)
    if (!client.res.destroyed && !client.res.writableEnded) {
      try {
        client.res.end()
      } catch {
        // Socket already closed.
      }
    }
  }

  function write(client, event, payload) {
    if (client.closed || client.res.destroyed || client.res.writableEnded || !client.res.writable) {
      cleanup(client)
      return false
    }
    try {
      client.res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`)
      return true
    } catch {
      cleanup(client)
      return false
    }
  }

  function scheduleExpiry(client) {
    clearTimeout(client.expiryTimer)
    if (!client.sessionExpiresAt) return
    const remaining = client.sessionExpiresAt - Date.now()
    if (remaining <= 0) {
      write(client, 'expired', { reason: 'session_expired' })
      cleanup(client)
      return
    }
    client.expiryTimer = setTimeout(() => scheduleExpiry(client), Math.min(remaining, MAX_TIMEOUT_MS))
    client.expiryTimer.unref?.()
  }

  function subscribe(req, res, { userId, sessionHash = null, sessionExpiresAt = null, shopId = null, shopEvents = null }) {
    if ((byUser.get(userId)?.size || 0) >= MAX_CONNECTIONS_PER_USER) return false
    if (sessionExpiresAt && Date.now() >= sessionExpiresAt) return false

    res.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
      Connection: 'keep-alive',
    })
    res.flushHeaders()

    const client = {
      res,
      userId,
      sessionHash,
      sessionExpiresAt,
      shopEvents: shopEvents ? new Set(shopEvents) : null,
      channels: new Set(),
      closed: false,
      heartbeat: null,
      expiryTimer: null,
    }

    const userChannel = `user:${userId}`
    client.channels.add(userChannel)
    addTo(channels, userChannel, client)
    if (shopId) {
      const shopChannel = `shop:${shopId}`
      client.channels.add(shopChannel)
      addTo(channels, shopChannel, client)
    }
    addTo(byUser, userId, client)
    addTo(bySession, sessionHash, client)

    client.heartbeat = setInterval(() => {
      if (client.sessionExpiresAt && Date.now() >= client.sessionExpiresAt) {
        write(client, 'expired', { reason: 'session_expired' })
        cleanup(client)
        return
      }
      if (client.closed || res.destroyed || res.writableEnded || !res.writable) {
        cleanup(client)
        return
      }
      try {
        res.write(': ping\n\n')
      } catch {
        cleanup(client)
      }
    }, HEARTBEAT_MS)
    client.heartbeat.unref?.()

    scheduleExpiry(client)

    const onClose = () => cleanup(client)
    req.on('close', onClose)
    res.on('close', onClose)
    res.on('error', onClose)

    write(client, 'ready', { ok: true, shopId: shopId || null })
    return client
  }

  function emit(channel, event, payload) {
    const list = channels.get(channel)
    if (!list) return
    for (const client of [...list]) {
      if (client.shopEvents && !client.shopEvents.has(event)) continue
      write(client, event, payload)
    }
  }

  function emitOrder(order, type = 'updated') {
    if (!order) return
    const viewerChannel = order.userId
      ? `user:${order.userId}`
      : order.guestSessionId
        ? `user:guest:${order.guestSessionId}`
        : null
    if (viewerChannel) {
      emit(viewerChannel, 'order', {
        type,
        order: {
          id: order.id,
          restaurantSlug: order.restaurantSlug,
          status: order.status,
          paymentStatus: order.paymentStatus,
          tableId: order.tableId ?? null,
          total: order.total,
          createdAt: order.createdAt,
        },
      })
    }
    // Unpaid online orders stay hidden from the kitchen until payment succeeds.
    if (order.restaurantId && order.status !== 'pending_payment') {
      emit(`shop:${order.restaurantId}`, 'order', {
        type,
        order: {
          id: order.id,
          restaurantSlug: order.restaurantSlug,
          status: order.status,
          paymentStatus: order.paymentStatus,
          tableId: order.tableId ?? null,
          type: order.type,
          total: order.total,
          createdAt: order.createdAt,
        },
      })
    }
  }

  function emitService(request, type = 'created') {
    if (!request?.restaurantId) return
    emit(`shop:${request.restaurantId}`, 'service', {
      type,
      request: {
        id: request.id,
        restaurantSlug: request.restaurantSlug,
        tableId: request.tableId,
        type: request.type,
        status: request.status,
        createdAt: request.createdAt,
      },
    })
  }

  function closeSession(sessionHash) {
    const list = bySession.get(sessionHash)
    if (!list) return
    for (const client of [...list]) {
      write(client, 'expired', { reason: 'logout' })
      cleanup(client)
    }
  }

  function closeUser(userId) {
    const list = byUser.get(userId)
    if (!list) return
    for (const client of [...list]) {
      write(client, 'expired', { reason: 'session_invalidated' })
      cleanup(client)
    }
  }

  function stats() {
    let connections = 0
    for (const set of byUser.values()) connections += set.size
    return { connections, users: byUser.size, channels: channels.size }
  }

  return { subscribe, emit, emitOrder, emitService, closeSession, closeUser, stats, maxPerUser: MAX_CONNECTIONS_PER_USER }
}
