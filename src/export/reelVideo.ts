import type { InputVideoTrack } from 'mediabunny'
import { drawDragon, poses, prepareDragon } from '../art/dragon'
import type { Analysis } from '../hud/analyzer'
import { EXERCISES } from '../hud/exerciseRules'
import { font, renderOverlay, type View } from '../hud/hudRenderer'
import { setInsights, splitCue } from '../hud/insights'
import { cropToLifter, type Crop } from '../hud/keyframes'
import { momentAt } from '../hud/live'
import { PALETTE } from '../hud/palette'
import { renderPanel } from '../hud/telemetryPanel'
import { seekTo } from '../vision/frameLoop'
import type { PoseFrame } from '../vision/landmarks'

const WIDTH = 1080
const HEIGHT = 1920
const FPS = 30
const END_CARD_SECONDS = 3
const MARGIN = 44
/** Share of the width given to the picture when the panel sits beside it. */
const SIDE_SPLIT = 0.56
const STACK_PANEL_HEIGHT = 900

type Rect = Pick<View, 'x' | 'y' | 'width' | 'height'>

/** Fills `rect` with the clip, zooming out only as far as needed to keep the whole lifter in view. */
function frameLifter(rect: Rect, videoWidth: number, videoHeight: number, lifter: Crop): View {
  const cover = Math.max(rect.width / videoWidth, rect.height / videoHeight)
  const contain = Math.min(rect.width / videoWidth, rect.height / videoHeight)
  const fitLifter = Math.min(rect.width / lifter.width, rect.height / lifter.height)
  // The lifter box already has padding, so trimming a little of it beats leaving thin bars.
  const k = Math.max(contain, Math.min(cover, fitLifter * 1.12))
  const along = (start: number, size: number, full: number, centre: number) => {
    const length = full * k
    if (length <= size) return start + (size - length) / 2
    return Math.min(start, Math.max(start + size - length, start + size / 2 - centre * k))
  }
  const originX = along(rect.x, rect.width, videoWidth, lifter.x + lifter.width / 2)
  const originY = along(rect.y, rect.height, videoHeight, lifter.y + lifter.height / 2)
  // Where the clip is smaller than its slot, the view is just the picture, so nothing draws on the bars.
  const x = Math.max(rect.x, originX)
  const y = Math.max(rect.y, originY)
  return {
    x, y,
    width: Math.min(rect.x + rect.width, originX + videoWidth * k) - x,
    height: Math.min(rect.y + rect.height, originY + videoHeight * k) - y,
    scale: videoHeight * k,
    originX,
    originY,
  }
}

interface Layout {
  view: View
  panel: Rect
  kind: 'column' | 'double'
}

/** Panel beside the lifter or above them, whichever shows the lifter larger. */
function chooseLayout(videoWidth: number, videoHeight: number, lifter: Crop): Layout {
  const besideWidth = Math.round(WIDTH * SIDE_SPLIT)
  const fit = (rect: Rect) => frameLifter(rect, videoWidth, videoHeight, lifter)
  const beside: Layout = {
    view: fit({ x: 0, y: 0, width: besideWidth, height: HEIGHT }),
    panel: { x: besideWidth + MARGIN * 0.7, y: MARGIN, width: WIDTH - besideWidth - MARGIN * 1.4, height: HEIGHT - MARGIN * 2 },
    kind: 'column',
  }
  const above: Layout = {
    view: fit({ x: 0, y: STACK_PANEL_HEIGHT, width: WIDTH, height: HEIGHT - STACK_PANEL_HEIGHT }),
    panel: { x: MARGIN, y: MARGIN * 1.6, width: WIDTH - MARGIN * 2, height: STACK_PANEL_HEIGHT - MARGIN * 2.2 },
    kind: 'double',
  }
  return beside.view.scale >= above.view.scale ? beside : above
}

function drawEndCard(ctx: CanvasRenderingContext2D, analysis: Analysis) {
  const middle = WIDTH / 2
  const glow = ctx.createRadialGradient(middle, 700, 0, middle, 700, 1200)
  glow.addColorStop(0, '#6D0D10')
  glow.addColorStop(1, PALETTE.base)
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = PALETTE.glow
  ctx.font = font(120, 600, 'display')
  ctx.fillText(EXERCISES[analysis.exercise].name, middle, 215, WIDTH - 160)

  // The lit share of the dragon is the score.
  const ring = 900
  ctx.save()
  ctx.translate((WIDTH - ring) / 2, 250)
  drawDragon(ctx, prepareDragon(poses.ring(ring, ring)), { lit: (analysis.averageScore ?? 0) / 100 })
  ctx.restore()
  ctx.fillStyle = PALETTE.glow
  ctx.font = font(analysis.averageScore === 100 ? 250 : 350, 600, 'display')
  ctx.fillText(String(analysis.averageScore ?? '–'), middle, 855)
  ctx.fillStyle = PALETTE.ivory
  ctx.font = font(36)
  ctx.fillText(`Average, ${analysis.reps.length} ${analysis.reps.length === 1 ? 'rep' : 'reps'}`, middle, 930)

  const [main, ...others] = setInsights(analysis)
  if (main) {
    const [headline, measured] = main.tone === 'fix' ? splitCue(main.title) : [main.title, null]
    ctx.strokeStyle = PALETTE.gold
    ctx.lineWidth = 5
    ctx.strokeRect(90, 1240, WIDTH - 180, 250)
    ctx.lineWidth = 2
    ctx.strokeRect(78, 1228, WIDTH - 156, 274)
    ctx.fillStyle = PALETTE.glow
    ctx.font = font(96, 600, 'display')
    ctx.fillText(headline, middle, 1350, WIDTH - 240)
    ctx.fillStyle = PALETTE.ivory
    ctx.font = font(42)
    ctx.fillText(measured ?? main.detail, middle, 1430, WIDTH - 240)
  }
  others.slice(0, 1).forEach(({ title, detail }) => {
    ctx.fillStyle = PALETTE.label
    ctx.font = font(38, 600)
    ctx.fillText(`${title}. ${detail}.`, middle, 1590, WIDTH - 160)
  })
  ctx.fillStyle = PALETTE.gold
  ctx.font = font(66, 600, 'display')
  ctx.fillText('Dragon’s Club RepVision', middle, 1755)
  ctx.fillStyle = PALETTE.label
  ctx.font = font(28, 400)
  ctx.fillText('Educational estimate, not medical advice', middle, 1812)
}

