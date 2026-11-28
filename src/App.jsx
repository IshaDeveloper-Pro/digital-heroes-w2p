import { useEffect, useState, useMemo } from 'react'
import { Printer, Layers, UploadCloud, CheckCircle2, Sparkles, ShieldCheck, FileSpreadsheet, Lock } from 'lucide-react'
import { supabase } from './lib/supabaseClient'
import AuthPanel from './components/AuthPanel'
import ArtworkSpecPanel from './components/ArtworkSpecPanel'
import JobQueuePanel from './components/JobQueuePanel'
import AdminDashboardPanel from './components/AdminDashboardPanel'
import DesignerProofPanel from './components/DesignerProofPanel'
import PrintCsvOutputPanel from './components/PrintCsvOutputPanel'
import CustomerDashboardPanel from './components/CustomerDashboardPanel'

const DIVISIONS = [
  { name: 'Labels & Stickers', code: 'LBL', spec: 'Die-Cut Vinyl · Roll / Sheet · Waterproof' },
  { name: 'Race & Event Numbers', code: 'REN', spec: 'Tear-Proof Tyvek · Variable CSV Bibs' },
  { name: 'MTB Boards', code: 'MTB', spec: 'High-Impact Poly · Handlebar Trail Plates' },
  { name: 'Stamps', code: 'STM', spec: 'Self-Inking Precision · Laser-Engraved Rubber' },
  { name: 'Trophies', code: 'TRP', spec: 'Cast Acrylic & Walnut · UV-Direct Print' },
  { name: 'Laser-Cut Work', code: 'LSR', spec: 'CO2 Precision · Birch, Acrylic & Stainless' },
]

const ADMIN_EMAILS = (import.meta.env.VITE_ADMIN_EMAILS || '')
  .split(',')
  .map((item) => item.trim().toLowerCase())
  .filter(Boolean)

function resolveIsAdmin(session) {
  const user = session?.user
  if (!user) return false

  const appRole = String(user.app_metadata?.role || '').toLowerCase()
  const metaRole = String(user.user_metadata?.role || '').toLowerCase()
  const email = String(user.email || '').toLowerCase()

  if (appRole === 'admin' || metaRole === 'admin') return true
  if (ADMIN_EMAILS.length > 0 && ADMIN_EMAILS.includes(email)) return true
  if (email.startsWith('admin@')) return true

  return false
}

