import type { jsPDF } from 'jspdf'
import type { Analysis } from '../hud/analyzer'
import { EXERCISES } from '../hud/exerciseRules'
import type { Keyframe } from '../hud/keyframes'
import type { Calibration } from '../vision/calibration'

export const DISCLAIMER =
  'Scores and angles are educational estimates from a single camera. They are not medical, clinical or injury advice.'

export interface ReportInput {
  analysis: Analysis
  keyframes: Keyframe[]
  heightCm: number | null
  calibration: Calibration | null
  /** Video height in pixels, to express the scale as cm per pixel. */
  videoHeight: number
  createdAt: Date
}

const PAGE = { width: 210, height: 297, margin: 16 }
const CONTENT = PAGE.width - PAGE.margin * 2
const FOOTER_TOP = PAGE.height - 20

// Print colours: the app's black and ice blue, darkened where needed to read on white paper.
const INK = '#06090F'
const MUTED = '#475569'
const RULE = '#CBD5E1'
const BLUE = '#0369A1'
const ICE = '#38BDF8'
const FAULT = '#B45309'

/** The built-in PDF font lacks curly apostrophes, en dashes and minus signs in its default encoding. */
const plain = (value: string) => value.replaceAll('’', "'").replace(/[–−]/g, '-')
const seconds = (v: number) => `${v.toFixed(1)} s`

export function scaleNote({ heightCm, calibration, videoHeight }: Pick<ReportInput, 'heightCm' | 'calibration' | 'videoHeight'>) {
  if (!heightCm) return 'No height entered, so distances are not shown.'
  if (!calibration) return `Height ${Math.round(heightCm)} cm entered, but too little of the body was visible to set the scale.`
  const cmPerPixel = calibration.cmPerFrameHeight / videoHeight
  const basis = calibration.method === 'standing' ? '' : ' Estimated from limb lengths, so treat distances as approximate.'
  return `Scale set from ${Math.round(heightCm)} cm height: about ${cmPerPixel.toFixed(3)} cm per pixel.${basis}`
}

