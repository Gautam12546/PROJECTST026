import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { BookOpen, X, TicketCheck } from 'lucide-react'
import { confirmTicket } from '@services/ai'
import { useLive } from '@features/live'
import toast from 'react-hot-toast'

const markdown = {
  a: ({ children }) => <span>{children}</span>,
  img: () => null,
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table>{children}</table>
    </div>
  ),
}
function Proposal({ action, conversationId }) {
  const [status, setStatus] = useState(action?.confirmed ? 'sent' : 'ready')
  if (!action) return null
  if (action.kind === 'navigate')
    return (
      <Link className="btn-secondary btn-sm mt-3" to={action.route}>
        {action.label}
      </Link>
    )
  async function approve() {
    setStatus('pending')
    try {
      await confirmTicket(conversationId, action.id)
      setStatus('sent')
      useLive.getState().refresh()
    } catch (e) {
      setStatus('ready')
      toast.error(e.message)
    }
  }
  return (
    <div className="panel p-4 mt-3 text-sm">
      <strong className="flex items-center gap-2">
        <TicketCheck size={17} />
        Support ticket
      </strong>
      <p className="my-2">{action.summary}</p>
      {status === 'sent' ? (
        <span role="status">Submitted · {action.id.slice(-8)}</span>
      ) : status === 'dismissed' ? (
        'Dismissed. Nothing was sent.'
      ) : new Date(action.expiresAt).getTime() < Date.now() ? (
        'This preview expired. Please request a new one.'
      ) : (
        <>
          <p className="text-restro-text-secondary mb-3">
            Confirm to share this summary and your email with the administrator.
          </p>
          <div className="flex gap-2 flex-wrap">
            <button className="btn-primary btn-sm" disabled={status === 'pending'} onClick={approve}>
              {status === 'pending' ? 'Sending…' : 'Confirm and send'}
            </button>
            <button
              className="btn-ghost btn-sm"
              disabled={status === 'pending'}
              onClick={() => setStatus('dismissed')}
            >
              Dismiss
            </button>
          </div>
        </>
      )}
    </div>
  )
}
export default function Message({ turn, conversationId }) {
  const modal = useRef(),
    [active, setActive] = useState(null)
  return (
    <article className="turn">
      <p className="question">{turn.message}</p>
      {turn.answer && (
        <div className="response">
          <ReactMarkdown skipHtml remarkPlugins={[remarkGfm]} components={markdown}>
            {turn.answer}
          </ReactMarkdown>
        </div>
      )}
      <div className="flex flex-wrap gap-1.5 mt-2">
        {turn.sources?.map((s) => (
          <button
            className="source"
            key={s.id}
            aria-label={'[' + s.id + '] ' + s.title}
            onClick={() => {
              setActive(s)
              modal.current.showModal()
            }}
          >
            <BookOpen size={13} />[{s.id}] {s.title}
          </button>
        ))}
      </div>
      <Proposal action={turn.action} conversationId={conversationId} />
      <dialog className="restro-dialog" ref={modal} aria-label="Source details">
        <button
          className="float-right p-1"
          onClick={() => modal.current.close()}
          aria-label="Close source"
        >
          <X size={18} />
        </button>
        <h3 className="font-display text-heading-md break-words">{active?.title}</h3>
        <p className="text-sm text-restro-text-secondary my-3">
          {active?.source}
          {active?.chunk ? ' · Chunk ' + active.chunk : ''}
        </p>
        <p className="whitespace-pre-wrap break-words text-sm">{active?.excerpt}</p>
      </dialog>
    </article>
  )
}
