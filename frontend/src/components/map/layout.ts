export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

export function calloutBoxSize(title: string, subtitle: string | undefined, dense?: boolean) {
  const titleCyr = hasCyrillic(title)
  const subCyr = subtitle ? hasCyrillic(subtitle) : false
  const titleSize = 7
  const subSize = dense ? 5 : 6
  const titleScale = titleCyr ? 0.85 : 1
  const subScale = subCyr ? 0.78 : 1
  const titleDraw = titleSize * titleScale
  const subDraw = subSize * subScale
  const padX = 6
  const padY = 4
  const lineGap = 1
  const titleLine = titleDraw * 1.1
  const subLine = subDraw * 1.1
  const titleW = measureTextWidth(title, titleDraw)
  const subW = subtitle ? measureTextWidth(subtitle, subDraw) : 0
  const w = Math.ceil(Math.max(titleW, subW) * 1.08 + padX * 2 + 6)
  const contentH = subtitle ? titleLine + lineGap + subLine : titleLine
  const h = Math.ceil(contentH + padY * 2)
  return { w, h }
}

export type LayoutBox = { key: string; x: number; y: number; w: number; h: number }

export function separateBoxes(items: LayoutBox[], gap = 5): LayoutBox[] {
  const out = items.map((i) => ({ ...i }))
  for (let iter = 0; iter < 48; iter++) {
    let moved = false
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i]
        const b = out[j]
        const overlapX = (a.w + b.w) / 2 + gap - Math.abs(a.x - b.x)
        const overlapY = (a.h + b.h) / 2 + gap - Math.abs(a.y - b.y)
        if (overlapX <= 0 || overlapY <= 0) continue
        if (overlapX < overlapY) {
          const push = overlapX / 2 + 0.5
          const sx = a.x === b.x ? 1 : Math.sign(a.x - b.x)
          a.x += sx * push
          b.x -= sx * push
        } else {
          const push = overlapY / 2 + 0.5
          const sy = a.y === b.y ? -1 : Math.sign(a.y - b.y)
          a.y += sy * push
          b.y -= sy * push
        }
        a.x = clamp(a.x, a.w / 2 + 4, 636 - a.w / 2)
        a.y = clamp(a.y, a.h / 2 + 4, 400 - a.h / 2)
        b.x = clamp(b.x, b.w / 2 + 4, 636 - b.w / 2)
        b.y = clamp(b.y, b.h / 2 + 4, 400 - b.h / 2)
        moved = true
      }
    }
    if (!moved) break
  }
  return out
}

export function hasCyrillic(text: string) {
  return /[а-яА-ЯёЁ]/.test(text)
}

export const MAP_BODY_FONT = 'VT323, monospace'

let measureCanvasCtx: CanvasRenderingContext2D | null | undefined

export function measureTextWidth(text: string, fontSize: number, fontFamily = MAP_BODY_FONT) {
  if (typeof document === 'undefined') {
    return text.length * fontSize * (hasCyrillic(text) ? 0.78 : 0.52)
  }
  if (measureCanvasCtx === undefined) {
    measureCanvasCtx = document.createElement('canvas').getContext('2d')
  }
  if (!measureCanvasCtx) {
    return text.length * fontSize * (hasCyrillic(text) ? 0.78 : 0.52)
  }
  measureCanvasCtx.font = `${fontSize}px ${fontFamily}`
  return measureCanvasCtx.measureText(text).width
}

export const ZONE_KEYS = ['crater_flats', 'ridge', 'dark_side'] as const

export const ZONE_META: Record<string, { color: string; fill: string }> = {
  crater_flats: { color: '#c4b59a', fill: 'rgba(196, 181, 154, 0.32)' },
  ridge: { color: '#8aa0c0', fill: 'rgba(138, 160, 192, 0.34)' },
  dark_side: { color: '#6a78a8', fill: 'rgba(80, 95, 150, 0.38)' },
}

export function mapFontSizes(lang: 'en' | 'ru') {
  const ru = lang === 'ru'
  return {
    mapTitleFont: ru ? MAP_BODY_FONT : 'Press Start 2P, monospace',
    mapTitleSize: ru ? 8 : 7,
    mapLabelSize: ru ? 7 : 6,
    mapBodySize: ru ? 8 : 10,
    mapZoneRowSize: ru ? 7 : 9,
    mapObjectsSize: ru ? 7 : 9,
    mapBaseTitleSize: 8,
    mapBaseSubSize: ru ? 7 : 9,
  }
}
