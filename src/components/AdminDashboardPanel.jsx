import { useState, useEffect, useCallback, useMemo } from 'react'
import { RefreshCw, Download, ShieldCheck, Archive, Lock, ArrowRight, FileText } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'

const PIPELINE_STAGES = ['Quote', 'Order', 'Artwork', 'Proof', 'Production', 'Completed']
const LOCKED_STAGES_WITHOUT_APPROVAL = ['Production', 'Completed']
const PROOFS_STORAGE_KEY = 'digital_heroes_proofs_v1'

const DIVISION_RATES = {
  'Labels & Stickers': 25,
  'Race & Event Numbers': 40,
  'MTB Boards': 120,
  'Stamps': 450,
  'Trophies': 1450,
  'Laser-Cut Work': 320,
}

const FINISH_ADDONS = {
  'Matte Lamination': 1.5,
  'Gloss Lamination': 1.5,
  'Spot UV': 3.5,
  'Uncoated Natural': 0,
  'Foil & Emboss': 5,
}

function normalizeStage(status) {
  if (!status) return 'Quote'
  if (status === 'Queued') return 'Order'
  if (status === 'Pre-Press') return 'Proof'
  if (status === 'Printing') return 'Production'
  return PIPELINE_STAGES.includes(status) ? status : 'Quote'
}

function getNextStage(currentStage) {
  const idx = PIPELINE_STAGES.indexOf(currentStage)
  if (idx < 0 || idx >= PIPELINE_STAGES.length - 1) return null
  return PIPELINE_STAGES[idx + 1]
}

function estimateOrderValue(order) {
  const qty = Math.max(1, Number(order.quantity) || 1)
  const bleed = Math.max(0, Number(order.bleed_mm) || 0)
  const baseRate = DIVISION_RATES[order.division] ?? 25
  const finishAddon = FINISH_ADDONS[order.finish] ?? 0
  const bleedAddon = bleed > 5 ? 1 : 0
  const grossUnitRate = baseRate + finishAddon + bleedAddon
  const discountRate = qty >= 500 ? 0.15 : qty >= 100 ? 0.1 : 0
  return Number((grossUnitRate * (1 - discountRate) * qty).toFixed(2))
}

function getCleanSlug(value, fallback = 'Print-Job') {
  return (
    String(value || fallback)
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || fallback
  )
}

function buildProductionFileName(order) {
  const orderId = order?.order_code || order?.order_id || order?.orderId || order?.id || 'ORD-0000'
  const productType = getCleanSlug(order?.division || order?.product_type || order?.productType, 'Print-Job')
  const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  return `${orderId}_${productType}_${dateStamp}_Output`
}

function isOrderProofApproved(order, proofsStore = {}) {
  if (order?.proof_approved === true || order?.is_proof_approved === true) return true
  const statusStr = String(order?.proof_status || order?.approval_status || '').toLowerCase()
  if (statusStr === 'approved') return true

  const titleKey = String(order?.job_title || '').trim().toLowerCase()
  const divKey = String(order?.division || '').trim().toLowerCase()
  const uid = order?.user_id

  const allVersions = []
  for (const [scopeKey, list] of Object.entries(proofsStore || {})) {
    if (!Array.isArray(list)) continue
    if (uid && scopeKey.includes(String(uid))) {
      allVersions.push(...list)
    } else if (!uid) {
      allVersions.push(...list)
    }
  }

  const matchingProofs = allVersions.filter((item) => {
    const sameDivision = divKey && String(item?.division || '').trim().toLowerCase() === divKey
    const sameJob = titleKey && String(item?.jobName || '').trim().toLowerCase() === titleKey
    return sameJob || sameDivision
  })

  if (matchingProofs.length > 0) {
    return matchingProofs.some((p) => Boolean(p?.approved))
  }

  return false
}

