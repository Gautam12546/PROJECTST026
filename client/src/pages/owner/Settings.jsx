import toast from 'react-hot-toast'
import { PageHeader } from '@components/ui/kit'
import { useRestaurant } from '@features/store'
import { DEMO_MODE } from '@services/config'

export default function OwnerSettings() {
  const reset = useRestaurant((s) => s.reset)
  return (
    <>
      <PageHeader title="Settings" />
      <section className="panel p-6 max-w-2xl">
        <h2 className="font-display text-heading-md">Data</h2>
        <p className="text-restro-text-secondary mt-2">{DEMO_MODE ? 'Demo mode is on. Menu, orders and staff are saved in this browser only.' : 'Live mode is on. Menu and order data are stored in MongoDB.'}</p>
        {DEMO_MODE && <button className="btn-secondary mt-5" onClick={() => { if (window.confirm('Replace your changes with the sample data?')) { reset(); toast.success('Sample data restored') } }}>Restore sample data</button>}
      </section>
    </>
  )
}
