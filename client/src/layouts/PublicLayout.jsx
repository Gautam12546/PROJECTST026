import { Suspense } from 'react'
import { Outlet } from 'react-router-dom'
import Header from '@components/layout/Header'
import Footer from '@components/layout/Footer'
import Skeleton from '@components/ui/Skeleton'

export default function PublicLayout() {
  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1">
        <Suspense fallback={<Skeleton className="py-32" />}><Outlet /></Suspense>
      </main>
      <Footer />
    </div>
  )
}
