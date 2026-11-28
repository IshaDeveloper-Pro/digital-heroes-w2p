import { useState, useEffect, useCallback, useMemo } from 'react'
import { RefreshCw, ExternalLink, AlertCircle, Printer, RotateCcw } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'

const STATUS_OPTIONS = [
  'All',
  'Quote',
  'Order',
  'Queued',
  'Artwork',
  'Proof',
  'Pre-Press',
  'Production',
  'Printing',
  'Completed',
]

const DIVISION_OPTIONS = [
  'All',
  'Large Format & Banners',
  'Offset & Commercial',
  'Packaging & Folding Cartons',
  'Corporate Stationery',
  'Labels & Stickers',
  'Custom Merch & Apparel',
]

export default function JobQueuePanel({ session, refreshKey, onReorderJob }) {
  const [orders, setOrders] = useState([])
  const [statusFilter, setStatusFilter] = useState('All')
  const [divisionFilter, setDivisionFilter] = useState('All')
  const [searchText, setSearchText] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const fetchOrders = useCallback(async () => {
    if (!session?.user) {
      setOrders([])
      return
    }

    setLoading(true)
    setErrorMsg('')

    try {
      let query = supabase
        .from('print_orders')
        .select('*')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false })

      if (statusFilter !== 'All') {
        query = query.eq('status', statusFilter)
      }

      const { data, error } = await query
      if (error) throw error

      setOrders(data || [])
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load print orders.')
    } finally {
      setLoading(false)
    }
  }, [session, statusFilter])

  useEffect(() => {
    fetchOrders()
  }, [fetchOrders, refreshKey])

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      if (divisionFilter !== 'All' && order.division !== divisionFilter) {
        return false
      }

      const q = searchText.trim().toLowerCase()
      if (!q) return true

      return (
        String(order.job_title || '').toLowerCase().includes(q) ||
        String(order.division || '').toLowerCase().includes(q) ||
        String(order.finish || '').toLowerCase().includes(q) ||
        String(order.status || '').toLowerCase().includes(q)
      )
    })
  }, [orders, divisionFilter, searchText])

  return (
    <div className="card" style={{ scrollMarginTop: 84 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <span className="badge badge-accent" style={{ marginBottom: 6 }}>
            <Printer size={12} />
            Production Queue
          </span>
          <h2 style={{ fontSize: 18, fontWeight: 700 }}>
            Submitted Print Jobs ({filteredOrders.length})
          </h2>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="input"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search job, division, status..."
            aria-label="Search submitted print jobs"
            style={{ width: 'auto', minWidth: 180 }}
          />

          <select
            className="select"
            value={divisionFilter}
            onChange={(e) => setDivisionFilter(e.target.value)}
            aria-label="Filter orders by division"
            style={{ width: 'auto', minWidth: 155 }}
          >
            {DIVISION_OPTIONS.map((div) => (
              <option key={div} value={div}>
                {div === 'All' ? 'All Divisions' : div}
              </option>
            ))}
          </select>

          <select
            className="select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter orders by status"
            style={{ width: 'auto', minWidth: 140 }}
          >
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st === 'All' ? 'All Statuses' : st}
              </option>
            ))}
          </select>

          <button type="button" className="btn btn-secondary" onClick={fetchOrders} disabled={loading}>
            <RefreshCw size={14} />
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>
      </div>

      {!session?.user && (
        <p>Sign in above to view your submitted print jobs.</p>
      )}

      {errorMsg && (
        <div style={{ marginBottom: 12 }}>
          <span className="badge badge-danger">
            <AlertCircle size={13} />
            {errorMsg}
          </span>
        </div>
      )}

      {session?.user && !loading && filteredOrders.length === 0 && (
        <p>No print jobs found for the selected filter.</p>
      )}

      {filteredOrders.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>JOB TITLE</th>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>DIVISION</th>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>QTY</th>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>FINISH</th>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>BLEED</th>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>ARTWORK</th>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>STATUS</th>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>ACTION</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map((order) => (
                <tr key={order.id} style={{ borderTop: '1px solid rgba(0,0,0,0.08)' }}>
                  <td style={{ padding: '12px 8px', fontWeight: 700 }}>{order.job_title}</td>
                  <td style={{ padding: '12px 8px' }}>{order.division}</td>
                  <td style={{ padding: '12px 8px' }}>{order.quantity}</td>
                  <td style={{ padding: '12px 8px' }}>{order.finish}</td>
                  <td style={{ padding: '12px 8px' }}>{order.bleed_mm} mm</td>
                  <td style={{ padding: '12px 8px' }}>
                    {order.artwork_url ? (
                      <a
                        href={order.artwork_url}
                        target="_blank"
                        rel="noreferrer"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'underline' }}
                      >
                        View File
                        <ExternalLink size={13} />
                      </a>
                    ) : (
                      <span>No File</span>
                    )}
                  </td>
                  <td style={{ padding: '12px 8px' }}>
                    <span className="badge badge-success">{order.status || 'Queued'}</span>
                  </td>
                  <td style={{ padding: '12px 8px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => onReorderJob && onReorderJob(order)}
                      style={{ padding: '6px 10px', fontSize: 12 }}
                    >
                      <RotateCcw size={13} />
                      Reorder
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}