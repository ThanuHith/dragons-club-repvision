// Optional: downloads the Heavy pose model (about 30 MB) from Google into public/models.
import { writeFile } from 'node:fs/promises'

const url =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task'
const res = await fetch(url)
if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`)
await writeFile(new URL('../public/models/pose_landmarker_heavy.task', import.meta.url), Buffer.from(await res.arrayBuffer()))
console.log('Heavy model saved. Restart the dev server or rebuild.')
