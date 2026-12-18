// TextDecoder preserves multibyte characters across network frames.
export async function readEvents(stream, onEvent) {
  const reader = stream.getReader(),
    decoder = new TextDecoder()
  let pending = '',
    complete = false
  try {
    while (!complete) {
      const { value, done } = await reader.read()
      pending += decoder.decode(value, { stream: !done })
      const frames = pending.split(/\r?\n\r?\n/)
      pending = frames.pop()
      for (const frame of frames) {
        if (!frame || frame.startsWith(':')) continue
        const event = frame.match(/^event:\s*(\w+)/m)?.[1]
        const data = frame.match(/^data:\s*(.+)$/m)?.[1]
        if (!event || !data) continue
        const payload = JSON.parse(data)
        if (event === 'error') throw Error(payload.message)
        onEvent(event, payload)
        if (event === 'done') {
          complete = true
          break
        }
      }
      if (done) break
    }
    if (!complete) throw Error('The response was interrupted. Please retry.')
  } finally {
    await reader.cancel().catch(() => {})
  }
}