function drawWrappedText(ctx, text, x, startY, maxWidth, lineHeight, maxLines = 4) {
  const str = String(text ?? '')
  if (!str) return startY

  const lines = []
  let current = ''

  for (let i = 0; i < str.length; i++) {
    const testLine = current + str[i]
    if (ctx.measureText(testLine).width > maxWidth && current.length > 0) {
      lines.push(current)
      current = str[i]
      if (lines.length >= maxLines) break
    } else {
      current = testLine
    }
  }

  if (lines.length < maxLines && current) {
    lines.push(current)
  }

  let y = startY
  lines.forEach((line) => {
    ctx.fillText(line, x, y, maxWidth)
    y += lineHeight
  })

  return y
}

function renderHighResCanvas(order, baseName) {
  const width = 2480
  const height = 3508
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height

  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)

  ctx.strokeStyle = '#111827'
  ctx.lineWidth = 6
  ctx.strokeRect(120, 120, width - 240, height - 240)

  ctx.setLineDash([18, 12])
  ctx.strokeStyle = '#dc2626'
  ctx.lineWidth = 4
  ctx.strokeRect(170, 170, width - 340, height - 340)
  ctx.setLineDash([])

  const leftX = 230
  const maxTextWidth = width - 460

  ctx.save()
  ctx.beginPath()
  ctx.rect(185, 185, width - 370, height - 370)
  ctx.clip()

  ctx.fillStyle = '#111827'
  ctx.font = 'bold 54px sans-serif'
  let y = drawWrappedText(ctx, 'HIGH-RES PRODUCTION PRINT FILE', leftX, 295, maxTextWidth, 68, 2)

  ctx.font = 'bold 32px monospace'
  ctx.fillStyle = '#0f766e'
  y = drawWrappedText(ctx, baseName, leftX, y + 10, maxTextWidth, 46, 3)

  y += 35
  ctx.fillStyle = '#111827'
  ctx.font = '32px sans-serif'

  const details = [
    `Job Title: ${order.job_title || 'N/A'}`,
    `Product Type / Division: ${order.division || 'N/A'}`,
    `Quantity: ${order.quantity ?? 'N/A'}`,
    `Bleed (mm): ${order.bleed_mm ?? 'N/A'}`,
    `Finish: ${order.finish || 'N/A'}`,
    `Pipeline Stage: ${normalizeStage(order.status)}`,
  ]

  details.forEach((line) => {
    y = drawWrappedText(ctx, line, leftX, y, maxTextWidth, 46, 2)
    y += 28
  })

  if (order.artwork_url) {
    y += 12
    ctx.font = 'bold 30px sans-serif'
    ctx.fillStyle = '#111827'
    y = drawWrappedText(ctx, 'Artwork URL:', leftX, y, maxTextWidth, 42, 1)

    ctx.font = '25px monospace'
    ctx.fillStyle = '#374151'
    y = drawWrappedText(ctx, String(order.artwork_url), leftX, y + 6, maxTextWidth, 38, 5)
  }

  ctx.restore()
  return canvas
}

function triggerFileDownload(href, fileName) {
  const link = document.createElement('a')
  link.href = href
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
}

