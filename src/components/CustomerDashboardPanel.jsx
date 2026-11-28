import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { RefreshCw, RotateCcw, FileText, CheckCircle2, Clock, AlertCircle, UserCheck, Printer, Sparkles } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { calculateOrderPricing } from '../lib/orderPricing'

const PROOFS_STORAGE_KEY = 'digital_heroes_proofs_v1'

function loadProofsForUser(userId) {
  try {
    const raw = JSON.parse(localStorage.getItem(PROOFS_STORAGE_KEY) || '{}')
    const uid = userId || 'guest'
    const collected = []

    Object.entries(raw).forEach(([scopeKey, list]) => {
      if (scopeKey.startsWith(`${uid}::`) && Array.isArray(list)) {
        const division = scopeKey.split('::')[1] || 'Labels & Stickers'
        list.forEach((proof) => {
          collected.push({ ...proof, division: proof.division || division })
        })
      }
    })

    return collected
  } catch {
    return []
  }
}

export default function CustomerDashboardPanel({ session, refreshKey, onReorderJob }) {
  const [orders, setOrders] = useState([])
  const [proofs, setProofs] = useState([])
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [selectedInvoiceOrder, setSelectedInvoiceOrder] = useState(null)
  const invoiceCardRef = useRef(null)

  const refreshUserProofs = useCallback(() => {
    if (!session?.user?.id) {
      setProofs([])
      return
    }
    setProofs(loadProofsForUser(session.user.id))
  }, [session])

  const fetchCustomerOrders = useCallback(async () => {
    if (!session?.user?.id) {
      setOrders([])
      setProofs([])
      return
    }

    setLoading(true)
    setErrorMsg('')
    refreshUserProofs()

    try {
      const { data, error } = await supabase
        .from('print_orders')
        .select('id, user_id, job_title, division, quantity, finish, bleed_mm, status, notes, created_at')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false })

      if (error) throw error
      setOrders(data || [])
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load your order history.')
    } finally {
      setLoading(false)
    }
  }, [session, refreshUserProofs])

  useEffect(() => {
    fetchCustomerOrders()
  }, [fetchCustomerOrders, refreshKey])

  useEffect(() => {
    if (selectedInvoiceOrder && invoiceCardRef.current) {
      invoiceCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [selectedInvoiceOrder])

  useEffect(() => {
    const handleProofsEvent = () => refreshUserProofs()
    window.addEventListener('proofs-updated', handleProofsEvent)
    window.addEventListener('storage', handleProofsEvent)
    return () => {
      window.removeEventListener('proofs-updated', handleProofsEvent)
      window.removeEventListener('storage', handleProofsEvent)
    }
  }, [refreshUserProofs])

  const totalSpend = useMemo(() => {
    return orders.reduce((sum, item) => sum + calculateOrderPricing(item).grandTotal, 0)
  }, [orders])

  const handleDownloadReceipt = (order) => {
    const tax = calculateOrderPricing(order)
    const createdDate = order.created_at ? new Date(order.created_at).toLocaleString() : new Date().toLocaleString()
    const receiptText = [
      'DIGITAL HEROES — CUSTOMER ORDER INVOICE / RECEIPT',
      '--------------------------------------------------',
      `Order ID: ${order.id}`,
      `Customer Account: ${session?.user?.email || 'Registered Customer'}`,
      `Job Title: ${order.job_title || 'Untitled Job'}`,
      `Division: ${order.division || 'N/A'}`,
      `Size: ${tax.w}×${tax.h} mm (Area ${tax.areaFactor}×)`,
      `Quantity: ${order.quantity || 1}`,
      `Finish: ${order.finish || 'Standard'}`,
      `Bleed: ${order.bleed_mm ?? 0} mm`,
      `Order Status: ${order.status || 'Quote'}`,
      `Order Date: ${createdDate}`,
      `Taxable Subtotal: ₹${tax.taxableAmount.toLocaleString('en-IN')}`,
      `GST (18%): ₹${tax.gstAmount.toLocaleString('en-IN')} (CGST ₹${tax.cgstAmount} + SGST ₹${tax.sgstAmount})`,
      `Grand Total (Incl. GST): ₹${tax.grandTotal.toLocaleString('en-IN')}`,
    ].join('\n')

    const blob = new Blob([receiptText], { type: 'text/plain;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `Invoice_${String(order.id).slice(0, 8)}.txt`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  const handleUseProofForReorder = (proof) => {
    if (!onReorderJob || !proof) return
    onReorderJob({
      job_title: `${proof.jobName || 'Saved Design'} (${proof.version || 'v1'})`,
      division: proof.division || 'Labels & Stickers',
      quantity: 1,
      finish: 'Matte Lamination',
      bleed_mm: proof.bleedMm ?? 5,
      proof_config: proof,
    })
  }

  return (
    <div className="card" style={{ scrollMarginTop: 84 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <span className="badge badge-accent" style={{ marginBottom: 6 }}>
            Customer Dashboard
          </span>
          <h2 style={{ fontSize: 18, fontWeight: 700 }}>
            Account, Orders, Saved Proofs & Invoices
          </h2>
        </div>

        <button type="button" className="btn btn-secondary" onClick={fetchCustomerOrders} disabled={loading}>
          <RefreshCw size={14} />
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {!session?.user && (
        <p>Sign in to view your account status, order history, saved proofs, and invoices.</p>
      )}

      {errorMsg && (
        <div style={{ marginBottom: 12 }}>
          <span className="badge badge-danger">
            <AlertCircle size={13} />
            {errorMsg}
          </span>
        </div>
      )}

      {session?.user && (
        <>
          <div className="card" style={{ padding: 14, marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontSize: 12 }}>Account & Profile Status</div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{session.user.email}</div>
                <div style={{ fontSize: 11 }}>Customer ID: {String(session.user.id).slice(0, 8)}</div>
              </div>
              <span className="badge badge-success">
                <UserCheck size={13} />
                Active Customer Account
              </span>
            </div>
          </div>

          <div className="grid-3" style={{ marginBottom: 16 }}>
            <div className="card" style={{ padding: 14 }}>
              <div style={{ fontSize: 12 }}>My Orders</div>
              <div style={{ fontSize: 20, fontWeight: 800 }}>{orders.length}</div>
            </div>
            <div className="card" style={{ padding: 14 }}>
              <div style={{ fontSize: 12 }}>Saved Designs & Proofs</div>
              <div style={{ fontSize: 20, fontWeight: 800 }}>{proofs.length}</div>
            </div>
            <div className="card" style={{ padding: 14 }}>
              <div style={{ fontSize: 12 }}>Total Order Value (Incl. GST)</div>
              <div style={{ fontSize: 20, fontWeight: 800 }}>₹{totalSpend.toLocaleString('en-IN')}</div>
            </div>
          </div>

          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Order History</h3>

          {orders.length === 0 && !loading && (
            <p style={{ marginBottom: 16 }}>No orders found for your account yet.</p>
          )}

          {orders.length > 0 && (
            <div style={{ overflowX: 'auto', marginBottom: 20 }}>
              <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left', padding: '10px 8px' }}>JOB</th>
                    <th style={{ textAlign: 'left', padding: '10px 8px' }}>DIVISION</th>
                    <th style={{ textAlign: 'left', padding: '10px 8px' }}>QTY</th>
                    <th style={{ textAlign: 'left', padding: '10px 8px' }}>STATUS</th>
                    <th style={{ textAlign: 'left', padding: '10px 8px' }}>AMOUNT (INCL. GST)</th>
                    <th style={{ textAlign: 'left', padding: '10px 8px' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => {
                    const tax = calculateOrderPricing(order)
                    return (
                      <tr key={order.id} style={{ borderTop: '1px solid rgba(0,0,0,0.08)' }}>
                        <td style={{ padding: '12px 8px', fontWeight: 700 }}>{order.job_title}</td>
                        <td style={{ padding: '12px 8px' }}>{order.division}</td>
                        <td style={{ padding: '12px 8px' }}>{order.quantity}</td>
                        <td style={{ padding: '12px 8px' }}>
                          <span className="badge badge-accent">{order.status || 'Quote'}</span>
                        </td>
                        <td style={{ padding: '12px 8px' }}>₹{tax.grandTotal.toLocaleString('en-IN')}</td>
                        <td style={{ padding: '12px 8px' }}>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => onReorderJob && onReorderJob(order)}
                              style={{ padding: '5px 9px', fontSize: 12 }}
                            >
                              <RotateCcw size={12} />
                              Reorder
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => setSelectedInvoiceOrder(order)}
                              style={{ padding: '5px 9px', fontSize: 12 }}
                            >
                              <FileText size={12} />
                              Invoice
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {selectedInvoiceOrder && (() => {
            const invoiceTax = calculateOrderPricing(selectedInvoiceOrder)
            return (
              <div
                ref={invoiceCardRef}
                className="card"
                style={{ padding: 14, marginBottom: 20, scrollMarginTop: 84 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
                  <strong>Invoice / Receipt — {selectedInvoiceOrder.job_title}</strong>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => handleDownloadReceipt(selectedInvoiceOrder)}
                      style={{ padding: '5px 10px', fontSize: 12 }}
                    >
                      Download Receipt
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => window.print()}
                      style={{ padding: '5px 10px', fontSize: 12 }}
                    >
                      <Printer size={12} />
                      Print
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setSelectedInvoiceOrder(null)}
                      style={{ padding: '5px 10px', fontSize: 12 }}
                    >
                      Close
                    </button>
                  </div>
                </div>
                <div style={{ fontSize: 13 }}>
                  <div><strong>Order ID:</strong> {selectedInvoiceOrder.id}</div>
                  <div><strong>Customer:</strong> {session.user.email}</div>
                  <div><strong>Division:</strong> {selectedInvoiceOrder.division} • <strong>Qty:</strong> {selectedInvoiceOrder.quantity}</div>
                  <div><strong>Size & Bleed:</strong> {invoiceTax.w}×{invoiceTax.h}mm • {selectedInvoiceOrder.finish || 'Standard'} • {selectedInvoiceOrder.bleed_mm ?? 0}mm</div>
                  <div><strong>Status:</strong> {selectedInvoiceOrder.status || 'Quote'}</div>
                  <div><strong>Taxable Subtotal:</strong> ₹{invoiceTax.taxableAmount.toLocaleString('en-IN')}</div>
                  <div><strong>GST (18%):</strong> ₹{invoiceTax.gstAmount.toLocaleString('en-IN')} (CGST ₹{invoiceTax.cgstAmount} + SGST ₹{invoiceTax.sgstAmount})</div>
                  <div><strong>Grand Total:</strong> ₹{invoiceTax.grandTotal.toLocaleString('en-IN')}</div>
                </div>
              </div>
            )
          })()}

          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Saved Designs & Proof Versions</h3>

          {proofs.length === 0 ? (
            <p>No saved proofs or designs yet. Save proof versions in the Designer & Proof tab.</p>
          ) : (
            <div className="grid-2" style={{ gap: 10 }}>
              {proofs.map((proof) => (
                <div key={proof.id || `${proof.division}-${proof.version}`} className="card" style={{ padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong>{proof.version} — {proof.jobName}</strong>
                    <span className={`badge ${proof.approved ? 'badge-success' : 'badge-warning'}`}>
                      {proof.approved ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                      {proof.approved ? 'Approved' : proof.changeRequestedAt ? 'Changes Requested' : 'Pending Approval'}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, marginTop: 4 }}>
                    Division: {proof.division} • Bleed: {proof.bleedMm ?? 0}mm • Headline: "{proof.headline}"
                  </div>
                  {proof.approved && proof.approvedAt && (
                    <div style={{ fontSize: 11, marginTop: 2 }}>
                      Approved at: {proof.approvedAt}
                      {proof.approvedBy ? ` • By: ${proof.approvedBy}` : ''}
                    </div>
                  )}
                  {!proof.approved && proof.changeRequestedAt && (
                    <div style={{ fontSize: 11, marginTop: 2 }}>
                      Changes requested: {proof.changeRequestedAt}
                    </div>
                  )}
                  <div style={{ fontSize: 11, marginTop: 2 }}>{proof.createdAt}</div>
                  {onReorderJob && (
                    <div style={{ marginTop: 8 }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => handleUseProofForReorder(proof)}
                        style={{ padding: '4px 9px', fontSize: 11 }}
                      >
                        <Sparkles size={11} />
                        Reuse Design
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}