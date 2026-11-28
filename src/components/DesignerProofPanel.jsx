import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import {
  CheckCircle2,
  Layers,
  Type,
  ImagePlus,
  RotateCcw,
  RotateCw,
  MessageSquareWarning,
  Lock,
  Move,
  Maximize2,
} from 'lucide-react'
import { supabase } from '../lib/supabaseClient'

const STORAGE_KEY = 'digital_heroes_proofs_v1'

const DIVISION_DEFAULTS = {
  'Labels & Stickers': { widthMm: 80, heightMm: 50, bleedMm: 3, minFont: 12, maxFont: 28 },
  'Race & Event Numbers': { widthMm: 210, heightMm: 150, bleedMm: 3, minFont: 14, maxFont: 44 },
  'MTB Boards': { widthMm: 190, heightMm: 185, bleedMm: 4, minFont: 14, maxFont: 40 },
  'Stamps': { widthMm: 58, heightMm: 22, bleedMm: 1, minFont: 10, maxFont: 20 },
  'Trophies': { widthMm: 150, heightMm: 100, bleedMm: 2, minFont: 12, maxFont: 32 },
  'Laser-Cut Work': { widthMm: 300, heightMm: 200, bleedMm: 2, minFont: 14, maxFont: 42 },
}

function detectOrientation(w, h) {
  if (w === h) return 'Square'
  return w > h ? 'Landscape' : 'Portrait'
}

function normalizeFontBounds(minVal, maxVal) {
  const safeMin = Math.max(8, Math.min(48, Number(minVal) || 10))
  const safeMax = Math.max(safeMin, Math.min(72, Number(maxVal) || 36))
  return { safeMin, safeMax }
}

function clampPositionOffset(x, y, boxWidthPx, boxHeightPx, lockEnabled) {
  const rawX = Number(x) || 0
  const rawY = Number(y) || 0
  if (!lockEnabled) {
    return {
      x: Math.max(-180, Math.min(180, Math.round(rawX))),
      y: Math.max(-180, Math.min(180, Math.round(rawY))),
    }
  }
  const maxX = Math.max(12, Math.round((Number(boxWidthPx) || 360) * 0.18))
  const maxY = Math.max(12, Math.round((Number(boxHeightPx) || 240) * 0.18))
  return {
    x: Math.max(-maxX, Math.min(maxX, Math.round(rawX))),
    y: Math.max(-maxY, Math.min(maxY, Math.round(rawY))),
  }
}

function clampElementScale(scaleVal, lockEnabled) {
  const num = Number(scaleVal) || 1
  const minScale = 0.65
  const maxScale = lockEnabled ? 1.15 : 1.45
  return Number(Math.max(minScale, Math.min(maxScale, num)).toFixed(2))
}

function loadAllProofs() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
  } catch {
    return {}
  }
}

function computeFittedFontSize(text, requestedSize, minSize, maxSize, boxWidthPx, rotationDeg = 0, elementScale = 1) {
  const { safeMin, safeMax } = normalizeFontBounds(minSize, maxSize)
  const scaledRequest = (Number(requestedSize) || safeMin) * (Number(elementScale) || 1)
  const desired = Math.min(safeMax, Math.max(safeMin, scaledRequest))
  const cleanText = String(text || '').trim()

  if (!cleanText) return desired

  const isSideways = Math.abs(Number(rotationDeg) % 180) === 90
  const baseWidth = isSideways ? 160 : Number(boxWidthPx) || 360
  const usableWidth = Math.max(80, baseWidth - 44)
  const longestLine = cleanText
    .split(/\s+/)
    .reduce((longest, word) => (word.length > longest.length ? word : longest), '')

  const effectiveLength = Math.max(longestLine.length * 1.25, cleanText.length * 0.65, 1)
  const shrinkToFitSize = Math.floor(usableWidth / (effectiveLength * 0.56))

  return Math.max(safeMin, Math.min(desired, shrinkToFitSize))
}

