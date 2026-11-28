export const DIVISION_RATES = {
  'Labels & Stickers': 25,
  'Race & Event Numbers': 40,
  'MTB Boards': 120,
  'Stamps': 450,
  'Trophies': 1450,
  'Laser-Cut Work': 320,
}

export const DIVISION_DIMENSIONS = {
  'Labels & Stickers': { widthMm: 80, heightMm: 50, bleedMm: 3 },
  'Race & Event Numbers': { widthMm: 210, heightMm: 150, bleedMm: 3 },
  'MTB Boards': { widthMm: 190, heightMm: 185, bleedMm: 4 },
  'Stamps': { widthMm: 58, heightMm: 22, bleedMm: 1 },
  'Trophies': { widthMm: 150, heightMm: 100, bleedMm: 2 },
  'Laser-Cut Work': { widthMm: 300, heightMm: 200, bleedMm: 2 },
}

export const FINISH_ADDONS = {
  'Matte Lamination': 1.5,
  'Gloss Lamination': 1.5,
  'Spot UV': 3.5,
  'Uncoated Natural': 0,
  'Foil & Emboss': 5,
}

export const GST_RATE = 0.18

export function parseSpecFromNotes(notes) {
  const match = String(notes || '').match(/\[Spec:\s*(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)mm/i)
  if (!match) return null
  return {
    widthMm: Number(match[1]),
    heightMm: Number(match[2]),
  }
}

export function calculateOrderPricing(input = {}) {
  const division = input.division || 'Labels & Stickers'
  const fallbackDim = DIVISION_DIMENSIONS[division] || { widthMm: 150, heightMm: 100, bleedMm: 3 }
  const parsedNotesSpec = parseSpecFromNotes(input.notes)

  const qty = Math.max(1, Number(input.quantity) || 1)
  const bleed = Math.max(0, Number(input.bleed_mm ?? input.bleedMm ?? fallbackDim.bleedMm) || 0)
  const w = Math.max(
    10,
    Number(input.width_mm ?? input.widthMm ?? parsedNotesSpec?.widthMm ?? fallbackDim.widthMm) || fallbackDim.widthMm
  )
  const h = Math.max(
    10,
    Number(input.height_mm ?? input.heightMm ?? parsedNotesSpec?.heightMm ?? fallbackDim.heightMm) || fallbackDim.heightMm
  )

  const areaFactor = Math.max(0.75, Math.min(2.5, Number(((w * h) / 15000).toFixed(2))))
  const baseRate = DIVISION_RATES[division] ?? 25
  const finishAddon = FINISH_ADDONS[input.finish] ?? 0
  const bleedAddon = bleed > 5 ? 1 : 0

  const grossUnitRate = Number(((baseRate + finishAddon + bleedAddon) * areaFactor).toFixed(2))
  const discountRate = qty >= 500 ? 0.15 : qty >= 100 ? 0.1 : 0
  const discountedUnitRate = Number((grossUnitRate * (1 - discountRate)).toFixed(2))

  const subtotalBeforeDiscount = Number((grossUnitRate * qty).toFixed(2))
  const discountAmount = Number((subtotalBeforeDiscount - discountedUnitRate * qty).toFixed(2))
  const estimatedTotal = Number((discountedUnitRate * qty).toFixed(2))

  const taxableAmount = estimatedTotal
  const gstAmount = Number((taxableAmount * GST_RATE).toFixed(2))
  const cgstAmount = Number((gstAmount / 2).toFixed(2))
  const sgstAmount = Number((gstAmount - cgstAmount).toFixed(2))
  const grandTotal = Number((taxableAmount + gstAmount).toFixed(2))

  return {
    qty,
    w,
    h,
    areaFactor,
    baseRate,
    finishAddon,
    bleedAddon,
    discountPercent: Math.round(discountRate * 100),
    discountedUnitRate,
    discountAmount,
    estimatedTotal,
    taxableAmount,
    gstPercent: Math.round(GST_RATE * 100),
    gstAmount,
    cgstAmount,
    sgstAmount,
    grandTotal,
  }
}