// Copies the MediaPipe runtime out of node_modules so the app serves it itself (no CDN).
import { cp, mkdir } from 'node:fs/promises'

const from = new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url)
const to = new URL('../public/mediapipe/', import.meta.url)
const files = ['vision_wasm_internal', 'vision_wasm_nosimd_internal'].flatMap((n) => [`${n}.js`, `${n}.wasm`])

await mkdir(to, { recursive: true })
await Promise.all(files.map((f) => cp(new URL(f, from), new URL(f, to))))
