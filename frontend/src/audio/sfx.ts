import { getAudioContext, resumeAudio, zzfx, ZZFX } from './zzfx'

/** Procedural 16-bit blips via ZzFX (no audio asset files). */

export type SfxName =
  | 'ui'
  | 'select'
  | 'send'
  | 'tick'
  | 'charge'
  | 'ok'
  | 'fail'
  | 'expire'
  | 'error'
  | 'start'
  | 'win'
  | 'lose'

type Patch = (number | undefined)[]

const PATCHES: Record<SfxName, Patch> = {
  ui: [1, undefined, 480, 0.01, 0.02, 0.04, undefined, 1.6, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, 0.08],
  select: [1, undefined, 660, 0.01, 0.04, 0.08, 1, 1.8, undefined, undefined, 120, 0.05, undefined, undefined, undefined, undefined, 0.04],
  send: [1.2, undefined, 180, 0.02, 0.12, 0.28, 1, 1.4, -4, undefined, undefined, undefined, undefined, 0.3, undefined, 0.1, 0.08],
  tick: [1, undefined, 220, undefined, 0.02, 0.06, 1, 1.2, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, 0.15],
  charge: [1.1, undefined, 320, 0.02, 0.18, 0.25, 1, 0.6, undefined, 4, undefined, 0.08, undefined, undefined, undefined, 0.1, 0.06],
  ok: [1.2, undefined, 520, 0.02, 0.12, 0.22, 1, 1.4, undefined, undefined, 200, 0.08, undefined, undefined, undefined, undefined, 0.04],
  fail: [1.2, undefined, 140, 0.04, 0.18, 0.35, 4, 1.6, -8, undefined, undefined, undefined, undefined, 0.4, undefined, 0.15],
  expire: [1.1, undefined, 260, 0.03, 0.08, 0.2, 2, 2.2, -12, undefined, undefined, undefined, undefined, undefined, undefined, 0.1],
  error: [1.1, undefined, 90, 0.02, 0.06, 0.18, 4, 2, undefined, undefined, undefined, undefined, undefined, 1],
  start: [1.3, undefined, 400, 0.02, 0.2, 0.35, 1, 1.2, undefined, undefined, 150, 0.1, undefined, undefined, undefined, 0.08, 0.05],
  win: [1.3, undefined, 523, 0.05, 0.25, 0.4, 1, 1.1, undefined, undefined, 200, 0.12, undefined, undefined, undefined, undefined, 0.04],
  lose: [1.2, undefined, 180, 0.08, 0.35, 0.55, 2, 1.4, -10, undefined, undefined, undefined, undefined, 0.2, undefined, 0.12],
}

let muted = false
let engineWanted = false
let engineSource: AudioBufferSourceNode | null = null
let engineGain: GainNode | null = null
let engineBuffer: AudioBuffer | null = null
let bgmWanted: 'off' | 'play' | 'end' = 'off'
let bgmSource: AudioBufferSourceNode | null = null
let bgmGain: GainNode | null = null
let bgmPlaying: 'play' | 'end' | null = null
let bgmPlayBuffer: AudioBuffer | null = null
let bgmEndBuffer: AudioBuffer | null = null

try {
  muted = localStorage.getItem('mcc-sfx-muted') === '1'
} catch {
  /* ignore */
}

export function unlockAudio(): void {
  void resumeAudio()
}

export function isMuted(): boolean {
  return muted
}

export function setMuted(next: boolean): void {
  muted = next
  try {
    localStorage.setItem('mcc-sfx-muted', next ? '1' : '0')
  } catch {
    /* ignore */
  }
  if (muted) {
    stopEngine(true)
    stopBgm(true)
  } else {
    if (bgmWanted !== 'off') startBgm(bgmWanted)
    if (engineWanted) startEngine()
  }
}

export function toggleMute(): boolean {
  setMuted(!muted)
  unlockAudio()
  if (!muted) play('ui')
  return muted
}

export function play(name: SfxName): void {
  if (muted) return
  unlockAudio()
  const patch = PATCHES[name]
  if (!patch) return
  try {
    zzfx(...patch)
  } catch {
    /* AudioContext may still be blocked */
  }
}

/** Map backend event kinds → sfx after a tick / action refresh. */
export function playForEventKinds(kinds: string[]): void {
  const set = new Set(kinds)
  if (set.has('victory')) {
    play('win')
    return
  }
  if (set.has('game_over')) {
    play('lose')
    return
  }
  if (set.has('delivery_ok')) play('ok')
  if (set.has('delivery_failed')) play('fail')
  if (set.has('order_expired')) play('expire')
}

