import { Loader2, Lock } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { Button, ButtonLink, Logo, PageHeader } from '@/components/ui'
import { useDB } from '@/lib/db'
import { toast } from '@/lib/toast'
import { canAccess, TIER_LABELS } from '@/lib/permissions'
import { useGrant, useSession } from '@/lib/session'
import type { Portal, Tier } from '@/lib/types'

/** Mirrors the API's own checks: an account without this portal's grant never gets its shell. */
export function RequirePortal({ portal, children }: { portal: Portal; children: ReactNode }) {
  const token = useSession((s) => s.token)
  const grant = useGrant(portal)
  if (!token || !grant) return <Navigate to="/" replace />
  return <DataGate>{children}</DataGate>
}

/** Loads this property's data from the hotel server once per sign-in and keeps it live. */
function DataGate({ children }: { children: ReactNode }) {
  const ready = useDB((s) => s.ready)
  const load = useDB((s) => s.load)
  const hotel = useDB((s) => s.connection.hotel)
  const error = useDB((s) => s.error)
  const clearError = useDB((s) => s.clearError)
  const token = useSession((s) => s.token)
  useEffect(() => { void load() }, [load, token])
  // A write the hotel server refused surfaces once, as a toast.
  useEffect(() => { if (error) { toast.error('That change was not saved', { description: error }); clearError() } }, [error, clearError])
  if (!ready) return (
    <div className="grid min-h-full place-items-center bg-canvas p-6">
      <div className="card flex w-full max-w-sm flex-col items-center gap-4 p-8 text-center">
        <Logo size={40} wordmark={false} />
        {hotel === 'offline' ? <>
          <div className="font-semibold text-ink">Hotel system is offline</div>
          <p className="text-sm text-ink-2">Saved hotel-system details stay hidden until the server confirms this signed-in account.</p>
          <Button variant="secondary" onClick={() => void load()}>Try again</Button>
        </> : <><Loader2 size={20} className="animate-spin text-muted" /><p className="text-sm text-ink-2">Connecting to your hotel…</p></>}
      </div>
    </div>
  )
  return <>{children}</>
}

/** Tiered gate: the capability stays visible, but opens a request-access prompt below the tier. */
export function TierGate({ portal, need, feature, children }: { portal: Portal; need: Tier; feature: string; children: ReactNode }) {
  const grant = useGrant(portal)
  const [requested, setRequested] = useState(false)
  const dispatch = useDB((s) => s.dispatch)
  if (canAccess(grant?.tier, need)) return <>{children}</>
  const labels = TIER_LABELS[portal]
  return (
    <div>
      <PageHeader title={feature} />
      <div className="card mx-auto max-w-xl p-8 text-center">
        <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-gold-50 text-gold-700 ring-8 ring-gold-50/50"><Lock size={22} /></span>
        <h2 className="text-xl font-semibold text-ink">{feature} needs {labels[need]} access</h2>
        <p className="mt-2 text-sm text-ink-2">
          You are signed in as a {labels[grant?.tier ?? 'base']}. {feature} shows property-wide data, so it is limited to {labels[need]}s{need === 'senior' ? ' and Property admins' : ''}.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button variant="primary" disabled={requested} onClick={() => { dispatch({ type: 'requestAccess', feature, tier: need }); setRequested(true) }}>{requested ? 'Request sent to your property admin' : 'Request access'}</Button>
          <ButtonLink to="/screens" variant="secondary">All screens</ButtonLink>
        </div>
        <p className="mt-4 text-xs text-muted">Your property admin can raise your access in Platform &amp; audit.</p>
      </div>
    </div>
  )
}
