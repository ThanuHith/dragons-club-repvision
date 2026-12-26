# Dragon's Club RepVision

Upload a gym video and get every rep scored, with what to fix. Works for 18 common exercises.
Everything runs in the browser: no login, no server, and the video never leaves your device.

**Try it: https://dragonsclub.pages.dev/**

![The home page, with the club dragon and a Choose video button](docs/screenshots/home.png)

![A pull-up set analysed in RepVision, with a score, live measurements and the main fix](docs/screenshots/results.png)

| Exported video | On a phone |
| --- | --- |
| <img src="docs/screenshots/demo.gif" width="300" alt="Exported 9:16 video of a pull-up with the skeleton, measurements and score drawn on it"> | <img src="docs/screenshots/phone.png" width="300" alt="A pull-up set analysed on a phone screen"> |

## Exercises

| Push | Pull | Legs |
| --- | --- | --- |
| Bench press | Pull-up | Squat |
| Push-up | Lat pulldown | Deadlift |
| Shoulder press | Dumbbell row | Romanian deadlift |
| Lateral raise | Barbell row | Lunge |
| Tricep pushdown | Seated cable row | Hip thrust |
| Dips | Bicep curl | Leg extension |

![The exercise picker, grouped into push, pull and legs](docs/screenshots/exercises.png)

Picked the wrong one? If it finds no reps, the app suggests what the clip looks like.

Rep counts were checked on real footage for all except dips, barbell row, seated cable row, Romanian
deadlift and leg extension, which have only been tested with simulated movement. The lat pulldown was
checked on an animated demo only.

## What it shows

- Live panel: phase, rep scores, movement wave, speed in m/s, form checks and the main fix
- On the body: skeleton, numbered measurements, start-position ghost, reference line and hand path
- After the set: insights (repeated fault, speed loss, left/right balance), rep list with replay
- Exports: 9:16 MP4 with the overlay, PDF report, angle log

## How it works

1. MediaPipe's pose model finds 33 body points in each frame, inside the browser.
2. The points are smoothed, and joint angles, heights and speeds are measured.
3. The movement is split into reps, and each rep into lifting, holding and lowering.
4. The movement is compared with every exercise (`src/hud/recognize.ts`). If the wrong one was picked, the app
   switches to the right one, says so, and lets you overrule it. Close calls keep your choice.
5. Each rep is scored against that exercise's rules in `src/hud/exerciseRules.ts`.

Built with React, TypeScript, Vite, Tailwind CSS, MediaPipe Tasks Vision, Mediabunny and jsPDF.

## Run it

Needs Node 22 or newer.

```bash
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm test` | Rep counting, scoring, smoothing and calibration tests |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Production build in `dist/` |
| `npm run preview` | Serves the production build locally |
| `npm run model:heavy` | Optional: downloads the 30 MB Heavy model, which then appears in the app |

## Deploy

`dist/` is a plain static site.

By hand: run `npm run build`, then in Cloudflare choose Workers & Pages, Create application, Get started,
Drag and drop your files, and drop the `dist` folder. To update, open the project and choose Create a new
deployment.

From Git: build command `npm run build`, output folder `dist`.

The address used for link previews is the `og:image` line in `index.html`.

Cloudflare Pages rejects files over 25 MiB, so leave the Heavy model out there. Lite and Full are fine.

## Tune the scoring

All thresholds are in `src/hud/exerciseRules.ts`. Film at least three clips per exercise (clean tempo,
fast lowering, deliberate cheating), press **Copy angle log** on each, and adjust from those numbers.

## Good to know

- Scores are educational estimates from one camera, not medical advice.
- `@mediapipe/tasks-vision` is pinned to 0.10.35 because newer releases send usage metrics to Google. See `CLAUDE.md`.
- A skeleton has no spine, so a rounded back can't be detected.

## Publishing

Every push to `main` is built by Cloudflare (`npm run build`, output folder `dist`) and published at https://dragonsclub.pages.dev. The same push also updates the older workers.dev address through `wrangler.jsonc`.

## Credits

- Pose models in `public/models`: Google MediaPipe Pose Landmarker, Apache 2.0.
- Typefaces: Grenze and Grenze Gotisch by Omnibus-Type, SIL Open Font License, with tabular digits made the default (`src/fonts`).
- The dragon is original artwork, drawn in code (`src/art/dragon.ts`).
- Screenshots: pull-up clip (AI-generated) from
  [JonatanRaverta/exercise-tiny-dataset](https://github.com/JonatanRaverta/exercise-tiny-dataset) (CC0).
- `tests/fixtures` holds joint positions only, no pictures. The source clip and its licence are named in each file.