/** Seamless console-style truck hum: pulsing low drone, little grit. */
function getEngineBuffer(): AudioBuffer {
  if (engineBuffer) return engineBuffer
  const sr = ZZFX.sampleRate
  // 1/6 s loop → ~6 Hz chop (classic chug)
  const seconds = 1 / 6
  const n = Math.floor(sr * seconds)
  const data = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const phase = i / n
    // Soft square-ish pulse envelope (on/off chug)
    const gate = 0.35 + 0.65 * Math.max(0, Math.sin(phase * Math.PI * 2))
    // Detuned square/saw stack = chiptune engine
    const f1 = 55
    const f2 = 82.5
    const sq1 = Math.sin(2 * Math.PI * f1 * t) > 0 ? 0.55 : -0.55
    const sq2 = Math.sin(2 * Math.PI * f2 * t) > 0 ? 0.28 : -0.28
    const buzz = Math.sin(2 * Math.PI * f1 * 2 * t) * 0.12
    // Mild bitcrush feel without white noise hiss
    const crushed = Math.round((sq1 + sq2 + buzz) * 6) / 6
    data[i] = crushed * gate * 0.48
  }
  const ctx = getAudioContext()
  engineBuffer = ctx.createBuffer(1, n, sr)
  engineBuffer.copyToChannel(data, 0)
  return engineBuffer
}

function stopEngine(keepWanted = false): void {
  if (!keepWanted) engineWanted = false
  try {
    engineSource?.stop()
  } catch {
    /* already stopped */
  }
  try {
    engineGain?.disconnect()
  } catch {
    /* ignore */
  }
  engineSource = null
  engineGain = null
}

function startEngine(): void {
  if (muted || engineSource) return
  unlockAudio()
  try {
    const ctx = getAudioContext()
    const source = ctx.createBufferSource()
    source.buffer = getEngineBuffer()
    source.loop = true
    const gain = ctx.createGain()
    gain.gain.value = ZZFX.volume * 0.55
    source.connect(gain)
    gain.connect(ctx.destination)
    source.start()
    engineSource = source
    engineGain = gain
  } catch {
    engineSource = null
    engineGain = null
  }
}

/** Keep bulldozer rumble on while any rover is en route. */
export function setRoverEngine(active: boolean): void {
  engineWanted = active
  if (!active) {
    stopEngine()
    return
  }
  if (!muted) startEngine()
}

function square(t: number, hz: number): number {
  return Math.sin(2 * Math.PI * hz * t) > 0 ? 1 : -1
}

function tri(t: number, hz: number): number {
  const p = (t * hz) % 1
  return p < 0.5 ? p * 4 - 1 : 3 - p * 4
}

/** Soft lunar chiptune loop — bass + arpeggio, ~8 bars @ 96 BPM. */
function getPlayBgmBuffer(): AudioBuffer {
  if (bgmPlayBuffer) return bgmPlayBuffer
  const sr = ZZFX.sampleRate
  const bpm = 96
  const beat = 60 / bpm
  const steps = 32 // 8 bars of 4/4 in 8th notes
  const stepDur = beat / 2
  const n = Math.floor(sr * stepDur * steps)
  const data = new Float32Array(n)

  // A minor-ish spacey palette (Hz)
  const bassPat = [
    110, 110, 0, 110, 82.41, 82.41, 0, 82.41, 98, 98, 0, 98, 73.42, 73.42, 0, 73.42, 110, 110, 0, 110,
    82.41, 82.41, 0, 82.41, 98, 87.31, 82.41, 73.42, 65.41, 65.41, 0, 65.41,
  ]
  const leadPat = [
    220, 261.63, 329.63, 261.63, 246.94, 220, 196, 220, 246.94, 293.66, 349.23, 293.66, 261.63, 220,
    196, 174.61, 220, 0, 329.63, 0, 261.63, 246.94, 220, 0, 196, 220, 246.94, 261.63, 293.66, 261.63,
    220, 0,
  ]

  for (let i = 0; i < n; i++) {
    const t = i / sr
    const step = Math.min(steps - 1, Math.floor(t / stepDur))
    const local = t - step * stepDur
    const env = Math.min(1, local / 0.012) * Math.max(0, 1 - local / (stepDur * 0.92))

    let s = 0
    const b = bassPat[step]
    if (b > 0) {
      s += square(t, b) * 0.14 * env
      s += square(t, b * 0.5) * 0.08 * env
    }
    const l = leadPat[step]
    if (l > 0) {
      s += tri(t, l) * 0.11 * env
      s += tri(t, l * 2) * 0.04 * env
    }
    // Soft pulse pad every other bar root
    const padHz = step < 16 ? 55 : 49
    s += Math.sin(2 * Math.PI * padHz * t) * 0.05

    data[i] = Math.max(-1, Math.min(1, s * 0.9))
  }

  const ctx = getAudioContext()
  bgmPlayBuffer = ctx.createBuffer(1, n, sr)
  bgmPlayBuffer.copyToChannel(data, 0)
  return bgmPlayBuffer
}

