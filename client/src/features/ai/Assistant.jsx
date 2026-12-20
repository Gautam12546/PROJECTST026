import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import { Sparkles, X, Maximize2, Send, Square, Plus, History, Loader2 } from 'lucide-react'
import { useAuth } from '@contexts/AuthContext'
import { DEMO_MODE } from '@services/config'
import { chat, history, conversations } from '@services/ai'
import { useRestaurant } from '@features/store'
import { recommend } from '@features/recommend'
import Starters, { category } from './Starters'
import { getGuestDiningContext } from '@features/guestDining'

const Message = lazy(() => import('./Message'))
// Which restaurant the assistant should answer about. Platform pages have none.
function shopFor(pathname) {
  const fromPath = pathname.match(/^\/r\/([^/]+)/)?.[1]
  if (fromPath) return fromPath.toLowerCase()
  if (pathname === '/' || pathname === '/restaurants' || /^\/(login|register)/.test(pathname)) return undefined
  return useRestaurant.getState().slug || undefined
}

export default function Assistant() {
  const { pathname } = useLocation(),
    { user, guestSession } = useAuth()
  const [open, setOpen] = useState(false),
    [mount, setMount] = useState(null)
  const [turns, setTurns] = useState([]),
    [text, setText] = useState(''),
    [status, setStatus] = useState('')
  const [error, setError] = useState(''),
    [conversationId, setId] = useState(null),
    [archive, setArchive] = useState(null)
  const [paymentOpen, setPaymentOpen] = useState(false)
  const active = useRef(null),
    input = useRef(null),
    trigger = useRef(null),
    feed = useRef(null),
    touchStartY = useRef(null)
  const full = pathname === '/ai-assistant',
    visible = full || open,
    page = category(pathname)
  const guestDining = !user && guestSession && getGuestDiningContext()
  const restaurantSlug = shopFor(pathname)
  const guestChat = !user && guestSession && Boolean(restaurantSlug)
  const canChat = DEMO_MODE || !!user || Boolean(guestChat)
  const cartSize = useRestaurant((s) => Object.keys(s.cart.items).length)
  const cart = useRestaurant((s) => s.cart)
  const restaurantName = useRestaurant((s) => s.restaurant.name)
  useEffect(() => {
    setMount(full ? document.getElementById('assistant-page') : null)
    if (full) setOpen(false)
  }, [full])
  useEffect(() => {
    const show = (e) => {
      setOpen(true)
      setText(e.detail || '')
      setArchive(null)
      input.current?.focus()
    }
    window.addEventListener('restro:ask', show)
    const paymentStart = () => {
      setPaymentOpen(true)
      setOpen(false)
    }
    const paymentEnd = () => setPaymentOpen(false)
    window.addEventListener('restro:payment-open', paymentStart)
    window.addEventListener('restro:payment-close', paymentEnd)
    return () => {
      window.removeEventListener('restro:ask', show)
      window.removeEventListener('restro:payment-open', paymentStart)
      window.removeEventListener('restro:payment-close', paymentEnd)
      active.current?.abort()
    }
  }, [])
  useEffect(() => {
    if (visible && !full) input.current?.focus()
  }, [visible, full])
  useEffect(() => {
    if (feed.current && !archive) feed.current.scrollTop = feed.current.scrollHeight
  }, [turns, status, visible, archive, mount])
  const close = () => {
    setOpen(false)
    setTimeout(() => trigger.current?.focus(), 0)
  }
  async function list() {
    if (archive) {
      setArchive(null)
      return
    }
    setError('')
    setStatus('Loading conversations…')
    try {
      setArchive(await conversations())
    } catch (e) {
      setError(e.message)
    } finally {
      setStatus('')
    }
  }
  async function restore(id) {
    setStatus('Loading conversation…')
    setError('')
    try {
      setTurns(await history(id))
      setId(id)
      setArchive(null)
      setText('')
    } catch (e) {
      setError(e.message)
    } finally {
      setStatus('')
    }
  }
  async function submit(value) {
    const message = value.trim()
    if (!message || status || active.current || !canChat) return
    setText('')
    setError('')
    setArchive(null)
    if (DEMO_MODE) {
      const { picks } = recommend(message, useRestaurant.getState().menu)
      setTurns((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          message,
          answer: picks.length
            ? picks.map((d) => '• ' + d.name + ' — ₹' + d.price).join('\n\n')
            : 'I can match dishes by budget, diet or course in demo mode.',
        },
      ])
      return
    }
    const controller = new AbortController()
    active.current = controller
    const update = (fn) => setTurns((prev) => [...prev.slice(0, -1), fn(prev.at(-1))])
    setTurns((prev) => [...prev, { id: crypto.randomUUID(), message, answer: '' }])
    setStatus('Thinking…')
    try {
      await chat(
        {
          message,
          page,
          slug: restaurantSlug,
          tableId:
            guestDining?.slug === restaurantSlug
              ? guestDining.tableId
              : cart.slug === restaurantSlug
                ? cart.tableId || undefined
                : undefined,
          conversationId: conversationId || undefined,
        },
        controller.signal,
        (event, data) => {
          if (event === 'session') setId(data.conversationId)
          if (event === 'status') setStatus(data.message)
          if (event === 'delta') update((t) => ({ ...t, answer: t.answer + data.text }))
          if (event === 'done') update(() => data)
        },
      )
    } catch (e) {
      setText(message)
      setTurns((prev) => prev.slice(0, -1))
      setError(controller.signal.aborted ? 'Response stopped.' : e.message)
    } finally {
      setStatus('')
      active.current = null
    }
  }
  const panel = (
    <section
      role={full ? 'region' : 'dialog'}
      aria-label="Restro assistant"
      className={
        'assistant print:hidden ' +
        (full ? 'expanded' : 'floating') +
        (guestChat || guestDining ? ' guest' : '')
      }
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !full && !e.defaultPrevented && !e.target.closest('dialog')) close()
      }}
    >
      <header
        className="assistant-head"
        onTouchStart={(e) => { touchStartY.current = e.touches[0]?.clientY ?? null }}
        onTouchEnd={(e) => {
          const endY = e.changedTouches[0]?.clientY
          if (touchStartY.current != null && endY != null && endY - touchStartY.current > 80) close()
          touchStartY.current = null
        }}
      >
        <span className="assistant-mark">
          <Sparkles size={19} />
        </span>
        <div className="flex-1 min-w-0">
          {full ? (
            <h1 className="font-display font-semibold text-base">Ask Restro</h1>
          ) : (
            <h2 className="font-display font-semibold text-base">Ask Restro</h2>
          )}
          <p className="text-xs text-restro-text-secondary">
            {guestChat ? restaurantName : DEMO_MODE ? 'Demo · menu matching' : 'Menu, orders and policies'}
          </p>
        </div>
        {canChat && user && !DEMO_MODE && (
          <button
            className="icon-action"
            title="Chat history"
            aria-label="Chat history"
            aria-pressed={!!archive}
            disabled={!!status}
            onClick={list}
          >
            <History size={18} />
          </button>
        )}
        {canChat && (
          <button
            className="icon-action"
            title="New chat"
            aria-label="New chat"
            disabled={!!status}
            onClick={() => {
              setTurns([])
              setId(null)
              setText('')
              setError('')
              setArchive(null)
            }}
          >
            <Plus size={20} />
          </button>
        )}
        {!full && (
          <>
            {!guestDining && <Link className="icon-action" to="/ai-assistant" aria-label="Open full assistant">
              <Maximize2 size={16} />
            </Link>}
            <button className="icon-action" onClick={close} aria-label="Collapse assistant">
              <X size={19} />
            </button>
          </>
        )}
      </header>
      <div ref={feed} className="assistant-feed">
        {!canChat ? (
          <div className="ai-welcome">
            <h2 className="font-display text-heading-lg">Your dining assistant</h2>
            <p className="my-4 text-restro-text-secondary">
              Sign in to search the menu, check your orders and keep your conversations private.
            </p>
            <Link
              className="btn-primary"
              to="/login"
              onClick={close}
              state={{ from: { pathname: '/ai-assistant' } }}
            >
              Sign in
            </Link>
          </div>
        ) : archive ? (
          <div>
            <h3 className="font-display text-heading-md mb-3">Recent conversations</h3>
            {archive.map((row) => (
              <button
                key={row._id}
                className="starter break-all"
                disabled={!!status}
                onClick={() => restore(row._id)}
              >
                {row.label.slice(0, 90)}
              </button>
            ))}
            {!archive.length && <p>No saved conversations yet.</p>}
            <button className="chip mt-4" onClick={() => setArchive(null)}>
              Back to chat
            </button>
          </div>
        ) : turns.length ? (
          <Suspense fallback={<p role="status">Loading messages…</p>}>
            {turns.map((turn) => (
              <Message key={turn.id} turn={turn} conversationId={conversationId} />
            ))}
          </Suspense>
        ) : guestChat && turns.length === 0 ? (
          <div className="ai-welcome">
            <span className="assistant-mark"><Sparkles size={23} /></span>
            <h2 className="text-heading-lg font-display mt-4">Hi! I’m your food assistant.</h2>
            <p className="text-sm text-restro-text-secondary mt-1 mb-5">What would you like to eat today?</p>
            <Starters page="menu" guest onAsk={submit} />
          </div>
        ) : (
          <Starters page={page} demo={DEMO_MODE} onAsk={submit} />
        )}
        {status && (
          <div className="flex items-center gap-2 text-restro-text-secondary text-sm mt-3" role="status">
            <Loader2 className="animate-spin" size={16} />
            {status}
          </div>
        )}
        {error && (
          <p className="text-restro-error text-sm mt-3" role="alert">
            {error}
          </p>
        )}
      </div>
      {canChat && !archive && (
        <form
          className="compose"
          onSubmit={(e) => {
            e.preventDefault()
            submit(text)
          }}
        >
          <textarea
            aria-label="Ask the assistant"
            maxLength={2400}
            ref={input}
            rows={2}
            placeholder="Ask about a dish or an order…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                submit(text)
              }
            }}
          />
          {status ? (
            <button
              type="button"
              key="stop"
              aria-label="Stop response"
              disabled={!active.current}
              onClick={() => active.current?.abort()}
            >
              <Square size={15} />
            </button>
          ) : (
            <button key="send" aria-label="Send message" disabled={!text.trim()}>
              <Send size={17} />
            </button>
          )}
        </form>
      )}
    </section>
  )
  if (full) return mount ? createPortal(panel, mount) : null
  return (
    <>
      {open && panel}
      {!paymentOpen && <button
        ref={trigger}
        className={
          'assistant-toggle print:hidden ' +
          (guestChat || guestDining ? 'guest ' : '') +
          (cartSize && page === 'menu' ? 'above-cart ' : '') +
          (page === 'cart' ? 'checkout-page ' : '') +
          (open ? 'hidden' : '')
        }
        aria-label="Open AI assistant"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Sparkles size={21} />
      </button>}
    </>
  )
}
