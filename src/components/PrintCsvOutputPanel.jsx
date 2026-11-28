import { useState, useEffect, useMemo, useRef } from 'react'
import { FileSpreadsheet, Download, Copy, Check, RotateCcw, RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'

const SAMPLE_CSV = `Name,Role,Company,Code
Aarav Sharma,Store Manager,Ashok Jewellery Art,DH-101
Priya Nair,Operations Lead,Digital Heroes,DH-102
Rohan Verma,Event Coordinator,Festive Expo,DH-103`

const ORDER_COUNTER_KEY = 'dh_last_order_num'
const DEFAULT_ORDER_NUM = 2048
const GST_RATE = 0.18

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

function getNextOrderId(increment = false) {
  const saved = Number(localStorage.getItem(ORDER_COUNTER_KEY)) || DEFAULT_ORDER_NUM
  const nextNum = increment ? saved + 1 : saved
  localStorage.setItem(ORDER_COUNTER_KEY, String(nextNum))
  return `ORD-${nextNum}`
}

function syncCounterFromOrderId(orderIdValue) {
  const match = String(orderIdValue || '').match(/(\d+)/)
  if (!match) return
  const parsedNum = Number(match[1])
  if (!Number.isNaN(parsedNum) && parsedNum >= DEFAULT_ORDER_NUM) {
    localStorage.setItem(ORDER_COUNTER_KEY, String(parsedNum))
  }
}

function sanitizeToken(value, fallback = 'ITEM') {
  const cleaned = String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return cleaned || fallback
}

function parseCsvText(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  if (lines.length < 2) {
    return { headers: [], rows: [] }
  }

  const headers = lines[0].split(',').map((h) => h.trim())
  const rows = lines.slice(1).map((line) => {
    const cells = line.split(',').map((c) => c.trim())
    const record = {}
    headers.forEach((h, idx) => {
      record[h || `Col_${idx + 1}`] = cells[idx] ?? ''
    })
    return record
  })

  return { headers, rows }
}

function escapeCsvCell(value) {
  const str = String(value ?? '')
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export default function PrintCsvOutputPanel({
  selectedDivision = 'Large Format & Banners',
  onSelectDivision,
}) {
  const [orderId, setOrderId] = useState(() => getNextOrderId(false))
  const [queueJobs, setQueueJobs] = useState([])
  const [selectedJobId, setSelectedJobId] = useState('')
  const [bleedMm, setBleedMm] = useState(5)
  const [finish, setFinish] = useState('Matte Lamination')
  const [templatePattern, setTemplatePattern] = useState('{{Name}} — {{Role}} ({{Code}})')
  const [csvText, setCsvText] = useState(SAMPLE_CSV)
  const [copiedName, setCopiedName] = useState(false)
  const fileInputRef = useRef(null)

  useEffect(() => {
    let active = true

    async function loadOrders() {
      if (!supabase) return
      const { data: sessionData } = await supabase.auth.getSession()
      const userId = sessionData?.session?.user?.id
      if (!userId || !active) return

      const { data, error } = await supabase
        .from('print_orders')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })

      if (!active) return
      if (!error && Array.isArray(data)) {
        setQueueJobs(data)
      }
    }

    loadOrders()

    return () => {
      active = false
    }
  }, [])

  const todayStamp = useMemo(() => {
    return new Date().toISOString().slice(0, 10)
  }, [])

  const productionFileName = useMemo(() => {
    const idPart = sanitizeToken(orderId, 'ORDER')
    const divPart = sanitizeToken(selectedDivision, 'PRINT')
    const datePart = todayStamp.replace(/-/g, '')
    return `${idPart}_${divPart}_${datePart}_Output`
  }, [orderId, selectedDivision, todayStamp])

  const parsedCsv = useMemo(() => parseCsvText(csvText), [csvText])

  const accountingSummary = useMemo(() => {
    const qty = Math.max(1, parsedCsv.rows.length || 1)
    const baseRate = DIVISION_RATES[selectedDivision] ?? 25
    const finishAddon = FINISH_ADDONS[finish] ?? 0
    const bleedAddon = Number(bleedMm) > 5 ? 1 : 0
    const grossUnitRate = baseRate + finishAddon + bleedAddon
    const discountRate = qty >= 500 ? 0.15 : qty >= 100 ? 0.1 : 0
    const discountedUnitRate = Number((grossUnitRate * (1 - discountRate)).toFixed(2))
    const taxableSubtotal = Number((discountedUnitRate * qty).toFixed(2))
    const gstAmount = Number((taxableSubtotal * GST_RATE).toFixed(2))
    const grandTotal = Number((taxableSubtotal + gstAmount).toFixed(2))

    return {
      qty,
      taxableSubtotal,
      gstAmount,
      grandTotal,
    }
  }, [parsedCsv.rows.length, selectedDivision, finish, bleedMm])

  const mergedRows = useMemo(() => {
    return parsedCsv.rows.map((row, index) => {
      const renderedText = templatePattern.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, key) => {
        return row[key] ?? ''
      })
      return {
        rowIndex: index + 1,
        data: row,
        renderedText,
        outputFileName: `${productionFileName}_R${String(index + 1).padStart(2, '0')}`,
      }
    })
  }, [parsedCsv.rows, templatePattern, productionFileName])

  const handleOrderIdChange = (e) => {
    const nextValue = e.target.value
    setOrderId(nextValue)
    syncCounterFromOrderId(nextValue)
  }

  const handleIncrementOrderId = () => {
    setOrderId(getNextOrderId(true))
  }

  const handleLoadJobFromQueue = (e) => {
    const chosenId = e.target.value
    setSelectedJobId(chosenId)
    if (!chosenId) return

    const foundJob = queueJobs.find(
      (job, idx) => String(job.id ?? idx) === chosenId
    )
    if (!foundJob) return

    if (foundJob.division && typeof onSelectDivision === 'function') {
      onSelectDivision(foundJob.division)
    }

    if (foundJob.bleed_mm !== undefined && foundJob.bleed_mm !== null) {
      setBleedMm(Number(foundJob.bleed_mm))
    }

    if (foundJob.finish) {
      setFinish(foundJob.finish)
    }

    const jobTitle = foundJob.job_title || 'Print Job'
    const jobDiv = foundJob.division || selectedDivision
    const sampleRows = Array.from({ length: 1 }, (_, i) => {
      const codeNum = String(i + 1).padStart(2, '0')
      return `${jobTitle},${jobDiv},Batch-${codeNum},ITEM-${codeNum}`
    })

    setCsvText(['JobTitle,Division,Batch,Code', ...sampleRows].join('\n'))
    setTemplatePattern('{{JobTitle}} — {{Batch}} ({{Code}})')
  }

  const handleCsvFileUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result)
      }
    }
    reader.readAsText(file)
  }

  const handleRefreshFile = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
    setCsvText(SAMPLE_CSV)
    setTemplatePattern('{{Name}} — {{Role}} ({{Code}})')
  }

  const handleResetBatch = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
    setSelectedJobId('')
    setBleedMm(5)
    setFinish('Matte Lamination')
    setTemplatePattern('{{Name}} — {{Role}} ({{Code}})')
    setCsvText(SAMPLE_CSV)
  }

  const handleCopyFileName = async () => {
    try {
      await navigator.clipboard.writeText(productionFileName)
      setCopiedName(true)
      setTimeout(() => setCopiedName(false), 1500)
    } catch {
      setCopiedName(false)
    }
  }

  const handleDownloadMergedCsv = () => {
    if (mergedRows.length === 0) return

    const perRowSubtotal = Number((accountingSummary.taxableSubtotal / mergedRows.length).toFixed(2))
    const perRowGst = Number((perRowSubtotal * GST_RATE).toFixed(2))
    const perRowGrandTotal = Number((perRowSubtotal + perRowGst).toFixed(2))

    const outputHeaders = [
      ...parsedCsv.headers,
      'Merged_Line',
      'Batch_File_Name',
      'Order_ID',
      'Division',
      'Taxable_Subtotal_INR',
      'GST_18_INR',
      'Grand_Total_INR',
      'Accounting_Date',
    ]

    const csvLines = [
      outputHeaders.map(escapeCsvCell).join(','),
      ...mergedRows.map((item) => {
        const baseCells = parsedCsv.headers.map((h) => escapeCsvCell(item.data[h] ?? ''))
        return [
          ...baseCells,
          escapeCsvCell(item.renderedText),
          escapeCsvCell(item.outputFileName),
          escapeCsvCell(orderId),
          escapeCsvCell(selectedDivision),
          escapeCsvCell(perRowSubtotal),
          escapeCsvCell(perRowGst),
          escapeCsvCell(perRowGrandTotal),
          escapeCsvCell(todayStamp),
        ].join(',')
      }),
    ]

    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${productionFileName}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)

    setOrderId(getNextOrderId(true))
  }

  return (
    <div className="card" style={{ scrollMarginTop: 84 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <span className="badge badge-accent" style={{ marginBottom: 6 }}>
            <FileSpreadsheet size={12} />
            Print-File & CSV Variable-Data Output
          </span>
          <h2 style={{ fontSize: 18, fontWeight: 700 }}>
            Production File Naming & Batch CSV Merge
          </h2>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleDownloadMergedCsv}
            disabled={mergedRows.length === 0}
          >
            <Download size={14} />
            Export Batch CSV ({mergedRows.length})
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleResetBatch}
          >
            <RotateCcw size={14} />
            Reset
          </button>
        </div>
      </div>

      <div className="grid-2" style={{ gap: 16, marginBottom: 16 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {queueJobs.length > 0 && (
            <div>
              <label className="label">Load Job from Queue (Optional)</label>
              <select
                className="input"
                value={selectedJobId}
                onChange={handleLoadJobFromQueue}
              >
                <option value="">-- Select a submitted job --</option>
                {queueJobs.map((job, idx) => {
                  const val = String(job.id ?? idx)
                  return (
                    <option key={val} value={val}>
                      {job.job_title} {job.division ? `(${job.division})` : ''}
                    </option>
                  )
                })}
              </select>
            </div>
          )}

          <div className="grid-2" style={{ gap: 10 }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <label className="label" style={{ marginBottom: 0 }}>Order ID</label>
                <button
                  type="button"
                  onClick={handleIncrementOrderId}
                  style={{ fontSize: 11, fontWeight: 600, cursor: 'pointer', background: 'transparent', border: 'none', textDecoration: 'underline' }}
                >
                  + Next ID
                </button>
              </div>
              <input
                type="text"
                className="input"
                value={orderId}
                onChange={handleOrderIdChange}
              />
            </div>

            <div>
              <label className="label">Bleed Spec (mm)</label>
              <input
                type="number"
                className="input"
                min="0"
                max="20"
                value={bleedMm}
                onChange={(e) => setBleedMm(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="label">Finish Spec</label>
            <input
              type="text"
              className="input"
              value={finish}
              onChange={(e) => setFinish(e.target.value)}
            />
          </div>

          <div>
            <label className="label">Variable Merge Pattern</label>
            <input
              type="text"
              className="input"
              value={templatePattern}
              onChange={(e) => setTemplatePattern(e.target.value)}
              placeholder="Use {{ColumnName}} from CSV"
            />
          </div>
        </div>

        <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700 }}>PRODUCTION FILE NAME</div>
            <div style={{ fontSize: 15, fontWeight: 800, marginTop: 6, wordBreak: 'break-all' }}>
              {productionFileName}
            </div>
          </div>

          <div style={{ fontSize: 12 }}>
            <div><strong>Division:</strong> {selectedDivision}</div>
            <div><strong>Date Stamp:</strong> {todayStamp}</div>
            <div><strong>Bleed & Finish:</strong> {bleedMm}mm bleed • {finish}</div>
            <div><strong>Batch Subtotal:</strong> ₹{accountingSummary.taxableSubtotal.toLocaleString('en-IN')}</div>
            <div><strong>GST (18%):</strong> ₹{accountingSummary.gstAmount.toLocaleString('en-IN')}</div>
            <div><strong>Batch Grand Total:</strong> ₹{accountingSummary.grandTotal.toLocaleString('en-IN')}</div>
          </div>

          <div>
            <button type="button" className="btn btn-secondary" onClick={handleCopyFileName}>
              {copiedName ? <Check size={14} /> : <Copy size={14} />}
              {copiedName ? 'Copied Name' : 'Copy Production File Name'}
            </button>
          </div>
        </div>
      </div>

      <div style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
          <label className="label" style={{ marginBottom: 0 }}>CSV Variable Data (Paste rows or upload .csv)</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvFileUpload}
              style={{ fontSize: 12 }}
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleRefreshFile}
              style={{ padding: '5px 10px', fontSize: 12 }}
            >
              <RefreshCw size={13} />
              Refresh
            </button>
          </div>
        </div>

        <textarea
          className="input"
          rows={5}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          style={{ fontFamily: 'monospace', fontSize: 12 }}
        />
      </div>

      {mergedRows.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>ROW</th>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>MERGED PRINT LINE</th>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>OUTPUT FILE TAG</th>
              </tr>
            </thead>
            <tbody>
              {mergedRows.map((item) => (
                <tr key={item.rowIndex} style={{ borderTop: '1px solid rgba(0,0,0,0.08)' }}>
                  <td style={{ padding: '10px 8px' }}>{item.rowIndex}</td>
                  <td style={{ padding: '10px 8px', fontWeight: 600 }}>{item.renderedText}</td>
                  <td style={{ padding: '10px 8px', fontFamily: 'monospace', fontSize: 12 }}>{item.outputFileName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}