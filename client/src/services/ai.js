import api, { expired } from './api'
import { API_BASE_URL } from './config'
import { readEvents } from './events'

export async function chat(payload, signal, onEvent) {
  const response = await fetch(API_BASE_URL + '/ai/chat', {
    method: 'POST',
    signal,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(payload),
  })
  if (!response.ok) {
    if (response.status === 401) expired()
    const data = await response.json().catch(() => null)
    throw Error(
      data?.message ||
        (response.status === 429
          ? 'Too many requests. Try again in a minute.'
          : 'The assistant is unavailable.'),
    )
  }
  if (!response.headers.get('Content-Type')?.includes('text/event-stream'))
    throw Error('Expected a streaming response.')
  await readEvents(response.body, onEvent)
}
export const conversations = () => api.get('/ai/conversations').then((r) => r.data)
export const history = (id) => api.get('/ai/conversations/' + id).then((r) => r.data)
export const confirmTicket = (conversationId, actionId) =>
  api.post('/ai/confirm', { conversationId, actionId })
export const documents = (slug) => api.get('/ai/knowledge', { params: slug ? { slug } : {} }).then((r) => r.data)
export const ingest = (data) => api.post('/ai/ingest', data, { timeout: 240000 })
export const removeDocument = (id) => api.delete('/ai/knowledge/' + id)
