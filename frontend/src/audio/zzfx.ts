/**
 * ZzFX — Zuper Zmall Zound Zynth (Frank Force, MIT)
 * Vendored + lazy AudioContext for browsers' autoplay policy.
 * https://github.com/KilledByAPixel/ZzFX
 */

type ZzFxParams = (number | undefined)[]

let audioContext: AudioContext | null = null

function getCtx(): AudioContext {
  if (!audioContext) {
    audioContext = new AudioContext()
  }
  return audioContext
}

export async function resumeAudio(): Promise<void> {
  const ctx = getCtx()
  if (ctx.state === 'suspended') await ctx.resume()
}

export function getAudioContext(): AudioContext {
  return getCtx()
}

export const ZZFX = {
  volume: 0.95,
  sampleRate: 44100,

  play(...parameters: ZzFxParams) {
    return this.playSamples([this.buildSamples(...parameters)])
  },

  playSamples(sampleChannels: number[][], volumeScale = 1, rate = 1, pan = 0, loop = false) {
    const ctx = getCtx()
    const channelCount = sampleChannels.length
    const sampleLength = sampleChannels[0].length
    const buffer = ctx.createBuffer(channelCount, sampleLength, this.sampleRate)
    const source = ctx.createBufferSource()

    sampleChannels.forEach((c, i) => buffer.getChannelData(i).set(c))
    source.buffer = buffer
    source.playbackRate.value = rate
    source.loop = loop

    const gainNode = ctx.createGain()
    gainNode.gain.value = this.volume * volumeScale
    gainNode.connect(ctx.destination)

    const pannerNode = new StereoPannerNode(ctx, { pan })
    source.connect(pannerNode).connect(gainNode)
    source.start()
    return source
  },

  buildSamples(
    volume = 1,
    randomness = 0.05,
    frequency = 220,
    attack = 0,
    sustain = 0,
    release = 0.1,
    shape = 0,
    shapeCurve = 1,
    slide = 0,
    deltaSlide = 0,
    pitchJump = 0,
    pitchJumpTime = 0,
    repeatTime = 0,
    noise = 0,
    modulation = 0,
    bitCrush = 0,
    delay = 0,
    sustainVolume = 1,
    decay = 0,
    tremolo = 0,
    filter = 0,
  ) {
    const sampleRate = this.sampleRate
    const PI2 = Math.PI * 2
    const abs = Math.abs
    const sign = (v: number) => (v < 0 ? -1 : 1)
    let startSlide = (slide *= (500 * PI2) / sampleRate / sampleRate)
    let startFrequency = (frequency *=
      (1 + randomness * 2 * Math.random() - randomness) * PI2 / sampleRate)
    let modOffset = 0
    let repeat = 0
    let crush = 0
    let jump = 1
    const b: number[] = []
    let t = 0
    let i = 0
    let s = 0
    let f: number

    const quality = 2
    const w = (PI2 * abs(filter) * 2) / sampleRate
    const cos = Math.cos(w)
    const alpha = Math.sin(w) / 2 / quality
    const a0 = 1 + alpha
    const a1 = (-2 * cos) / a0
    const a2 = (1 - alpha) / a0
    const b0 = (1 + sign(filter) * cos) / 2 / a0
    const b1 = -(sign(filter) + cos) / a0
    const b2 = b0
    let x2 = 0
    let x1 = 0
    let y2 = 0
    let y1 = 0

    const minAttack = 9
    attack = attack * sampleRate || minAttack
    decay *= sampleRate
    sustain *= sampleRate
    release *= sampleRate
    delay *= sampleRate
    deltaSlide *= (500 * PI2) / sampleRate ** 3
    modulation *= PI2 / sampleRate
    pitchJump *= PI2 / sampleRate
    pitchJumpTime *= sampleRate
    repeatTime = (repeatTime * sampleRate) | 0
    volume *= this.volume

    const length = (attack + decay + sustain + release + delay) | 0
    for (; i < length; b[i++] = s * volume) {
      if (!(++crush % ((bitCrush * 100) | 0))) {
        s = shape
          ? shape > 1
            ? shape > 2
              ? shape > 3
                ? shape > 4
                  ? (t / PI2) % 1 < shapeCurve / 2
                    ? 1
                    : -1
                  : Math.sin(t ** 3)
                : Math.max(Math.min(Math.tan(t), 1), -1)
              : 1 - (((2 * t) / PI2) % 2 + 2) % 2
            : 1 - 4 * abs(Math.round(t / PI2) - t / PI2)
          : Math.sin(t)

        s =
          (repeatTime ? 1 - tremolo + tremolo * Math.sin((PI2 * i) / repeatTime) : 1) *
          (shape > 4 ? s : sign(s) * abs(s) ** shapeCurve) *
          (i < attack
            ? i / attack
            : i < attack + decay
              ? 1 - ((i - attack) / decay) * (1 - sustainVolume)
              : i < attack + decay + sustain
                ? sustainVolume
                : i < length - delay
                  ? ((length - i - delay) / release) * sustainVolume
                  : 0)

        s = delay
          ? s / 2 +
            (delay > i
              ? 0
              : (i < length - delay ? 1 : (length - i) / delay) * (b[i - delay | 0] / 2 / volume))
          : s

        if (filter) {
          s = y1 = b2 * x2 + b1 * (x2 = x1) + b0 * (x1 = s) - a2 * y2 - a1 * (y2 = y1)
        }
      }

      f = (frequency += slide += deltaSlide) * Math.cos(modulation * modOffset++)
      t += f + f * noise * Math.sin(i ** 5)

      if (jump && ++jump > pitchJumpTime) {
        frequency += pitchJump
        startFrequency += pitchJump
        jump = 0
      }

      if (repeatTime && !(++repeat % repeatTime)) {
        frequency = startFrequency
        slide = startSlide
        jump ||= 1
      }
    }

    return b
  },
}

export function zzfx(...parameters: ZzFxParams) {
  return ZZFX.play(...parameters)
}
