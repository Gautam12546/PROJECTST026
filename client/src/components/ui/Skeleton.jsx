export default function Skeleton() {
  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6 animate-pulse" role="status">
      <span className="sr-only">Loading restaurant</span>
      <div className="rounded-xl h-9 w-1/3 bg-restro-border" />
      <div className="grid gap-4 sm:grid-cols-3">
        {[1, 2, 3].map((n) => (
          <div key={n} className="h-28 panel" />
        ))}
      </div>
      <div className="panel h-60" />
    </div>
  )
}
