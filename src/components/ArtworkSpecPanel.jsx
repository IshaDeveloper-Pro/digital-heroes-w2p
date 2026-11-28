import { useState, useEffect, useMemo } from 'react'
import { UploadCloud, FileCheck2, AlertCircle, Send, Calculator } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { DIVISION_DIMENSIONS, calculateOrderPricing } from '../lib/orderPricing'

function detectOrientation(w, h) {
  if (w === h) return 'Square'
  return w > h ? 'Landscape' : 'Portrait'
}

export default function ArtworkSpecPanel({ session, selectedDivision, reorderDraft, onDivisionChange, onOrderCreated }) {
  const initialDivision = selectedDivision || 'Labels & Stickers'
  const initialDim = DIVISION_DIMENSIONS[initialDivision] || { widthMm: 150, heightMm: 100, bleedMm: 3 }

  const [division, setDivision] = useState(initialDivision)
  const [jobTitle, setJobTitle] = useState('')
  const [quantity, setQuantity] = useState(100)
  const [finish, setFinish] = useState('Matte Lamination')
  const [bleedMm, setBleedMm] = useState(initialDim.bleedMm)
  const [widthMm, setWidthMm] = useState(initialDim.widthMm)
  const [heightMm, setHeightMm] = useState(initialDim.heightMm)
  const [orientation, setOrientation] = useState(() => detectOrientation(initialDim.widthMm, initialDim.heightMm))
  const [paymentMethod, setPaymentMethod] = useState('UPI / Bank Transfer')
  const [paymentStatus, setPaymentStatus] = useState('Pending')
  const [notes, setNotes] = useState('')
  const [file, setFile] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [reusedArtwork, setReusedArtwork] = useState(null)

  useEffect(() => {
    if (selectedDivision) {
      setDivision(selectedDivision)
      const dim = DIVISION_DIMENSIONS[selectedDivision] || { widthMm: 150, heightMm: 100, bleedMm: 3 }
      setWidthMm(dim.widthMm)
      setHeightMm(dim.heightMm)
      setOrientation(detectOrientation(dim.widthMm, dim.heightMm))
      setBleedMm(dim.bleedMm)
    }
  }, [selectedDivision])

  useEffect(() => {
    if (reorderDraft) {
      const nextDiv = reorderDraft.division || 'Labels & Stickers'
      const fallbackDim = DIVISION_DIMENSIONS[nextDiv] || { widthMm: 150, heightMm: 100, bleedMm: 3 }
      const nextW = Math.max(10, Number(reorderDraft.width_mm ?? reorderDraft.proof_config?.widthMm) || fallbackDim.widthMm)
      const nextH = Math.max(10, Number(reorderDraft.height_mm ?? reorderDraft.proof_config?.heightMm) || fallbackDim.heightMm)

      setDivision(nextDiv)
      setJobTitle(reorderDraft.job_title || '')
      setQuantity(reorderDraft.quantity || 100)
      setFinish(reorderDraft.finish || 'Matte Lamination')
      setBleedMm(reorderDraft.bleed_mm ?? fallbackDim.bleedMm)
      setWidthMm(nextW)
      setHeightMm(nextH)
      setOrientation(reorderDraft.proof_config?.orientation || detectOrientation(nextW, nextH))
      setNotes(reorderDraft.notes || '')
      setFile(null)
      setReusedArtwork(
        reorderDraft.artwork_url || reorderDraft.artwork_path
          ? { url: reorderDraft.artwork_url, path: reorderDraft.artwork_path }
          : null
      )
    }
  }, [reorderDraft])

  const handleWidthInput = (rawVal) => {
    if (rawVal === '') {
      setWidthMm('')
      return
    }
    const num = Math.max(1, Number(rawVal))
    setWidthMm(num)
    const h = Math.max(1, Number(heightMm) || 100)
    setOrientation(detectOrientation(num, h))
  }

  const handleHeightInput = (rawVal) => {
    if (rawVal === '') {
      setHeightMm('')
      return
    }
    const num = Math.max(1, Number(rawVal))
    setHeightMm(num)
    const w = Math.max(1, Number(widthMm) || 100)
    setOrientation(detectOrientation(w, num))
  }

  const handleOrientationChange = (nextOri) => {
    setOrientation(nextOri)
    const w = Math.max(10, Number(widthMm) || 100)
    const h = Math.max(10, Number(heightMm) || 100)

    if (nextOri === 'Square') {
      const side = Math.max(w, h)
      setWidthMm(side)
      setHeightMm(side)
    } else if (nextOri === 'Landscape' && w < h) {
      setWidthMm(h)
      setHeightMm(w)
    } else if (nextOri === 'Portrait' && w > h) {
      setWidthMm(h)
      setHeightMm(w)
    }
  }

  const pricing = useMemo(
    () =>
      calculateOrderPricing({
        division,
        quantity,
        finish,
        bleed_mm: bleedMm,
        width_mm: widthMm,
        height_mm: heightMm,
      }),
    [division, quantity, finish, bleedMm, widthMm, heightMm]
  )

  const handleDivisionSelect = (e) => {
    const val = e.target.value
    setDivision(val)
    if (onDivisionChange) onDivisionChange(val)
  }

  const reusedFileName = reusedArtwork?.url
    ? decodeURIComponent(reusedArtwork.url.split('/').pop()?.split('?')[0] || '')
    : ''

  const handleSubmit = async (e) => {
    e.preventDefault()
    setErrorMsg('')
    setStatusMsg('')

    if (!session?.user) {
      setErrorMsg('Please sign in first to submit a print job.')
      return
    }

    setSubmitting(true)

    try {
      let artworkPath = !file && reusedArtwork?.path ? reusedArtwork.path : null
      let artworkUrl = !file && reusedArtwork?.url ? reusedArtwork.url : null

      if (file) {
        const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
        const storagePath = `${session.user.id}/${Date.now()}-${cleanName}`

        const { error: uploadError } = await supabase.storage
          .from('w2p-files')
          .upload(storagePath, file, { upsert: false })

        if (uploadError) throw uploadError

        artworkPath = storagePath
        const { data: publicUrlData } = supabase.storage
          .from('w2p-files')
          .getPublicUrl(storagePath)

        artworkUrl = publicUrlData?.publicUrl || null
      }

      const specSummary = `[Spec: ${pricing.w}x${pricing.h}mm (${orientation}) | AreaFactor: ${pricing.areaFactor}]`
      const checkoutSummary = `[Checkout: ${paymentMethod} | Payment: ${paymentStatus} | Subtotal: ₹${pricing.taxableAmount} | GST ${pricing.gstPercent}%: ₹${pricing.gstAmount} | Grand Total: ₹${pricing.grandTotal}]`
      const cleanUserNotes = String(notes || '')
        .replace(/\s*\[Spec:[^\]]*\]\s*/g, '')
        .replace(/\s*\[Checkout:[^\]]*\]\s*/g, '')
        .trim()
      const combinedNotes = [cleanUserNotes, specSummary, checkoutSummary].filter(Boolean).join(' ')

      const payload = {
        user_id: session.user.id,
        division,
        job_title: jobTitle.trim(),
        quantity: pricing.qty,
        finish,
        bleed_mm: Number(bleedMm) || 0,
        artwork_path: artworkPath,
        artwork_url: artworkUrl,
        notes: combinedNotes,
        status: 'Queued',
      }

      const { data, error: insertError } = await supabase
        .from('print_orders')
        .insert(payload)
        .select()
        .single()

      if (insertError) throw insertError

      const resetDim = DIVISION_DIMENSIONS[division] || { widthMm: 150, heightMm: 100, bleedMm: 3 }
      setJobTitle('')
      setQuantity(100)
      setBleedMm(resetDim.bleedMm)
      setWidthMm(resetDim.widthMm)
      setHeightMm(resetDim.heightMm)
      setOrientation(detectOrientation(resetDim.widthMm, resetDim.heightMm))
      setPaymentMethod('UPI / Bank Transfer')
      setPaymentStatus('Pending')
      setNotes('')
      setFile(null)
      setReusedArtwork(null)
      setStatusMsg(`Print job submitted (${pricing.w}×${pricing.h}mm • ${orientation} • Grand Total ₹${pricing.grandTotal.toLocaleString('en-IN')}).`)

      if (onOrderCreated) onOrderCreated(data)
    } catch (err) {
      setErrorMsg(err.message || 'Failed to submit print job.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="card" style={{ scrollMarginTop: 84 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <span className="badge badge-accent" style={{ marginBottom: 6 }}>
            Artwork & Pre-Press Spec
          </span>
          <h2 style={{ fontSize: 18, fontWeight: 700 }}>
            Configure Print Job
          </h2>
        </div>
        <span className="badge badge-neutral font-mono">
          {pricing.w}×{pricing.h}MM · {orientation.toUpperCase()} · AREA {pricing.areaFactor}×
        </span>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="grid-2" style={{ marginBottom: 14 }}>
          <div>
            <label className="label" htmlFor="job-division">
              Print Division
            </label>
            <select
              id="job-division"
              className="select"
              value={division}
              onChange={handleDivisionSelect}
            >
              <option value="Labels & Stickers">Labels & Stickers</option>
              <option value="Race & Event Numbers">Race & Event Numbers</option>
              <option value="MTB Boards">MTB Boards</option>
              <option value="Stamps">Stamps</option>
              <option value="Trophies">Trophies</option>
              <option value="Laser-Cut Work">Laser-Cut Work</option>
            </select>
          </div>

          <div>
            <label className="label" htmlFor="job-title">
              Job Title
            </label>
            <input
              id="job-title"
              type="text"
              className="input"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="Marathon Bibs Batch #1"
              required
            />
          </div>
        </div>

        <div className="grid-2" style={{ marginBottom: 14 }}>
          <div>
            <label className="label" htmlFor="job-width">
              Width (mm)
            </label>
            <input
              id="job-width"
              type="number"
              min={10}
              max={2000}
              className="input"
              value={widthMm}
              onChange={(e) => handleWidthInput(e.target.value)}
            />
          </div>

          <div>
            <label className="label" htmlFor="job-height">
              Height (mm)
            </label>
            <input
              id="job-height"
              type="number"
              min={10}
              max={2000}
              className="input"
              value={heightMm}
              onChange={(e) => handleHeightInput(e.target.value)}
            />
          </div>
        </div>

        <div className="grid-2" style={{ marginBottom: 14 }}>
          <div>
            <label className="label" htmlFor="job-orientation">
              Orientation
            </label>
            <select
              id="job-orientation"
              className="select"
              value={orientation}
              onChange={(e) => handleOrientationChange(e.target.value)}
            >
              <option value="Landscape">Landscape</option>
              <option value="Portrait">Portrait</option>
              <option value="Square">Square</option>
            </select>
          </div>

          <div>
            <label className="label" htmlFor="job-qty">
              Quantity
            </label>
            <input
              id="job-qty"
              type="number"
              min={1}
              className="input"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="grid-2" style={{ marginBottom: 14 }}>
          <div>
            <label className="label" htmlFor="job-finish">
              Surface / Finishing
            </label>
            <select
              id="job-finish"
              className="select"
              value={finish}
              onChange={(e) => setFinish(e.target.value)}
            >
              <option value="Matte Lamination">Matte Lamination</option>
              <option value="Gloss Lamination">Gloss Lamination</option>
              <option value="Spot UV">Spot UV</option>
              <option value="Uncoated Natural">Uncoated Natural</option>
              <option value="Foil & Emboss">Foil & Emboss</option>
            </select>
          </div>

          <div>
            <label className="label" htmlFor="job-bleed">
              Bleed Margin (mm)
            </label>
            <input
              id="job-bleed"
              type="number"
              step="0.5"
              min={0}
              max={25}
              className="input"
              value={bleedMm}
              onChange={(e) => setBleedMm(e.target.value)}
            />
          </div>
        </div>

        <div style={{ marginBottom: 14 }}>
          <label className="label" htmlFor="job-artwork">
            Artwork File (PDF, PNG, JPG, SVG)
          </label>
          <input
            id="job-artwork"
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.svg,.webp"
            className="input"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
        </div>

        <div className="grid-2" style={{ marginBottom: 14 }}>
          <div>
            <label className="label" htmlFor="job-payment-method">
              Checkout Payment Method
            </label>
            <select
              id="job-payment-method"
              className="select"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
            >
              <option value="UPI / Bank Transfer">UPI / Bank Transfer</option>
              <option value="Card">Card</option>
              <option value="Pay Later (Invoice)">Pay Later (Invoice)</option>
            </select>
          </div>

          <div>
            <label className="label" htmlFor="job-payment-status">
              Payment Status
            </label>
            <select
              id="job-payment-status"
              className="select"
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value)}
            >
              <option value="Pending">Pending</option>
              <option value="Paid">Paid</option>
            </select>
          </div>
        </div>

        {file && (
          <div style={{ marginBottom: 14 }}>
            <span className="badge badge-success font-mono">
              <FileCheck2 size={13} />
              {file.name} ({Math.max(1, Math.round(file.size / 1024))} KB)
            </span>
          </div>
        )}

        {!file && reusedArtwork?.url && (
          <div style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="badge badge-accent font-mono">
              <FileCheck2 size={13} />
              Previous File: {reusedFileName || 'Linked Artwork'}
            </span>
            <a
              href={reusedArtwork.url}
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: 13, textDecoration: 'underline' }}
            >
              View File
            </a>
          </div>
        )}

        <div style={{ marginBottom: 16 }}>
          <label className="label" htmlFor="job-notes">
            Production Notes
          </label>
          <textarea
            id="job-notes"
            rows={3}
            className="input"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Pantone color references, folding instructions, or delivery notes..."
          />
        </div>

        <div
          className="card"
          style={{
            marginBottom: 16,
            padding: 14,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, marginBottom: 4 }}>
              <Calculator size={15} />
              <span>Instant Price Estimate & GST</span>
              {pricing.discountPercent > 0 && (
                <span className="badge badge-success font-mono">
                  {pricing.discountPercent}% Volume Discount
                </span>
              )}
            </div>
            <p style={{ fontSize: 13 }}>
              Unit Rate: ₹{pricing.discountedUnitRate} × {pricing.qty} units (Area {pricing.areaFactor}×)
              {pricing.discountAmount > 0 ? ` (Saved ₹${pricing.discountAmount})` : ''}
            </p>
            <p style={{ fontSize: 12, marginTop: 4 }}>
              Size: {pricing.w}×{pricing.h}mm ({orientation}) • Taxable Subtotal: ₹{pricing.taxableAmount.toLocaleString('en-IN')} • GST ({pricing.gstPercent}%): ₹{pricing.gstAmount.toLocaleString('en-IN')} ({paymentMethod} • {paymentStatus})
            </p>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 12 }}>Grand Total (Incl. {pricing.gstPercent}% GST)</div>
            <div style={{ fontSize: 20, fontWeight: 800 }}>₹{pricing.grandTotal.toLocaleString('en-IN')}</div>
          </div>
        </div>

        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? <UploadCloud size={15} /> : <Send size={15} />}
          {submitting ? 'Submitting Job...' : 'Submit Print Job'}
        </button>
      </form>

      {statusMsg && (
        <div style={{ marginTop: 14 }}>
          <span className="badge badge-success">{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div style={{ marginTop: 14 }}>
          <span className="badge badge-danger">
            <AlertCircle size={13} />
            {errorMsg}
          </span>
        </div>
      )}
    </div>
  )
}