export default function DesignerProofPanel({ session, selectedDivision = 'Labels & Stickers' }) {
  const divisionSpec = DIVISION_DEFAULTS[selectedDivision] || {
    widthMm: 150,
    heightMm: 100,
    bleedMm: 3,
    minFont: 12,
    maxFont: 36,
  }

  const [submittedJobs, setSubmittedJobs] = useState([])
  const [selectedJobId, setSelectedJobId] = useState('')
  const [jobName, setJobName] = useState('Festive Standee Proof')
  const [widthMm, setWidthMm] = useState(divisionSpec.widthMm)
  const [heightMm, setHeightMm] = useState(divisionSpec.heightMm)
  const [orientation, setOrientation] = useState(() => detectOrientation(divisionSpec.widthMm, divisionSpec.heightMm))
  const [bleedMm, setBleedMm] = useState(divisionSpec.bleedMm)
  const [rotationDeg, setRotationDeg] = useState(0)
  const [lockPrintArea, setLockPrintArea] = useState(true)
  const [posOffset, setPosOffset] = useState({ x: 0, y: 0 })
  const [elementScale, setElementScale] = useState(1)
  const [isDragging, setIsDragging] = useState(false)
  const [headline, setHeadline] = useState('Grand Opening Offer')
  const [subText, setSubText] = useState('Flat 20% Off • Print Ready Zone')
  const [textColor, setTextColor] = useState('#111827')
  const [fontSize, setFontSize] = useState(22)
  const [minFontSize, setMinFontSize] = useState(divisionSpec.minFont)
  const [maxFontSize, setMaxFontSize] = useState(divisionSpec.maxFont)
  const [autoFitText, setAutoFitText] = useState(true)
  const [logoDataUrl, setLogoDataUrl] = useState('')
  const [versions, setVersions] = useState([])
  const [activeVersionIndex, setActiveVersionIndex] = useState(-1)
  const [statusNote, setStatusNote] = useState('')

  const dragOriginRef = useRef(null)

  const storageScopeKey = useMemo(() => {
    const uid = session?.user?.id || 'guest'
    return `${uid}::${selectedDivision}`
  }, [session, selectedDivision])

  const loadSubmittedJobs = useCallback(async () => {
    if (!session?.user) {
      setSubmittedJobs([])
      return
    }

    try {
      const { data, error } = await supabase
        .from('print_orders')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) throw error
      setSubmittedJobs(Array.isArray(data) ? data : [])
    } catch {
      setSubmittedJobs([])
    }
  }, [session])

  useEffect(() => {
    loadSubmittedJobs()
  }, [loadSubmittedJobs])

  useEffect(() => {
    const spec = DIVISION_DEFAULTS[selectedDivision] || {
      widthMm: 150,
      heightMm: 100,
      bleedMm: 3,
      minFont: 12,
      maxFont: 36,
    }
    const { safeMin, safeMax } = normalizeFontBounds(spec.minFont, spec.maxFont)
    setWidthMm(spec.widthMm)
    setHeightMm(spec.heightMm)
    setOrientation(detectOrientation(spec.widthMm, spec.heightMm))
    setBleedMm(spec.bleedMm)
    setRotationDeg(0)
    setPosOffset({ x: 0, y: 0 })
    setElementScale(1)
    setMinFontSize(safeMin)
    setMaxFontSize(safeMax)
    setFontSize((prev) => Math.min(safeMax, Math.max(safeMin, Number(prev) || safeMin)))
  }, [selectedDivision])

  useEffect(() => {
    const all = loadAllProofs()
    const savedList = all[storageScopeKey] || []
    setVersions(savedList)
    setActiveVersionIndex(savedList.length > 0 ? savedList.length - 1 : -1)
    setStatusNote('')
  }, [storageScopeKey])

  const persistVersions = (nextList) => {
    setVersions(nextList)
    const all = loadAllProofs()
    all[storageScopeKey] = nextList
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
    window.dispatchEvent(new Event('proofs-updated'))
  }

  const activeProof = activeVersionIndex >= 0 ? versions[activeVersionIndex] : null
  const safeW = Math.max(10, Number(widthMm) || 100)
  const safeH = Math.max(10, Number(heightMm) || 100)
  const bleedPx = Math.min(24, Math.max(4, (Number(bleedMm) || 0) * 2))

  const rawRatio = safeW / safeH
  const clampedRatio = Math.min(2.4, Math.max(0.55, rawRatio))
  const previewBoxWidthPx = clampedRatio >= 1 ? 420 : Math.round(280 * clampedRatio)
  const previewBoxHeightPx = clampedRatio >= 1 ? Math.round(420 / clampedRatio) : 280

  useEffect(() => {
    setPosOffset((prev) => clampPositionOffset(prev.x, prev.y, previewBoxWidthPx, previewBoxHeightPx, lockPrintArea))
    setElementScale((prev) => clampElementScale(prev, lockPrintArea))
  }, [lockPrintArea, previewBoxWidthPx, previewBoxHeightPx])

  const handleOrientationChange = (nextOrientation) => {
    setOrientation(nextOrientation)
    const w = Math.max(10, Number(widthMm) || 100)
    const h = Math.max(10, Number(heightMm) || 100)

    if (nextOrientation === 'Square') {
      const side = Math.max(w, h)
      setWidthMm(side)
      setHeightMm(side)
    } else if (nextOrientation === 'Landscape' && w < h) {
      setWidthMm(h)
      setHeightMm(w)
    } else if (nextOrientation === 'Portrait' && w > h) {
      setWidthMm(h)
      setHeightMm(w)
    }
  }

  const handleDimensionChange = (nextW, nextH) => {
    const w = Math.max(10, Number(nextW) || 10)
    const h = Math.max(10, Number(nextH) || 10)
    setWidthMm(w)
    setHeightMm(h)
    setOrientation(detectOrientation(w, h))
  }

  const handleRotateStep = (deltaDeg) => {
    setRotationDeg((prev) => ((((Number(prev) || 0) + deltaDeg) % 360) + 360) % 360)
  }

  const handleScaleChange = (nextVal) => {
    setElementScale(clampElementScale(nextVal, lockPrintArea))
  }

  const handlePointerDown = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId)
    setIsDragging(true)
    dragOriginRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      baseX: posOffset.x,
      baseY: posOffset.y,
    }
  }

  const handlePointerMove = (e) => {
    if (!isDragging || !dragOriginRef.current) return
    const dx = e.clientX - dragOriginRef.current.startX
    const dy = e.clientY - dragOriginRef.current.startY
    setPosOffset(
      clampPositionOffset(
        dragOriginRef.current.baseX + dx,
        dragOriginRef.current.baseY + dy,
        previewBoxWidthPx,
        previewBoxHeightPx,
        lockPrintArea
      )
    )
  }

  const handlePointerUp = (e) => {
    if (isDragging) {
      e.currentTarget.releasePointerCapture?.(e.pointerId)
      setIsDragging(false)
      dragOriginRef.current = null
    }
  }

  const handleMinFontChange = (val) => {
    const nextMin = Math.max(8, Math.min(48, Number(val) || 8))
    setMinFontSize(nextMin)
    if (nextMin > Number(maxFontSize)) {
      setMaxFontSize(nextMin)
    }
    setFontSize((prev) => Math.max(nextMin, Number(prev) || nextMin))
  }

  const handleMaxFontChange = (val) => {
    const nextMax = Math.max(Number(minFontSize) || 8, Math.min(72, Number(val) || 36))
    setMaxFontSize(nextMax)
    setFontSize((prev) => Math.min(nextMax, Number(prev) || nextMax))
  }

  const handleSelectSubmittedJob = (jobId) => {
    setSelectedJobId(jobId)
    if (!jobId) return

    const found = submittedJobs.find((item) => String(item.id) === String(jobId))
    if (!found) return

    const title = found.job_title || 'Untitled Print Job'
    setJobName(title)
    setBleedMm(found.bleed_mm ?? divisionSpec.bleedMm)
    setHeadline(title)
    if (found.finish) {
      setSubText(`${found.division || selectedDivision} • ${found.finish}`)
    }
    setStatusNote(`Loaded submitted job: ${title}`)
  }

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoDataUrl(reader.result)
      }
    }
    reader.readAsDataURL(file)
  }

  const { safeMin, safeMax } = useMemo(
    () => normalizeFontBounds(minFontSize, maxFontSize),
    [minFontSize, maxFontSize]
  )

  const effectiveHeadlineSize = useMemo(() => {
    const clampedInput = Math.min(safeMax, Math.max(safeMin, Number(fontSize) || safeMin))
    if (!autoFitText) return clampedInput
    return computeFittedFontSize(
      headline,
      clampedInput,
      safeMin,
      safeMax,
      previewBoxWidthPx,
      rotationDeg,
      elementScale
    )
  }, [headline, fontSize, safeMin, safeMax, autoFitText, previewBoxWidthPx, rotationDeg, elementScale])

  const effectiveSubSize = useMemo(() => {
    const baseSub = Math.max(10, Math.min(16, Math.round(effectiveHeadlineSize * 0.58)))
    if (!autoFitText) return baseSub
    return computeFittedFontSize(subText, baseSub, 10, 16, previewBoxWidthPx, rotationDeg, elementScale)
  }, [subText, effectiveHeadlineSize, autoFitText, previewBoxWidthPx, rotationDeg, elementScale])

  const isHeadlineShrunk = autoFitText && effectiveHeadlineSize < Number(fontSize)
  const isSideways = Math.abs(Number(rotationDeg) % 180) === 90
  const safeScale = clampElementScale(elementScale, lockPrintArea)
  const combinedScale = lockPrintArea && isSideways ? Number((safeScale * 0.72).toFixed(2)) : safeScale
  const isApprovalLocked = Boolean(activeProof?.changesRequested && !activeProof?.approved)

  const handleSaveProofVersion = () => {
    const nextNum = versions.length + 1
    const cleanHeadline = headline.trim() || 'Your Headline'
    const cleanSubText = subText.trim() || 'Print Ready Zone'
    const clampedPos = clampPositionOffset(posOffset.x, posOffset.y, previewBoxWidthPx, previewBoxHeightPx, lockPrintArea)

    const newProof = {
      id: `${Date.now()}`,
      version: `v${nextNum}`,
      jobName: jobName.trim() || 'Untitled Print Job',
      division: selectedDivision,
      widthMm: safeW,
      heightMm: safeH,
      orientation,
      bleedMm: Number(bleedMm) || 0,
      rotationDeg: Number(rotationDeg) || 0,
      lockPrintArea,
      posOffset: clampedPos,
      elementScale: safeScale,
      headline: cleanHeadline,
      subText: cleanSubText,
      textColor,
      fontSize: effectiveHeadlineSize,
      requestedFontSize: Math.min(safeMax, Math.max(safeMin, Number(fontSize) || safeMin)),
      minFontSize: safeMin,
      maxFontSize: safeMax,
      autoFitText,
      logoDataUrl,
      approved: false,
      approvedAt: null,
      approvedBy: null,
      changesRequested: false,
      changeRequestedAt: null,
      createdAt: new Date().toLocaleString(),
    }

    const updated = [...versions, newProof]
    persistVersions(updated)
    setActiveVersionIndex(updated.length - 1)
    setStatusNote(`Saved proof ${newProof.version} (${safeW}×${safeH}mm, ${orientation}, ${rotationDeg}°) — ready for review.`)
  }

  const handleLoadVersion = (idx) => {
    const item = versions[idx]
    if (!item) return
    const loadedW = item.widthMm || divisionSpec.widthMm
    const loadedH = item.heightMm || divisionSpec.heightMm
    const loadedLock = item.lockPrintArea ?? true
    const bounds = normalizeFontBounds(item.minFontSize || divisionSpec.minFont, item.maxFontSize || divisionSpec.maxFont)

    setActiveVersionIndex(idx)
    setJobName(item.jobName)
    setWidthMm(loadedW)
    setHeightMm(loadedH)
    setOrientation(item.orientation || detectOrientation(loadedW, loadedH))
    setBleedMm(item.bleedMm)
    setRotationDeg(Number(item.rotationDeg) || 0)
    setLockPrintArea(loadedLock)
    setPosOffset(
      clampPositionOffset(
        item.posOffset?.x ?? 0,
        item.posOffset?.y ?? 0,
        previewBoxWidthPx,
        previewBoxHeightPx,
        loadedLock
      )
    )
    setElementScale(clampElementScale(item.elementScale ?? 1, loadedLock))
    setHeadline(item.headline)
    setSubText(item.subText)
    setTextColor(item.textColor)
    setMinFontSize(bounds.safeMin)
    setMaxFontSize(bounds.safeMax)
    setFontSize(Math.min(bounds.safeMax, Math.max(bounds.safeMin, Number(item.requestedFontSize || item.fontSize) || bounds.safeMin)))
    setAutoFitText(item.autoFitText ?? true)
    setLogoDataUrl(item.logoDataUrl || '')
    setStatusNote(`Loaded proof ${item.version}.`)
  }

  const handleApproveProof = () => {
    if (activeVersionIndex < 0 || !versions[activeVersionIndex]) {
      setStatusNote('Save a proof version (v1) first before approving.')
      return
    }

    const targetProof = versions[activeVersionIndex]
    if (targetProof.changesRequested && !targetProof.approved) {
      setStatusNote(
        `Approval Gate Locked on ${targetProof.version}: Changes were requested. Save a revised proof (v${versions.length + 1}) to unlock approval.`
      )
      return
    }

    const approverEmail = session?.user?.email || 'Customer / Reviewer'
    const updated = versions.map((item, idx) =>
      idx === activeVersionIndex
        ? {
            ...item,
            approved: true,
            changesRequested: false,
            approvedAt: new Date().toLocaleString(),
            approvedBy: approverEmail,
          }
        : item
    )
    persistVersions(updated)
    setStatusNote(`Proof ${updated[activeVersionIndex].version} approved by ${approverEmail}.`)
  }

  const handleRequestChanges = () => {
    if (activeVersionIndex < 0 || !versions[activeVersionIndex]) {
      setStatusNote('Save a proof version (v1) first before requesting changes.')
      return
    }

    const updated = versions.map((item, idx) =>
      idx === activeVersionIndex
        ? {
            ...item,
            approved: false,
            changesRequested: true,
            changeRequestedAt: new Date().toLocaleString(),
          }
        : item
    )
    persistVersions(updated)
    setStatusNote(
      `Changes requested for ${updated[activeVersionIndex].version}. Approval locked until a revised proof version is saved.`
    )
  }

  const handleResetCanvas = () => {
    const bounds = normalizeFontBounds(divisionSpec.minFont, divisionSpec.maxFont)
    setSelectedJobId('')
    setWidthMm(divisionSpec.widthMm)
    setHeightMm(divisionSpec.heightMm)
    setOrientation(detectOrientation(divisionSpec.widthMm, divisionSpec.heightMm))
    setRotationDeg(0)
    setLockPrintArea(true)
    setPosOffset({ x: 0, y: 0 })
    setElementScale(1)
    setHeadline('Grand Opening Offer')
    setSubText('Flat 20% Off • Print Ready Zone')
    setTextColor('#111827')
    setMinFontSize(bounds.safeMin)
    setMaxFontSize(bounds.safeMax)
    setFontSize(Math.min(bounds.safeMax, Math.max(bounds.safeMin, 22)))
    setAutoFitText(true)
    setLogoDataUrl('')
    setActiveVersionIndex(-1)
    setStatusNote('Reset designer inputs.')
  }

  return (
    <div className="card" style={{ scrollMarginTop: 84, overflow: 'hidden' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div style={{ minWidth: 0, flex: '1 1 200px' }}>
          <span className="badge badge-accent" style={{ marginBottom: 6 }}>
            <Layers size={12} />
            In-Browser Designer & Proofing
          </span>
          <h2 style={{ fontSize: 18, fontWeight: 700, overflowWrap: 'anywhere' }}>
            Print Area & Proof Approval ({selectedDivision})
          </h2>
        </div>

        <button type="button" className="btn btn-secondary" onClick={handleResetCanvas}>
          <RotateCcw size={14} />
          Reset
        </button>
      </div>

      <div className="grid-2" style={{ gap: 18, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          <div style={{ minWidth: 0 }}>
            <label className="label">Submitted Job (Auto-Fill)</label>
            <select
              className="select"
              value={selectedJobId}
              onChange={(e) => handleSelectSubmittedJob(e.target.value)}
              style={{ width: '100%', maxWidth: '100%', minWidth: 0 }}
            >
              <option value="">Select a submitted job...</option>
              {submittedJobs.map((job) => (
                <option key={job.id} value={job.id}>
                  {job.job_title} ({job.division || 'General'})
                </option>
              ))}
            </select>
          </div>

          <div style={{ minWidth: 0 }}>
            <label className="label">Job / Proof Title</label>
            <input
              type="text"
              className="input"
              value={jobName}
              onChange={(e) => setJobName(e.target.value)}
              placeholder="e.g. Marathon Bib Proof"
              style={{ width: '100%', maxWidth: '100%', minWidth: 0 }}
            />
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <label className="label">Width (mm)</label>
              <input
                type="number"
                className="input"
                min="10"
                max="2000"
                value={widthMm}
                onChange={(e) => handleDimensionChange(e.target.value, heightMm)}
                style={{ width: '100%', maxWidth: '100%', minWidth: 0 }}
              />
            </div>

            <div style={{ minWidth: 0 }}>
              <label className="label">Height (mm)</label>
              <input
                type="number"
                className="input"
                min="10"
                max="2000"
                value={heightMm}
                onChange={(e) => handleDimensionChange(widthMm, e.target.value)}
                style={{ width: '100%', maxWidth: '100%', minWidth: 0 }}
              />
            </div>
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <label className="label">Orientation</label>
              <select
                className="select"
                value={orientation}
                onChange={(e) => handleOrientationChange(e.target.value)}
                style={{ width: '100%', maxWidth: '100%', minWidth: 0 }}
              >
                <option value="Landscape">Landscape</option>
                <option value="Portrait">Portrait</option>
                <option value="Square">Square</option>
              </select>
            </div>

            <div style={{ minWidth: 0 }}>
              <label className="label">Bleed Margin (mm)</label>
              <input
                type="number"
                className="input"
                min="0"
                max="15"
                value={bleedMm}
                onChange={(e) => setBleedMm(e.target.value)}
                style={{ width: '100%', maxWidth: '100%', minWidth: 0 }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span className="label" style={{ marginBottom: 0 }}>Rotation ({rotationDeg}°):</span>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => handleRotateStep(-90)}
                style={{ padding: '4px 8px', fontSize: 12 }}
              >
                <RotateCcw size={12} />
                -90°
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => handleRotateStep(90)}
                style={{ padding: '4px 8px', fontSize: 12 }}
              >
                <RotateCw size={12} />
                +90°
              </button>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={lockPrintArea}
                onChange={(e) => setLockPrintArea(e.target.checked)}
              />
              <Lock size={12} />
              Print-Area Lock
            </label>
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <label className="label">
                <Maximize2 size={12} style={{ display: 'inline', marginRight: 4 }} />
                Element Scale ({safeScale}×)
              </label>
              <input
                type="range"
                min="0.65"
                max={lockPrintArea ? '1.15' : '1.45'}
                step="0.05"
                value={safeScale}
                onChange={(e) => handleScaleChange(e.target.value)}
                style={{ width: '100%', maxWidth: '100%' }}
              />
            </div>

            <div style={{ minWidth: 0 }}>
              <label className="label">
                <Move size={12} style={{ display: 'inline', marginRight: 4 }} />
                Drag Offset ({posOffset.x}px, {posOffset.y}px)
              </label>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setPosOffset({ x: 0, y: 0 })}
                style={{ padding: '5px 10px', fontSize: 12 }}
              >
                Center Position
              </button>
            </div>
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <label className="label">Font Size (px)</label>
              <input
                type="number"
                className="input"
                min={safeMin}
                max={safeMax}
                value={fontSize}
                onChange={(e) => setFontSize(e.target.value)}
                style={{ width: '100%', maxWidth: '100%', minWidth: 0 }}
              />
            </div>

            <div style={{ minWidth: 0 }}>
              <label className="label">Min / Max Font (px)</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="number"
                  className="input"
                  min="8"
                  max="48"
                  value={minFontSize}
                  onChange={(e) => handleMinFontChange(e.target.value)}
                  aria-label="Minimum font size"
                  style={{ width: '100%', maxWidth: '100%', minWidth: 0 }}
                />
                <input
                  type="number"
                  className="input"
                  min="8"
                  max="72"
                  value={maxFontSize}
                  onChange={(e) => handleMaxFontChange(e.target.value)}
                  aria-label="Maximum font size"
                  style={{ width: '100%', maxWidth: '100%', minWidth: 0 }}
                />
              </div>
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={autoFitText}
              onChange={(e) => setAutoFitText(e.target.checked)}
            />
            Placeholder Shrink-to-Fit ({safeMin}px – {safeMax}px)
          </label>

          <div style={{ minWidth: 0 }}>
            <label className="label">
              <Type size={13} style={{ display: 'inline', marginRight: 4 }} />
              Headline Text
            </label>
            <input
              type="text"
              className="input"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Enter headline text..."
              style={{ width: '100%', maxWidth: '100%', minWidth: 0 }}
            />
          </div>

          <div style={{ minWidth: 0 }}>
            <label className="label">Sub-Text / Offer Line</label>
            <input
              type="text"
              className="input"
              value={subText}
              onChange={(e) => setSubText(e.target.value)}
              placeholder="Enter sub-text or offer line..."
              style={{ width: '100%', maxWidth: '100%', minWidth: 0 }}
            />
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <label className="label">Text Color</label>
              <input
                type="color"
                className="input"
                value={textColor}
                onChange={(e) => setTextColor(e.target.value)}
                style={{ height: 42, padding: 4, width: '100%', maxWidth: '100%', minWidth: 0 }}
              />
            </div>

            <div style={{ minWidth: 0 }}>
              <label className="label">
                <ImagePlus size={13} style={{ display: 'inline', marginRight: 4 }} />
                Upload Logo
              </label>
              <input
                type="file"
                className="input"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={handleLogoUpload}
                style={{ padding: 8, width: '100%', maxWidth: '100%', minWidth: 0 }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
            <button type="button" className="btn btn-primary" onClick={handleSaveProofVersion}>
              Save Proof v{versions.length + 1}
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleApproveProof}
              disabled={!activeProof || isApprovalLocked}
              title={isApprovalLocked ? 'Save a revised proof version first to unlock approval' : undefined}
            >
              <CheckCircle2 size={15} />
              {activeProof?.approved
                ? `Approved (${activeProof.version})`
                : isApprovalLocked
                ? `Gate Locked (${activeProof.version})`
                : 'Approve Current Proof'}
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleRequestChanges}
              disabled={!activeProof}
            >
              <MessageSquareWarning size={15} />
              Request Changes
            </button>
          </div>

          {statusNote && (
            <div style={{ fontSize: 13, fontWeight: 600, overflowWrap: 'anywhere' }}>
              {statusNote}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700, overflowWrap: 'anywhere' }}>
              LIVE PROOF PREVIEW ({safeW}×{safeH}mm · {orientation} · {rotationDeg}° • Bleed {bleedMm}mm)
            </span>
            <span className="badge badge-neutral font-mono">
              Fitted: {effectiveHeadlineSize}px · {combinedScale}×
              {isHeadlineShrunk ? ' (Auto-Shrunk)' : ''}
            </span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', width: '100%', minWidth: 0 }}>
            <div
              style={{
                border: '2px dashed #dc2626',
                borderRadius: 10,
                padding: bleedPx,
                background: '#fff5f5',
                width: '100%',
                maxWidth: previewBoxWidthPx,
                aspectRatio: `${previewBoxWidthPx} / ${previewBoxHeightPx}`,
                minHeight: 160,
                maxHeight: previewBoxHeightPx,
                display: 'flex',
                alignItems: 'stretch',
                justifyContent: 'stretch',
                boxSizing: 'border-box',
              }}
            >
              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                style={{
                  border: '1.5px solid #0f766e',
                  borderRadius: 8,
                  background: '#ffffff',
                  width: '100%',
                  height: '100%',
                  padding: 12,
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  alignItems: 'center',
                  textAlign: 'center',
                  cursor: isDragging ? 'grabbing' : 'grab',
                  touchAction: 'none',
                  userSelect: 'none',
                  boxSizing: 'border-box',
                }}
              >
                <div
                  style={{
                    transform: `translate(${posOffset.x}px, ${posOffset.y}px) rotate(${rotationDeg}deg) scale(${combinedScale})`,
                    transformOrigin: 'center center',
                    transition: isDragging ? 'none' : 'transform 150ms ease',
                    width: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  {logoDataUrl && (
                    <img
                      src={logoDataUrl}
                      alt="Uploaded logo preview"
                      draggable={false}
                      style={{ maxHeight: 42, maxWidth: '75%', objectFit: 'contain' }}
                    />
                  )}

                  <div
                    style={{
                      color: textColor,
                      fontSize: `${effectiveHeadlineSize}px`,
                      fontWeight: 800,
                      lineHeight: 1.18,
                      maxWidth: '100%',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {headline || 'Your Headline'}
                  </div>

                  <div
                    style={{
                      color: '#4b5563',
                      fontSize: `${effectiveSubSize}px`,
                      maxWidth: '100%',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {subText || 'Print Ready Zone'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="card" style={{ padding: 12, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
              Saved Proof Versions ({versions.length})
            </div>

            {versions.length === 0 && (
              <div style={{ fontSize: 13 }}>No proof versions saved yet. Click "Save Proof v1".</div>
            )}

            {versions.map((ver, idx) => {
              const locked = Boolean(ver.changesRequested && !ver.approved)
              const badgeClass = ver.approved ? 'badge-success' : locked ? 'badge-danger' : 'badge-warning'
              const badgeLabel = ver.approved
                ? 'Approved'
                : locked
                ? 'Changes Requested · Gate Locked'
                : 'Pending Approval'

              return (
                <div
                  key={ver.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 0',
                    borderTop: idx > 0 ? '1px solid rgba(0,0,0,0.08)' : 'none',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ minWidth: 0, flex: '1 1 180px' }}>
                    <strong style={{ overflowWrap: 'anywhere' }}>{ver.version}</strong> — {ver.jobName}{' '}
                    <span className={`badge ${badgeClass}`} style={{ marginLeft: 6 }}>
                      {badgeLabel}
                    </span>
                    {ver.widthMm && ver.heightMm && (
                      <div style={{ fontSize: 11 }}>
                        Size: {ver.widthMm}×{ver.heightMm}mm ({ver.orientation || 'Custom'}, {ver.rotationDeg ?? 0}°,{' '}
                        {ver.elementScale ?? 1}×) • Font: {ver.fontSize}px
                      </div>
                    )}
                    <div style={{ fontSize: 11 }}>{ver.createdAt}</div>
                    {ver.approved && ver.approvedAt && (
                      <div style={{ fontSize: 11 }}>
                        Approved at: {ver.approvedAt}
                        {ver.approvedBy ? ` • By: ${ver.approvedBy}` : ''}
                      </div>
                    )}
                    {!ver.approved && ver.changeRequestedAt && (
                      <div style={{ fontSize: 11 }}>
                        Changes requested: {ver.changeRequestedAt}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => handleLoadVersion(idx)}
                    style={{ padding: '5px 10px', fontSize: 12 }}
                  >
                    Load {ver.version}
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}