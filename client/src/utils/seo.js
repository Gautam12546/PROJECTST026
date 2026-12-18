import { useEffect } from 'react'

export function useSEO({ title, description } = {}) {
  useEffect(() => {
    if (title) document.title = title
    if (description) {
      document.querySelector('meta[name="description"]')?.setAttribute('content', description)
    }
  }, [title, description])
}