export async function buildReport(input: ReportInput): Promise<jsPDF> {
  const { jsPDF } = await import('jspdf')
  const { analysis, keyframes, createdAt } = input
  const rules = EXERCISES[analysis.exercise]
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  doc.setProperties({ title: `Dragon's Club RepVision: ${rules.name}`, creator: "Dragon's Club RepVision" })

  let y = 0
  const text = (value: string, x: number, top: number, size: number, color = INK, bold = false, align: 'left' | 'right' = 'left') => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal')
    doc.setFontSize(size)
    doc.setTextColor(color)
    doc.text(plain(value), x, top, { align })
  }
  const paragraph = (value: string, size: number, color: string) => {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(size)
    const lines = doc.splitTextToSize(plain(value), CONTENT) as string[]
    for (const line of lines) {
      text(line, PAGE.margin, y, size, color)
      y += size * 0.48
    }
  }
  const newPage = () => {
    doc.addPage()
    y = PAGE.margin + 6
  }
  const ensure = (space: number) => {
    if (y + space <= FOOTER_TOP) return false
    newPage()
    return true
  }

  // Header band
  doc.setFillColor(INK)
  doc.rect(0, 0, PAGE.width, 26, 'F')
  doc.setFillColor(ICE)
  doc.rect(0, 26, PAGE.width, 0.9, 'F')
  text("DRAGON'S CLUB REPVISION", PAGE.margin, 16, 15, '#F8FAFC', true)
  text(createdAt.toLocaleDateString(undefined, { dateStyle: 'medium' }), PAGE.width - PAGE.margin, 16, 10, '#CBD5E1', false, 'right')

  // Summary
  y = 42
  text(rules.name, PAGE.margin, y, 22, INK, true)
  text(analysis.averageScore === null ? 'Not scored' : `${analysis.averageScore}/100`, PAGE.width - PAGE.margin, y, 22, BLUE, true, 'right')
  y += 7
  text(`${analysis.reps.length} ${analysis.reps.length === 1 ? 'rep' : 'reps'} counted`, PAGE.margin, y, 11, MUTED)
  text('Average score', PAGE.width - PAGE.margin, y, 11, MUTED, false, 'right')
  y += 8
  paragraph(scaleNote(input), 10, MUTED)
  for (const warning of analysis.warnings) {
    y += 1
    paragraph(warning, 10, FAULT)
  }
  y += 6

  // Rep table
  const showTravel = analysis.reps.some((r) => r.metrics.travelCm !== null)
  const columns = [
    { label: 'Rep', x: 0 },
    ...(rules.singleSided ? [{ label: 'Side', x: 13 }] : []),
    { label: 'Lift', x: 30 },
    { label: 'Hold', x: 46 },
    { label: 'Lower', x: 65 },
    ...(showTravel ? [{ label: 'Travel', x: 82 }] : []),
    { label: 'Score', x: showTravel ? 99 : 82 },
    { label: 'Cue', x: showTravel ? 114 : 97 },
  ]
  const tableHead = () => {
    for (const c of columns) text(c.label, PAGE.margin + c.x, y, 9.5, MUTED, true)
    y += 2.5
    doc.setDrawColor(INK)
    doc.setLineWidth(0.4)
    doc.line(PAGE.margin, y, PAGE.width - PAGE.margin, y)
    y += 5.5
  }
  tableHead()
  const cueWidth = CONTENT - columns[columns.length - 1].x
  for (const rep of analysis.reps) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9.5)
    const cueLines = doc.splitTextToSize(plain(rep.cue), cueWidth) as string[]
    if (ensure(5 + cueLines.length * 4)) tableHead()
    const cells = [
      String(rep.number),
      ...(rules.singleSided ? [rep.side === 'both' ? 'Both' : rep.side === 'left' ? 'Left' : 'Right'] : []),
      seconds(rep.lift),
      seconds(rep.hold),
      seconds(rep.lower),
      ...(showTravel ? [rep.metrics.travelCm === null ? '-' : `${Math.round(rep.metrics.travelCm)} cm`] : []),
      analysis.reliable ? String(rep.score) : '-',
    ]
    cells.forEach((cell, i) => text(cell, PAGE.margin + columns[i].x, y, 9.5, INK, i === cells.length - 1))
    cueLines.forEach((line, i) => text(line, PAGE.margin + columns[cells.length].x, y + i * 4, 9.5, rep.fault ? FAULT : INK))
    y += 2.4 + (cueLines.length - 1) * 4
    doc.setDrawColor(RULE)
    doc.setLineWidth(0.15)
    doc.line(PAGE.margin, y, PAGE.width - PAGE.margin, y)
    y += 5
  }

  // Keyframes
  if (keyframes.length) {
    const { width, height } = keyframes[0]
    const perRow = width > height * 1.2 ? 4 : 6
    const gap = 4
    const cellW = (CONTENT - gap * (perRow - 1)) / perRow
    const cellH = (cellW * height) / width
    y += 5
    if (y + cellH + 16 > FOOTER_TOP) newPage()
    text('Keyframes', PAGE.margin, y, 13, INK, true)
    y += 5
    keyframes.forEach((shot, i) => {
      const column = i % perRow
      if (column === 0 && i > 0) y += cellH + 8
      if (column === 0) ensure(cellH + 6)
      const x = PAGE.margin + column * (cellW + gap)
      doc.addImage(shot.dataUrl, 'JPEG', x, y, cellW, cellH)
      text(`Rep ${shot.rep}, ${shot.moment.toLowerCase()}`, x, y + cellH + 3.8, 8.5, MUTED)
    })
  }

  // Footer on every page
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    doc.setDrawColor(RULE)
    doc.setLineWidth(0.15)
    doc.line(PAGE.margin, PAGE.height - 16, PAGE.width - PAGE.margin, PAGE.height - 16)
    text(DISCLAIMER, PAGE.margin, PAGE.height - 11, 8, MUTED)
    text(`${i} of ${pages}`, PAGE.width - PAGE.margin, PAGE.height - 6.5, 8, MUTED, false, 'right')
  }
  return doc
}

export async function downloadReport(input: ReportInput): Promise<void> {
  const doc = await buildReport(input)
  const day = input.createdAt.toLocaleDateString('en-CA') // YYYY-MM-DD in local time
  doc.save(`repvision-${input.analysis.exercise}-${day}.pdf`)
}