function createSinglePagePdfBlob(canvas) {
  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.95)
  const base64 = jpegDataUrl.split(',')[1]
  const binary = atob(base64)
  const imgBytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    imgBytes[i] = binary.charCodeAt(i)
  }

  const encoder = new TextEncoder()
  const parts = []
  const offsets = [0]
  let lengthSoFar = 0

  const pushPart = (part) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part
    parts.push(bytes)
    lengthSoFar += bytes.length
  }

  const addObj = (num, bodyParts) => {
    offsets[num] = lengthSoFar
    pushPart(`${num} 0 obj\n`)
    bodyParts.forEach(pushPart)
    pushPart('\nendobj\n')
  }

  const pageW = 595.28
  const pageH = 841.89

  pushPart('%PDF-1.4\n')
  addObj(1, ['<< /Type /Catalog /Pages 2 0 R >>'])
  addObj(2, ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'])
  addObj(3, [
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
  ])
  addObj(4, [
    `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBytes.length} >>\nstream\n`,
    imgBytes,
    '\nendstream',
  ])

  const streamCmd = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`
  addObj(5, [`<< /Length ${streamCmd.length} >>\nstream\n`, streamCmd, 'endstream'])

  const xrefPos = lengthSoFar
  pushPart('xref\n0 6\n0000000000 65535 f \n')
  for (let i = 1; i <= 5; i++) {
    pushPart(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`)
  }
  pushPart(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`)

  return new Blob(parts, { type: 'application/pdf' })
}

export default function AdminDashboardPanel({ session, refreshKey, isAdmin = true, currentUserEmail = '' }) {
  const [orders, setOrders] = useState([])
  const [proofsStore, setProofsStore] = useState({})
  const [statusFilter, setStatusFilter] = useState('All')
  const [divisionFilter, setDivisionFilter] = useState('All')
  const [dateFilter, setDateFilter] = useState('')
  const [searchText, setSearchText] = useState('')
  const [showArchiveOnly, setShowArchiveOnly] = useState(false)
  const [loading, setLoading] = useState(false)
  const [updatingId, setUpdatingId] = useState(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [statusNotice, setStatusNotice] = useState('')
  const [rowGateWarning, setRowGateWarning] = useState(null)

  const syncProofsStore = useCallback(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(PROOFS_STORAGE_KEY) || '{}')
      setProofsStore(parsed && typeof parsed === 'object' ? parsed : {})
    } catch {
      setProofsStore({})
    }
  }, [])

  useEffect(() => {
    syncProofsStore()
    const onProofsUpdated = () => syncProofsStore()
    window.addEventListener('proofs-updated', onProofsUpdated)
    window.addEventListener('storage', onProofsUpdated)
    return () => {
      window.removeEventListener('proofs-updated', onProofsUpdated)
      window.removeEventListener('storage', onProofsUpdated)
    }
  }, [syncProofsStore])

  const fetchAllOrders = useCallback(async () => {
    if (!session?.user) {
      setOrders([])
      return
    }

    setLoading(true)
    setErrorMsg('')
    setStatusNotice('')
    setRowGateWarning(null)

    try {
      const { data, error } = await supabase
        .from('print_orders')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) throw error
      setOrders(data || [])
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load production orders.')
    } finally {
      setLoading(false)
    }
  }, [session])

  useEffect(() => {
    fetchAllOrders()
  }, [fetchAllOrders, refreshKey])

  const handleStageChange = async (orderId, nextStage) => {
    const targetOrder = orders.find((o) => o.id === orderId)
    const approved = targetOrder ? isOrderProofApproved(targetOrder, proofsStore) : false

    if (LOCKED_STAGES_WITHOUT_APPROVAL.includes(nextStage) && !approved) {
      const msg = `Approval Gate: Approve proof before moving "${targetOrder?.job_title || 'this job'}" to ${nextStage}.`
      setErrorMsg('')
      setStatusNotice('')
      setRowGateWarning({ orderId, message: msg })
      return
    }

    setUpdatingId(orderId)
    setErrorMsg('')
    setStatusNotice('')
    setRowGateWarning(null)

    try {
      const { data, error } = await supabase
        .from('print_orders')
        .update({ status: nextStage })
        .eq('id', orderId)
        .select()

      if (error) throw error

      const updatedRow = Array.isArray(data) ? data[0] : data
      const finalStage = updatedRow?.status || nextStage

      setOrders((prev) =>
        prev.map((item) => (item.id === orderId ? { ...item, status: finalStage } : item))
      )
      setStatusNotice(`Stage updated for "${targetOrder?.job_title || orderId}" → ${normalizeStage(finalStage)}.`)
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update pipeline stage.')
    } finally {
      setUpdatingId(null)
    }
  }

  const handleDownloadFile = async (order) => {
    if (!order?.artwork_url) return

    const approved = isOrderProofApproved(order, proofsStore)
    if (!approved) {
      const msg = `Approval Gate: Proof is not approved yet for "${order.job_title || 'this job'}".`
      setErrorMsg('')
      setRowGateWarning({ orderId: order.id, message: msg })
      return
    }

    setErrorMsg('')
    setRowGateWarning(null)
    const rawName = decodeURIComponent(order.artwork_url.split('/').pop()?.split('?')[0] || 'artwork-file')
    const fileName = rawName || `${order.job_title || 'print-job'}`

    try {
      const response = await fetch(order.artwork_url)
      if (!response.ok) throw new Error('Network response failed')

      const blob = await response.blob()
      const blobUrl = URL.createObjectURL(blob)
      triggerFileDownload(blobUrl, fileName)
      URL.revokeObjectURL(blobUrl)
    } catch {
      window.open(order.artwork_url, '_blank', 'noopener,noreferrer')
    }
  }

  const handleDownloadHighResFile = (order, format = 'png') => {
    if (!order?.artwork_url) return

    const approved = isOrderProofApproved(order, proofsStore)
    if (!approved) {
      const msg = `Approval Gate: High-res ${format.toUpperCase()} is locked until proof is approved.`
      setErrorMsg('')
      setRowGateWarning({ orderId: order.id, message: msg })
      return
    }

    setErrorMsg('')
    setRowGateWarning(null)
    const baseName = buildProductionFileName(order)
    const canvas = renderHighResCanvas(order, baseName)
    if (!canvas) return

    if (format === 'pdf') {
      const pdfBlob = createSinglePagePdfBlob(canvas)
      const pdfUrl = URL.createObjectURL(pdfBlob)
      triggerFileDownload(pdfUrl, `${baseName}.pdf`)
      setTimeout(() => URL.revokeObjectURL(pdfUrl), 1000)
      return
    }

    const pngUrl = canvas.toDataURL('image/png', 1.0)
    triggerFileDownload(pngUrl, `${baseName}.png`)
  }

  const handleDownloadProductionManifest = (order) => {
    const approved = isOrderProofApproved(order, proofsStore)
    const baseName = buildProductionFileName(order)
    const manifestLines = [
      'DIGITAL HEROES — PRODUCTION JOB & ARCHIVE TICKET',
      '-----------------------------------------------',
      `Order ID: ${order.id}`,
      `Production File Base: ${baseName}`,
      `Job Title: ${order.job_title || 'N/A'}`,
      `Division: ${order.division || 'N/A'}`,
      `Quantity: ${order.quantity ?? 1}`,
      `Finish: ${order.finish || 'Standard'}`,
      `Bleed (mm): ${order.bleed_mm ?? 0}`,
      `Pipeline Stage: ${normalizeStage(order.status)}`,
      `Proof Approved: ${approved ? 'Yes' : 'No'}`,
      `Artwork URL: ${order.artwork_url || 'Not Attached'}`,
      `Generated At: ${new Date().toLocaleString()}`,
    ].join('\n')

    const blob = new Blob([manifestLines], { type: 'text/plain;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    triggerFileDownload(url, `${baseName}_Manifest.txt`)
    URL.revokeObjectURL(url)
  }

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      const stage = normalizeStage(order.status)
      if (showArchiveOnly && stage !== 'Completed') return false
      if (!showArchiveOnly && statusFilter !== 'All' && stage !== statusFilter) return false
      if (divisionFilter !== 'All' && order.division !== divisionFilter) return false

      if (dateFilter) {
        const orderDate = order.created_at ? new Date(order.created_at).toISOString().slice(0, 10) : ''
        if (orderDate !== dateFilter) return false
      }

      const q = searchText.trim().toLowerCase()
      const matchesSearch =
        !q ||
        (order.job_title || '').toLowerCase().includes(q) ||
        (order.division || '').toLowerCase().includes(q) ||
        String(order.user_id || '').toLowerCase().includes(q)

      return matchesSearch
    })
  }, [orders, statusFilter, divisionFilter, dateFilter, searchText, showArchiveOnly])

  const analytics = useMemo(() => {
    const totalOrders = orders.length
    const completedOrders = orders.filter((o) => normalizeStage(o.status) === 'Completed').length
    const totalRevenue = orders.reduce((sum, o) => sum + estimateOrderValue(o), 0)

    const byDivision = {}
    for (const o of orders) {
      const div = o.division || 'Other'
      byDivision[div] = (byDivision[div] || 0) + (Number(o.quantity) || 0)
    }

    return { totalOrders, completedOrders, totalRevenue, byDivision }
  }, [orders])

  const activeAccountEmail = currentUserEmail || session?.user?.email || ''

  return (
    <div className="card" style={{ scrollMarginTop: 84 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <span className="badge badge-accent" style={{ marginBottom: 6 }}>
            <ShieldCheck size={12} />
            Production Dashboard
          </span>
          <h2 style={{ fontSize: 18, fontWeight: 700 }}>
            {showArchiveOnly ? `Completed Archive (${filteredOrders.length})` : `Job Pipeline (${filteredOrders.length})`}
          </h2>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowArchiveOnly((prev) => !prev)}
          >
            <Archive size={14} />
            {showArchiveOnly ? 'All Jobs' : `Archive (${analytics.completedOrders})`}
          </button>

          <button type="button" className="btn btn-secondary" onClick={fetchAllOrders} disabled={loading}>
            <RefreshCw size={14} />
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>
      </div>

      {session?.user && isAdmin && (
        <div className="grid-3" style={{ marginBottom: 16 }}>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12 }}>Total Orders</div>
            <div style={{ fontSize: 20, fontWeight: 800 }}>{analytics.totalOrders}</div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12 }}>Total Revenue</div>
            <div style={{ fontSize: 20, fontWeight: 800 }}>₹{analytics.totalRevenue.toLocaleString('en-IN')}</div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12 }}>Throughput by Product Family</div>
            <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2, marginBottom: 8 }}>
              {Object.values(analytics.byDivision).reduce((a, b) => a + b, 0).toLocaleString('en-IN')} units
            </div>
            <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {Object.entries(analytics.byDivision).map(([div, qty]) => (
                <div
                  key={div}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    borderTop: '1px solid rgba(0,0,0,0.06)',
                    paddingTop: 3,
                  }}
                >
                  <span>{div}</span>
                  <strong>{qty}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {session?.user && isAdmin && (
        <div className="grid-2" style={{ marginBottom: 16, gap: 10 }}>
          <input
            type="text"
            className="input"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search job, division, customer ID..."
          />

          <input
            type="date"
            className="input"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by order date"
          />

          <select
            className="select"
            value={statusFilter}
            disabled={showArchiveOnly}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by pipeline stage"
          >
            <option value="All">All Stages</option>
            {PIPELINE_STAGES.map((stage) => (
              <option key={stage} value={stage}>
                {stage}
              </option>
            ))}
          </select>

          <select
            className="select"
            value={divisionFilter}
            onChange={(e) => setDivisionFilter(e.target.value)}
            aria-label="Filter by product type"
          >
            <option value="All">All Product Types</option>
            {Object.keys(DIVISION_RATES).map((div) => (
              <option key={div} value={div}>
                {div}
              </option>
            ))}
          </select>
        </div>
      )}

      {!session?.user && (
        <p>
          Sign in to view the production dashboard. First sign out of your current account before signing in to the admin account.
        </p>
      )}

      {session?.user && !isAdmin && (
        <p>
          First sign out of your current account{activeAccountEmail ? ` (${activeAccountEmail})` : ''} before signing in to the admin account.
        </p>
      )}

      {statusNotice && (
        <div style={{ marginBottom: 12 }}>
          <span className="badge badge-success">{statusNotice}</span>
        </div>
      )}

      {errorMsg && (
        <div style={{ marginBottom: 12, fontSize: 12, color: '#b91c1c', fontWeight: 600 }}>
          {errorMsg}
        </div>
      )}

      {session?.user && isAdmin && filteredOrders.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>JOB</th>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>PRODUCT TYPE</th>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>QTY</th>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>READINESS</th>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>PRODUCTION FILE</th>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>PIPELINE STAGE</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map((order) => {
                const stage = normalizeStage(order.status)
                const nextStage = getNextStage(stage)
                const isReady = Boolean(order.artwork_url)
                const isApproved = isOrderProofApproved(order, proofsStore)
                const hasRowWarning = rowGateWarning?.orderId === order.id
                const isNextStageBlocked =
                  Boolean(nextStage) && LOCKED_STAGES_WITHOUT_APPROVAL.includes(nextStage) && !isApproved

                return (
                  <tr key={order.id} style={{ borderTop: '1px solid rgba(0,0,0,0.08)' }}>
                    <td style={{ padding: '12px 8px', fontWeight: 700 }}>{order.job_title}</td>
                    <td style={{ padding: '12px 8px' }}>{order.division}</td>
                    <td style={{ padding: '12px 8px' }}>{order.quantity}</td>
                    <td style={{ padding: '12px 8px' }}>
                      <span className={`badge ${isReady ? 'badge-success' : 'badge-warning'}`}>
                        {isReady ? 'Ready' : 'File Needed'}
                      </span>
                      {isReady && (
                        <div style={{ marginTop: 4 }}>
                          <span className={`badge ${isApproved ? 'badge-success' : 'badge-warning'}`}>
                            {isApproved ? 'Proof Approved' : 'Proof Locked'}
                          </span>
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '12px 8px', verticalAlign: 'top' }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        {order.artwork_url ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => handleDownloadFile(order)}
                              style={{ padding: '6px 10px', fontSize: 12, whiteSpace: 'nowrap' }}
                            >
                              <Download size={13} />
                              Download
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              disabled={!isApproved}
                              onClick={() => handleDownloadHighResFile(order, 'png')}
                              title={isApproved ? 'Download High-Res PNG' : 'Approve proof first to unlock PNG'}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 3,
                                padding: '6px 8px',
                                fontSize: 12,
                                whiteSpace: 'nowrap',
                                opacity: isApproved ? 1 : 0.55,
                              }}
                            >
                              {!isApproved && <Lock size={11} />}
                              PNG
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              disabled={!isApproved}
                              onClick={() => handleDownloadHighResFile(order, 'pdf')}
                              title={isApproved ? 'Download High-Res PDF' : 'Approve proof first to unlock PDF'}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 3,
                                padding: '6px 8px',
                                fontSize: 12,
                                whiteSpace: 'nowrap',
                                opacity: isApproved ? 1 : 0.55,
                              }}
                            >
                              {!isApproved && <Lock size={11} />}
                              PDF
                            </button>
                          </>
                        ) : (
                          <span style={{ fontSize: 12 }}>No file</span>
                        )}
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => handleDownloadProductionManifest(order)}
                          title="Download Production Ticket / Manifest"
                          style={{ padding: '6px 8px', fontSize: 12, whiteSpace: 'nowrap' }}
                        >
                          <FileText size={12} />
                          Ticket
                        </button>
                      </div>
                      {hasRowWarning && (
                        <div style={{ marginTop: 6, fontSize: 11, color: '#b91c1c', fontWeight: 600 }}>
                          {rowGateWarning.message}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '12px 8px', verticalAlign: 'top' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <select
                          className="select"
                          value={stage}
                          disabled={updatingId === order.id}
                          onChange={(e) => handleStageChange(order.id, e.target.value)}
                          aria-label={`Stage for ${order.job_title}`}
                          style={{ width: 135, minWidth: 135, padding: '6px 10px' }}
                        >
                          {PIPELINE_STAGES.map((st) => {
                            const isStageBlocked =
                              LOCKED_STAGES_WITHOUT_APPROVAL.includes(st) && !isApproved
                            return (
                              <option
                                key={st}
                                value={st}
                                disabled={isStageBlocked}
                                title={isStageBlocked ? 'Proof approval required' : st}
                              >
                                {st}
                              </option>
                            )
                          })}
                        </select>

                        {nextStage && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={updatingId === order.id || isNextStageBlocked}
                            onClick={() => handleStageChange(order.id, nextStage)}
                            title={
                              isNextStageBlocked
                                ? `Approve proof to move to ${nextStage}`
                                : `Advance to ${nextStage}`
                            }
                            style={{ padding: '4px 8px', fontSize: 11, width: 'fit-content' }}
                          >
                            <ArrowRight size={11} />
                            {nextStage}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}