import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, Trash2, UploadCloud, X } from 'lucide-react'
import { documents, ingest, removeDocument } from '@services/ai'
import { DEMO_MODE } from '@services/config'
import toast from 'react-hot-toast'

// slug: the restaurant these documents belong to. Without it the documents are shared by every restaurant (admin only).
export default function KnowledgeUpload({ slug }) {
  const modal = useRef()
  const [files, setFiles] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const load = useCallback(
    () =>
      documents(slug)
        .then(setFiles)
        .catch((e) => toast.error(e.message)),
    [slug],
  )
  useEffect(() => {
    if (!DEMO_MODE) load()
  }, [load])
  async function upload(e) {
    e.preventDefault()
    const form = e.currentTarget,
      body = new FormData(form)
    if (body.get('file').size > 5 * 1024 * 1024) return setError('Choose a file smaller than 5 MB.')
    if (!body.get('title').trim()) body.delete('title')
    if (slug) body.set('slug', slug)
    setBusy(true)
    setError('')
    try {
      const { data } = await ingest(body)
      toast.success('Indexed ' + data.count + ' chunks')
      form.reset()
      modal.current.close()
      await load()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function remove(file) {
    if (
      !window.confirm(
        'Remove “' + file.title + '” from future searches? Existing conversations keep their citations.',
      )
    )
      return
    try {
      await removeDocument(file._id)
      await load()
    } catch (e) {
      toast.error(e.message)
    }
  }
  return (
    <section className="panel mt-6 p-5">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="font-display text-heading-md flex gap-2 items-center">
            <BookOpen size={20} />
            Knowledge base
          </h2>
          <p className="text-sm text-restro-text-secondary mt-1">
            {DEMO_MODE
              ? 'Document uploads require a live admin account.'
              : 'Ground assistant replies in approved restaurant documents.'}
          </p>
        </div>
        {!DEMO_MODE && (
          <button
            className="btn-primary btn-sm"
            onClick={() => {
              setError('')
              modal.current.showModal()
            }}
          >
            <UploadCloud size={18} />
            Upload document
          </button>
        )}
      </div>
      {files.map((f) => (
        <div key={f._id} className="border-t mt-4 pt-4 flex items-center gap-3">
          <div className="flex-1 min-w-0 break-words">
            <strong>{f.title}</strong>
            <p className="text-restro-text-secondary text-sm">
              {f.source} · {f.count} chunks · {f.status}
            </p>
          </div>
          <span className="tag">{f.visibility}</span>
          <button
            disabled={f.status !== 'ready'}
            className="p-2"
            onClick={() => remove(f)}
            aria-label={'Remove ' + f.title}
          >
            <Trash2 size={17} />
          </button>
        </div>
      ))}
      <dialog
        ref={modal}
        onCancel={(e) => {
          if (busy) e.preventDefault()
        }}
        className="restro-dialog"
        aria-labelledby="ingest-title"
      >
        <form className="space-y-5" onSubmit={upload}>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-heading-md" id="ingest-title">
              Upload document
            </h2>
            <button
              type="button"
              disabled={busy}
              aria-label="Close"
              onClick={() => modal.current.close()}
            >
              <X size={20} />
            </button>
          </div>
          <label className="block">
            <span className="label">Title (optional)</span>
            <input className="input" name="title" maxLength={160} />
          </label>
          <label className="block">
            <span className="label">PDF, Markdown or UTF-8 text · 5 MB maximum</span>
            <input required className="input" name="file" type="file" accept=".txt,.md,.markdown,.pdf" />
          </label>
          <label className="block">
            <span className="label">Who can see this content?</span>
            <select className="input" name="visibility">
              <option value="staff">Owners and admins only</option>
              <option value="guest">All signed-in accounts</option>
            </select>
          </label>
          <p className="text-sm text-restro-text-secondary">
            The text is stored on your own server and searched by the built-in assistant. Nothing is sent to
            any outside service. Upload only material approved for this audience.
          </p>
          {error && (
            <p role="alert" className="text-restro-error">
              {error}
            </p>
          )}
          <button disabled={busy} className="btn-primary w-full">
            {busy ? 'Reading and indexing…' : 'Upload and index'}
          </button>
        </form>
      </dialog>
    </section>
  )
}
