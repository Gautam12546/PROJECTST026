import { EmptyState } from '@components/ui/kit'

export default function NotFound() {
  return <div className="max-w-xl mx-auto px-4 py-24"><EmptyState title="Page not found" text="That address does not match any page. Head back to the dining room." to="/" action="Go to home" /></div>
}