/** Slow melancholic end theme — sparse minor descending line + pad. */
function getEndBgmBuffer(): AudioBuffer {
  if (bgmEndBuffer) return bgmEndBuffer
  const sr = ZZFX.sampleRate
  const bpm = 58
  const beat = 60 / bpm
  // 8 bars of half notes
  const steps = 16
  const stepDur = beat * 2
  const n = Math.floor(sr * stepDur * steps)
  const data = new Float32Array(n)

  // Descending A minor / hollow lunar cadence
  const leadPat = [
    220.0, 196.0, 174.61, 164.81, 146.83, 130.81, 146.83, 164.81, 174.61, 146.83, 130.81, 110.0, 98.0,
    87.31, 82.41, 73.42,
  ]
  const bassPat = [
    55.0, 55.0, 49.0, 49.0, 43.65, 43.65, 36.71, 36.71, 41.2, 41.2, 36.71, 36.71, 32.7, 32.7, 27.5,
    27.5,
  ]

  for (let i = 0; i < n; i++) {
    const t = i / sr
    const step = Math.min(steps - 1, Math.floor(t / stepDur))
    const local = t - step * stepDur
    // Long soft swell
    const attack = Math.min(1, local / 0.18)
    const release = Math.max(0, 1 - Math.max(0, local - stepDur * 0.55) / (stepDur * 0.45))
    const env = attack * release

    let s = 0
    const l = leadPat[step]
    s += Math.sin(2 * Math.PI * l * t) * 0.22 * env
    s += Math.sin(2 * Math.PI * (l * 2) * t) * 0.08 * env
    s += tri(t, l) * 0.06 * env

    const b = bassPat[step]
    s += Math.sin(2 * Math.PI * b * t) * 0.2
    s += Math.sin(2 * Math.PI * (b * 1.5) * t) * 0.05

    // Gentle high echo, quieter
    if (step % 2 === 1) {
      s += Math.sin(2 * Math.PI * (l * 3) * t) * 0.04 * env
    }

    data[i] = Math.max(-1, Math.min(1, s))
  }

  const ctx = getAudioContext()
  bgmEndBuffer = ctx.createBuffer(1, n, sr)
  bgmEndBuffer.copyToChannel(data, 0)
  return bgmEndBuffer
}

function stopBgm(keepWanted = false): void {
  if (!keepWanted) bgmWanted = 'off'
  try {
    bgmSource?.stop()
  } catch {
    /* already stopped */
  }
  try {
    bgmGain?.disconnect()
  } catch {
    /* ignore */
  }
  bgmSource = null
  bgmGain = null
  bgmPlaying = null
}

function startBgm(mode: 'play' | 'end'): void {
  if (muted) return
  if (bgmSource && bgmPlaying === mode) return
  if (bgmSource) stopBgm(true)
  unlockAudio()
  try {
    const ctx = getAudioContext()
    const source = ctx.createBufferSource()
    source.buffer = mode === 'end' ? getEndBgmBuffer() : getPlayBgmBuffer()
    source.loop = true
    const gain = ctx.createGain()
    gain.gain.value = ZZFX.volume * (mode === 'end' ? 0.85 : 0.28)
    source.connect(gain)
    gain.connect(ctx.destination)
    source.start()
    bgmSource = source
    bgmGain = gain
    bgmPlaying = mode
  } catch {
    bgmSource = null
    bgmGain = null
    bgmPlaying = null
  }
}

/** Ambient track: `play` during shift, `end` after win/lose, `off` on title. */
export function setBgm(mode: boolean | 'off' | 'play' | 'end'): void {
  const next: 'off' | 'play' | 'end' =
    mode === true ? 'play' : mode === false ? 'off' : mode
  bgmWanted = next
  if (next === 'off') {
    stopBgm()
    return
  }
  if (!muted) startBgm(next)
}