/**
 * Supplies the clip picture at each output time. Decodes the file directly when the browser can,
 * and otherwise steps the page's video element, which is slower but plays anything the page plays.
 */
async function* pictures(
  track: InputVideoTrack | null, video: HTMLVideoElement, times: number[],
): AsyncGenerator<CanvasImageSource> {
  if (track) {
    const { CanvasSink } = await import('mediabunny')
    const longest = 1920
    const [w, h] = [video.videoWidth, video.videoHeight]
    const k = Math.min(1, longest / Math.max(w, h))
    const sink = new CanvasSink(track, { width: Math.round(w * k), height: Math.round(h * k), fit: 'fill', poolSize: 2 })
    const offset = await track.getFirstTimestamp()
    let latest: CanvasImageSource | null = null
    for await (const shot of sink.canvasesAtTimestamps(times.map((t) => t + Math.max(0, offset)))) {
      latest = shot?.canvas ?? latest
      yield latest ?? video
    }
    return
  }
  for (const t of times) {
    await seekTo(video, t)
    yield video
  }
}

export interface ReelInput {
  file: File
  video: HTMLVideoElement
  frames: PoseFrame[]
  analysis: Analysis
  signal: AbortSignal
  onProgress: (share: number) => void
}

export class ReelUnsupportedError extends Error {}

/** Renders the set as a 1080x1920 MP4 with the overlay, panel and an end card. Runs entirely on the device. */
export async function renderReel({ file, video, frames, analysis, signal, onProgress }: ReelInput): Promise<Blob> {
  const { ALL_FORMATS, BlobSource, BufferTarget, CanvasSource, getFirstEncodableVideoCodec, Input, Mp4OutputFormat, Output } =
    await import('mediabunny')
  const bitrate = 8_000_000
  // H.264 first: it is what Instagram, WhatsApp and phone galleries expect.
  const codec = typeof VideoEncoder === 'undefined'
    ? null
    : await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: WIDTH, height: HEIGHT, bitrate })
  if (!codec) throw new ReelUnsupportedError('No video encoder')
  // A canvas cannot ask for a font, so load every face it draws with first.
  await Promise.all([font(20, 400), font(20, 600), font(20, 700), font(20, 600, 'display')].map((f) => document.fonts.load(f)))

  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('Canvas is not available in this browser.')

  const [vw, vh] = [video.videoWidth, video.videoHeight]
  const layout = chooseLayout(vw, vh, cropToLifter(frames, analysis.reps, vw, vh))
  const { view } = layout

  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })
  const source = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 })
  output.addVideoTrack(source, { frameRate: FPS })
  try {
    let track: InputVideoTrack | null = null
    try {
      const candidate = await input.getPrimaryVideoTrack()
      track = candidate && (await candidate.canDecode()) ? candidate : null
    } catch {
      track = null
    }
    await output.start()
    const clipFrames = Math.max(1, Math.floor(video.duration * FPS))
    const cardFrames = END_CARD_SECONDS * FPS
    const times = Array.from({ length: clipFrames }, (_, i) => i / FPS)
    let i = 0
    for await (const picture of pictures(track, video, times)) {
      signal.throwIfAborted()
      const t = times[i]
      ctx.fillStyle = PALETTE.base
      ctx.fillRect(0, 0, WIDTH, HEIGHT)
      ctx.save()
      ctx.beginPath()
      ctx.rect(view.x, view.y, view.width, view.height)
      ctx.clip()
      ctx.drawImage(picture, view.originX, view.originY, (view.scale * vw) / vh, view.scale)
      ctx.restore()
      const moment = momentAt(frames, analysis, t)
      renderOverlay(ctx, view, frames, analysis, moment, false)
      renderPanel(ctx, layout.panel, analysis, moment, layout.kind)
      await source.add(i / FPS, 1 / FPS)
      i++
      if (i % 5 === 0) {
        onProgress(i / (clipFrames + cardFrames))
        await new Promise((resolve) => setTimeout(resolve)) // keeps the page responsive
      }
    }
    drawEndCard(ctx, analysis)
    for (let n = 0; n < cardFrames; n++) {
      signal.throwIfAborted()
      await source.add((clipFrames + n) / FPS, 1 / FPS)
    }
    await output.finalize()
    onProgress(1)
    return new Blob([output.target.buffer!], { type: 'video/mp4' })
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {})
    throw error
  } finally {
    input.dispose()
  }
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  // Give the browser time to start the save before releasing the memory.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
