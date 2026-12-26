import { useEffect, useMemo, useRef, useState } from 'react'
import { BrandBar } from './components/BrandBar'
import { ExercisePicker } from './components/ExercisePicker'
import { Home } from './components/Home'
import { HeightInput } from './components/HeightInput'
import { PanelCanvas } from './components/PanelCanvas'
import { RepDetails } from './components/RepDetails'
import { Stage } from './components/Stage'
import { Summary } from './components/Summary'
import { Transport } from './components/Transport'
import { DISCLAIMER, downloadReport, scaleNote } from './export/pdfReport'
import { renderReel, ReelUnsupportedError, saveBlob } from './export/reelVideo'
import { RecognitionNote, type Recognised } from './components/RecognitionNote'
import type { Rep } from './hud/analyzer'
import { EXERCISES, type ExerciseId } from './hud/exerciseRules'
import { checkChoice, rankExercises, suggestExercises } from './hud/recognize'
import { useRepSession } from './session/useRepSession'
import { isModelInstalled, type ModelId } from './vision/poseEngine'

export default function App() {
  const [exercise, setExercise] = useState<ExerciseId>('squat')
  const [heightCm, setHeightCm] = useState<number | null>(null)
  const [model, setModel] = useState<ModelId>('full')
  const [heavyInstalled, setHeavyInstalled] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [exporting, setExporting] = useState<number | null>(null)
  /** False until the person chooses, so the first clip opens the exercise list. */
  const [picked, setPicked] = useState(false)
  const pickerRef = useRef<HTMLDialogElement>(null)
  const exportJob = useRef<AbortController | null>(null)
  /** What the clip turned out to show, when that is not what was chosen. */
  const [recognised, setRecognised] = useState<Recognised | null>(null)
  /** Set once the person has chosen after seeing the result. Their word is final for this clip. */
  const decided = useRef(false)
  /** Remounts the height field on Clear so nothing from the last person lingers. */
  const [sessionId, setSessionId] = useState(0)
  const {
    videoRef, hudRef, clip, status, error, progress, lowVisibility, analysis, calibration, keyframes, videoHeight, frames,
    load, start, cancel, clear: clearSession, reportUnplayable,
  } = useRepSession(exercise, heightCm, model, (tracked) => {
    if (decided.current) return
    const verdict = checkChoice(rankExercises(tracked), exercise)
    setRecognised(verdict.kind === 'match' ? null : { ...verdict, chosen: picked ? exercise : null })
    if (verdict.kind === 'other') setExercise(verdict.id)
  })

  useEffect(() => {
    void isModelInstalled('heavy').then(setHeavyInstalled)
  }, [])

  const rules = EXERCISES[exercise]
  const tracking = status === 'analyzing'
  const busy = status === 'loading-model' || tracking || status === 'capturing' || exporting !== null
  const scored = analysis !== null && (status === 'done' || status === 'capturing')

  useEffect(() => () => exportJob.current?.abort(), [])

  const suggestions = useMemo(
    () => (scored && analysis?.reps.length === 0 ? suggestExercises(frames, exercise) : []),
    [scored, analysis, frames, exercise],
  )

  const clear = () => {
    exportJob.current?.abort()
    clearSession()
    setHeightCm(null)
    setNotice(null)
    setRecognised(null)
    decided.current = false
    setSessionId((n) => n + 1)
  }

  const pick = (id: ExerciseId) => {
    setExercise(id)
    setPicked(true)
    setRecognised(null)
    if (scored) decided.current = true
  }

  const openClip = (file: File) => {
    setNotice(null)
    setRecognised(null)
    decided.current = false
    load(file)
    if (!picked && (!file.type || file.type.startsWith('video/'))) pickerRef.current?.showModal()
  }

  const playRep = (rep: Rep) => {
    const video = videoRef.current
    if (!video || busy) return
    video.currentTime = rep.start
    void video.play().catch(() => {})
    video.scrollIntoView({ block: 'center' })
  }

  const saveReport = async () => {
    if (!analysis) return
    setNotice(null)
    try {
      await downloadReport({
        analysis, calibration, keyframes, heightCm, videoHeight,
        createdAt: new Date(),
      })
    } catch (cause) {
      console.error(cause)
      setNotice('The PDF couldn’t be created. Try again.')
    }
  }

  const saveVideo = async () => {
    const video = videoRef.current
    if (!analysis || !clip || !video) return
    const job = new AbortController()
    exportJob.current = job
    video.pause()
    setNotice(null)
    setExporting(0)
    try {
      const blob = await renderReel({ file: clip.file, video, frames, analysis, signal: job.signal, onProgress: setExporting })
      saveBlob(blob, `repvision-${exercise}.mp4`)
      setNotice('Video saved to your downloads.')
    } catch (cause) {
      if (!job.signal.aborted) {
        console.error(cause)
        setNotice(
          cause instanceof ReelUnsupportedError
            ? 'This browser can’t create videos. Use an up-to-date Chrome, Edge or Safari.'
            : 'The video couldn’t be created. Try again with a shorter clip.',
        )
      }
    } finally {
      setExporting(null)
    }
  }

  const copyLog = async () => {
    if (!analysis) return
    const log = {
      exercise, view: analysis.view, tracking: analysis.tracking, sampleRate: analysis.sampleRate,
      reps: analysis.reps, ignored: analysis.ignored,
    }
    try {
      await navigator.clipboard.writeText(JSON.stringify(log, null, 2))
      setNotice('Angle log copied.')
    } catch {
      setNotice('This browser blocked copying.')
    }
  }

  return (
    <div className="min-h-screen">
      <BrandBar canClear={clip !== null} onClear={clear} />
      <ExercisePicker dialogRef={pickerRef} value={picked ? exercise : null} onChange={pick} />
      {!clip ? (
        <Home chosen={picked ? rules.name : null} error={error} onFile={openClip} onBrowse={() => pickerRef.current?.showModal()} />
      ) : (
      /* On phones both columns dissolve, so results can come straight after the clip. */
      <main className="mx-auto flex max-w-[1360px] flex-col lg:grid lg:min-h-[calc(100vh-4.1rem)] lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="contents min-w-0 lg:block lg:border-r lg:border-line">
          <div className="order-1">
            <div className="flex min-h-16 items-center gap-4 border-b border-line px-5 sm:px-8">
              <h1 className="gotisch text-[2.4rem] text-glow">{rules.name}</h1>
              <button type="button" className="ml-auto min-h-11 shrink-0 font-bold text-gold underline decoration-gold/40 underline-offset-4 hover:decoration-gold disabled:opacity-50" disabled={busy} onClick={() => pickerRef.current?.showModal()}>
                Change exercise
              </button>
            </div>
            {error && <p role="alert" className="bg-coral px-5 py-2.5 font-bold text-night sm:px-8">{error}</p>}
            {scored && recognised && <RecognitionNote found={recognised} disabled={busy} onSwitch={pick} />}
            <Stage
              clip={clip}
              status={status}
              progress={progress}
              lowVisibility={lowVisibility}
              videoRef={videoRef}
              hudRef={hudRef}
              onFile={openClip}
              onUnplayable={reportUnplayable}
            />
            {clip && !scored && (
              <div className="flex justify-center border-b border-line bg-night/60 px-5 py-4">
                {busy ? (
                  <button type="button" className="btn btn-quiet w-full sm:w-72" onClick={cancel}>Stop analysis</button>
                ) : (
                  <button type="button" className="btn btn-primary min-h-14 w-full text-xl sm:w-80" onClick={() => void start()}>Analyze set</button>
                )}
              </div>
            )}
            {scored && <Transport videoRef={videoRef} analysis={analysis} disabled={busy} />}
          </div>
          {scored && (
            <div className="order-3">
              <Summary
                analysis={analysis}
                scaleNote={scaleNote({ heightCm, calibration, videoHeight })}
                notice={notice}
                busy={busy}
                exporting={exporting}
                onVideo={() => void saveVideo()}
                onCancelVideo={() => exportJob.current?.abort()}
                onPdf={() => void saveReport()}
                onCopyLog={() => void copyLog()}
              />
              <RepDetails analysis={analysis} keyframes={keyframes} onPlayRep={playRep} suggestions={suggestions} onSwitch={pick} />
            </div>
          )}
        </div>

        <aside className="contents lg:block">
          {(tracking || scored) && (
            <div className={`${scored ? 'order-4' : 'order-2'} flex justify-center border-b border-line px-5 py-6`}>
              <PanelCanvas tracking={tracking} videoRef={videoRef} hudRef={hudRef} />
            </div>
          )}
          <div className="order-5 flex flex-col gap-7 px-5 py-6">
            <HeightInput key={sessionId} disabled={busy} onChange={setHeightCm} />
            <div>
              <label htmlFor="model" className="mb-1.5 block font-bold text-ivory">Tracking model</label>
              <select id="model" className="field" value={model} disabled={busy} onChange={(e) => setModel(e.target.value as ModelId)}>
                <option value="lite">Lite, for slower phones</option>
                <option value="full">Full, recommended</option>
                {heavyInstalled && <option value="heavy">Heavy, for desktops</option>}
              </select>
              {scored && (
                <button type="button" className="btn btn-quiet mt-2 w-full" disabled={busy} onClick={() => void start()}>Analyze again</button>
              )}
            </div>
            <section>
              <h2 className="gotisch text-3xl text-glow">How to film: {rules.name.toLowerCase()}</h2>
              <ul className="mt-2 space-y-2">
                {rules.checklist.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <svg viewBox="0 0 16 16" className="mt-1.5 h-3.5 w-3.5 shrink-0 fill-lacquer stroke-gold stroke-1" aria-hidden="true">
                      <path d="M1.5 2H7Q14.5 3 14.5 8Q14.5 13 7 14H1.5Z" />
                    </svg>
                    {item}
                  </li>
                ))}
              </ul>
              {rules.blindSpot && <p className="mt-3 border-l-2 border-line pl-3 text-sm">{rules.blindSpot}</p>}
            </section>
            <p className="text-sm text-quiet">{DISCLAIMER}</p>
          </div>
        </aside>
      </main>
      )}
    </div>
  )
}
