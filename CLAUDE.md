# Dragon's Club RepVision — Project Rules

## Product & Privacy
- App name: **Dragon's Club RepVision** (zero login, zero backend, zero database, zero uploaded-video storage).
- All video decoding, pose tracking, rep scoring, and PDF generation run 100% client-side in the browser.
- Every uploaded video uses `URL.createObjectURL()` in memory and MUST call `URL.revokeObjectURL()` on reset, new upload, or unmount.
- No localStorage, sessionStorage, IndexedDB, cookies, or analytics.
- **Keep `@mediapipe/tasks-vision` pinned to exactly `0.10.35`.** The 1.x releases checked (1.5.0) send usage metrics to `odml.pa.googleapis.com`. Before any upgrade, search the new bundle for `odml.pa` and `/v1/log`.
- The runtime (`public/mediapipe`) and models (`public/models`) are served by this app. Never load them from a CDN.
- The production build carries a Content-Security-Policy (`vite.config.ts`) that blocks every outside connection. Do not loosen `connect-src`.

## Theme: Lacquer Dragon
- Dark lacquer red ground, gold lettering, ivory text. Fault orange and coral ONLY for form faults, warnings and errors.
- Tokens live in `src/index.css` (`night`, `panel`, `line`, `wine`, `lacquer`, `brass`, `gold`, `glow`, `shine`, `tint`, `ivory`, `label`, `quiet`, `fault`, `coral`) and are mirrored for canvas in `src/hud/palette.ts`. Tailwind's default palette is switched off on purpose.
- Two faces, self-hosted in `src/fonts`: RepVision Gotisch (class `gotisch`, canvas `font(size, 600, 'display')`) for names, headlines and big scores; RepVision Text for everything else. They are Grenze Gotisch and Grenze (OFL) with lining, tabular digits made the default, because a canvas cannot switch font features on.
- `src/art/dragon.ts` draws the dragon scale by scale. **Lit scales always mean something**: the score (results, end card, PDF) or progress (analysis). Never light them decoratively beside a number that disagrees.
- A filled dragon scale means a check passed, a hollow one means it did not, so colour is never the only signal.
- Home: the dragon circles the headline chasing a flaming pearl (`src/art/chase.ts`, `components/DragonRing.tsx`). Keep the ring round: the swim wave stays under about 3% of the radius. It speeds up when someone points at the main button or drags a file in.
- Motion: the home ring turns and the score ring fills. Both pause off screen and stop under `prefers-reduced-motion`.

## Tech Stack
- React + Vite + TypeScript + Tailwind CSS
- Pose estimation: `@mediapipe/tasks-vision` (`PoseLandmarker` in `VIDEO` mode, `numPoses: 1`)
- PDF export: `jspdf` (client-side download only)

## Architecture
- `src/vision/` pose engine, smoothing, height calibration, frame loop. No scoring here.
- `src/hud/exerciseRules.ts` all 18 exercises as data: signal, checks, weights, cues, live readings, gates, camera advice. Tune here only. **To add an exercise, add one entry here** (with its `looks`) plus a clean-rep pose in `tests/cleanReps.ts`; nothing else should need to know its name.
- `src/hud/quantities.ts` everything that can be measured on a body in one frame. Add new measurements here.
- `src/hud/analyzer.ts` pure function: pose frames in, reps out. Used live and for the final result.
- `src/hud/recognize.ts` works out which exercise a clip really shows, from each exercise's `looks` in `exerciseRules.ts`. If the choice is clearly wrong, the app switches to the right one and says so (`components/RecognitionNote.tsx`).
- `src/hud/live.ts` everything true at one moment (`momentAt`). Overlay, panel and exported video all draw from it.
- `src/art/dragon.ts` the dragon, for page, video and PDF. `src/hud/hudRenderer.ts` body overlay. `src/hud/telemetryPanel.ts` the panel. `src/hud/insights.ts` whole-set findings.
- `src/export/reelVideo.ts` 1080x1920 MP4 with overlay (WebCodecs through `mediabunny`, on-device). `src/hud/keyframes.ts` rep snapshots.
- `src/session/useRepSession.ts` clip lifecycle. `src/export/pdfReport.ts` report.
- Points are in frame-height units (x is multiplied by aspect ratio) so angles are true on any video shape.

## Accuracy Guardrails
- Gate landmarks by `visibility >= 0.65`.
- Smooth 2D landmarks with a One-Euro or EMA filter before computing angles/velocities.
- Pass strictly increasing `timestamp_ms` to `detectForVideo` (never duplicate or regress timestamps).
- Require minimum range-of-motion and rep duration so rack/setup adjustments do not count as reps.
- A criterion the camera could not see is left out of the score, never guessed.
- Include an educational-estimate disclaimer on UI and PDF reports (not medical/clinical diagnosis).
- Change thresholds only after inspecting logged angles from real clips ("Copy angle log" in the app).

- When hands or feet are fixed (pull-up, push-up, dip, squat, lunge, deadlift), measure body height against a steady contact point (`contactHeights`), never per-frame wrists or ankles. This also makes those lifts work from any angle.
- Lifts that go down first set `lowersFirst`. `rep.lift` and `rep.lower` always mean lifting and lowering, whatever the order.
- Gates tell look-alike exercises apart (squat/lunge, pull-up/pulldown). Recognition builds on them, so every exercise needs them.
- Recognition: never switch on a close call. The person's own choice wins between lookalikes (row/barbell row, curl/pushdown, press/pulldown, squat/lunge from the front, deadlift/Romanian deadlift), and always wins once they overrule a switch. `looks` ranges are wide because bad form is still the same exercise. Run `tests/recognize.test.ts` after any change: it tries every wrong pick on every clip.
- Never claim to detect a rounded back or knee cave: use `blindSpot` to say so.
- `tests/fixtures/` holds joint positions from openly licensed clips with hand-checked rep counts. Those counts must never change.
- The weight itself is not detected. Labels say "Hand", not "Dumbbell".
- cm and m/s need the user's height. Without it, show % of torso or a dash, never an assumed height.
- Final results use `smoothClip` (no lag). The live view uses the one-way filter.
- `BodyGuard` rejects upside-down and suddenly shrunken skeletons (but front-view push-ups and hinges are normal) and makes the tracker search again.

## Verification
- Run `npm run typecheck`, `npm test` and `npm run build` after each milestone. (Plain `npx tsc --noEmit` checks nothing here, because the root tsconfig only holds project references.)