export default function App() {
  const [activeTab, setActiveTab] = useState('catalog')
  const [session, setSession] = useState(null)
  const [selectedDivision, setSelectedDivision] = useState(DIVISIONS[0].name)
  const [reorderDraft, setReorderDraft] = useState(null)
  const [queueRefreshKey, setQueueRefreshKey] = useState(0)
  const [refreshKey, setRefreshKey] = useState(0)
  const hasEnv = Boolean(supabase)

  const isAdmin = useMemo(() => resolveIsAdmin(session), [session])
  const activeRoleLabel = !session?.user ? 'PUBLIC VISITOR' : isAdmin ? 'ADMIN' : 'CUSTOMER'

  useEffect(() => {
    let active = true

    supabase.auth.getSession().then(({ data }) => {
      if (active) {
        setSession(data.session ?? null)
      }
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession ?? null)
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const handleSelectDivision = (divisionName) => {
    setSelectedDivision(divisionName)
    setActiveTab('studio')
  }

  const handleReorderJob = (order) => {
    if (order?.division) {
      setSelectedDivision(order.division)
    }
    setReorderDraft({
      id: order.id,
      division: order.division || DIVISIONS[0].name,
      job_title: order.job_title ? `${order.job_title} (Reorder)` : '',
      quantity: order.quantity || 100,
      finish: order.finish || 'Matte Lamination',
      bleed_mm: order.bleed_mm ?? 3,
      notes: order.notes || '',
      artwork_url: order.artwork_url || null,
      artwork_path: order.artwork_path || null,
      proof_config: order.proof_config || null,
    })
    setActiveTab('studio')
  }

  const handleOrderCreated = () => {
    setReorderDraft(null)
    setQueueRefreshKey((prev) => prev + 1)
    setRefreshKey((prev) => prev + 1)
    setActiveTab('orders')
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <button type="button" className="brand" onClick={() => setActiveTab('catalog')}>
            <div className="brand-mark">DH</div>
            <div>
              <span className="brand-title">Digital Heroes</span>
              <span className="brand-sub">WEB-TO-PRINT STUDIO</span>
            </div>
          </button>

          <nav className="nav-tabs">
            <button
              type="button"
              className={`nav-tab ${activeTab === 'catalog' ? 'active' : ''}`}
              onClick={() => setActiveTab('catalog')}
            >
              <Layers size={15} />
              Print Divisions
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'studio' ? 'active' : ''}`}
              onClick={() => setActiveTab('studio')}
            >
              <UploadCloud size={15} />
              Artwork & Spec
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'orders' ? 'active' : ''}`}
              onClick={() => setActiveTab('orders')}
            >
              <Printer size={15} />
              Job Queue
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'admin' ? 'active' : ''}`}
              onClick={() => setActiveTab('admin')}
            >
              <ShieldCheck size={15} />
              Admin Console
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'designer' ? 'active' : ''}`}
              onClick={() => setActiveTab('designer')}
            >
              <Sparkles size={15} />
              Designer & Proof
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'csv-output' ? 'active' : ''}`}
              onClick={() => setActiveTab('csv-output')}
            >
              <FileSpreadsheet size={15} />
              CSV & Print File
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'customer' ? 'active' : ''}`}
              onClick={() => setActiveTab('customer')}
            >
              Customer Dashboard
            </button>
          </nav>

          <span className={`badge ${hasEnv ? 'badge-success' : 'badge-warning'}`}>
            <CheckCircle2 size={13} />
            {session?.user ? `${session.user.email} · ${activeRoleLabel}` : hasEnv ? 'Supabase Client Ready' : 'Check .env.local'}
          </span>
        </div>
      </header>

      <main className="container" style={{ paddingTop: 28 }}>
        <section className="card" style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div>
              <span className="badge badge-accent" style={{ marginBottom: 8 }}>
                <Sparkles size={12} />
                Studio Workspace · {activeRoleLabel} · {activeTab.toUpperCase()}
              </span>
              <h1 style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em' }}>
                Precision Print Production, Built for Speed
              </h1>
              <p style={{ marginTop: 4 }}>
                Upload print-ready artwork, verify bleed and resolution specs, and track production jobs in real time.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="btn btn-primary" onClick={() => setActiveTab('studio')}>
                Configure Print Job
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setActiveTab('orders')}>
                View Orders
              </button>
            </div>
          </div>
        </section>

        <div style={{ marginBottom: 20 }}>
          <AuthPanel session={session} onAuthChange={setSession} />
        </div>

        {activeTab === 'catalog' && (
          <div className="grid-3">
            {DIVISIONS.map((item) => (
              <div
                key={item.code}
                className="card"
                style={{ cursor: 'pointer' }}
                onClick={() => handleSelectDivision(item.name)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <span className="badge badge-neutral font-mono">{item.code}</span>
                  <span className="badge badge-accent">Select Division</span>
                </div>
                <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{item.name}</h2>
                <p>{item.spec}</p>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'studio' && (
          <ArtworkSpecPanel
            session={session}
            selectedDivision={selectedDivision}
            reorderDraft={reorderDraft}
            onDivisionChange={setSelectedDivision}
            onOrderCreated={handleOrderCreated}
          />
        )}

        {activeTab === 'orders' && (
          <JobQueuePanel
            session={session}
            refreshKey={queueRefreshKey}
            onReorderJob={handleReorderJob}
          />
        )}

        {activeTab === 'admin' && (
          isAdmin ? (
            <AdminDashboardPanel
              session={session}
              refreshKey={queueRefreshKey}
              onReorderJob={handleReorderJob}
            />
          ) : (
            <div className="card" style={{ scrollMarginTop: 84 }}>
              <span className="badge badge-warning" style={{ marginBottom: 8 }}>
                <Lock size={12} />
                Restricted Role · Admin Console
              </span>
              <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 6 }}>
                Administrator Access Required
              </h2>
              <p>
                Signed-in customer/visitor accounts cannot access the internal production pipeline or administrative controls. First sign out of your current account before signing in to the admin account, or configure <code>VITE_ADMIN_EMAILS</code> / Supabase user role metadata to <code>admin</code>.
              </p>
            </div>
          )
        )}

        {activeTab === 'designer' && (
          <DesignerProofPanel
            session={session}
            selectedDivision={selectedDivision}
          />
        )}

        {activeTab === 'csv-output' && (
          <PrintCsvOutputPanel
            selectedDivision={selectedDivision}
            onSelectDivision={setSelectedDivision}
          />
        )}

        {activeTab === 'customer' && (
          <CustomerDashboardPanel
            session={session}
            refreshKey={refreshKey}
            onReorderJob={handleReorderJob}
          />
        )}
      </main>
    </div>
  )
}