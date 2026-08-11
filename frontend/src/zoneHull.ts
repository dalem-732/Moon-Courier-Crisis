export type Pt = { x: number; y: number }

/** Monotone-chain convex hull (CCW). */
export function convexHull(points: Pt[]): Pt[] {
  const pts = points
    .map((p) => ({ x: p.x, y: p.y }))
    .sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x))
  if (pts.length <= 1) return pts

  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

  const lower: Pt[] = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop()
    }
    lower.push(p)
  }

  const upper: Pt[] = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop()
    }
    upper.push(p)
  }

  lower.pop()
  upper.pop()
  return lower.concat(upper)
}

function dist(a: Pt, b: Pt): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  return Math.hypot(dx, dy)
}

/** Convex polygon → SVG path with quadratic-rounded corners. */
export function roundedPolygonPath(points: Pt[], radius: number): string {
  const n = points.length
  if (n === 0) return ''
  if (n === 1) {
    const { x, y } = points[0]
    const r = Math.max(1, radius)
    return `M ${x - r} ${y} A ${r} ${r} 0 1 0 ${x + r} ${y} A ${r} ${r} 0 1 0 ${x - r} ${y}`
  }
  if (n === 2) {
    const [a, b] = points
    const r = Math.max(1, radius)
    return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`
      + ` A ${r} ${r} 0 0 1 ${a.x.toFixed(1)} ${a.y.toFixed(1)} Z`
  }

  const parts: string[] = []
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n]
    const curr = points[i]
    const next = points[(i + 1) % n]
    const dPrev = dist(curr, prev)
    const dNext = dist(curr, next)
    const r = Math.min(radius, dPrev / 2, dNext / 2)

    const enter: Pt = {
      x: curr.x + ((prev.x - curr.x) / dPrev) * r,
      y: curr.y + ((prev.y - curr.y) / dPrev) * r,
    }
    const leave: Pt = {
      x: curr.x + ((next.x - curr.x) / dNext) * r,
      y: curr.y + ((next.y - curr.y) / dNext) * r,
    }

    if (i === 0) {
      parts.push(`M ${enter.x.toFixed(1)} ${enter.y.toFixed(1)}`)
    } else {
      parts.push(`L ${enter.x.toFixed(1)} ${enter.y.toFixed(1)}`)
    }
    parts.push(`Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${leave.x.toFixed(1)} ${leave.y.toFixed(1)}`)
  }
  parts.push('Z')
  return parts.join(' ')
}

/** Expand each pin into a padded box, then take convex hull → rounded SVG path. */
export function zonePathFromPins(pins: Pt[], pad = 42, cornerRadius = 52): string | null {
  if (pins.length === 0) return null

  const offsets: [number, number][] = [
    [-pad, -pad],
    [pad, -pad],
    [pad, pad],
    [-pad, pad],
    [-pad, 0],
    [pad, 0],
    [0, -pad],
    [0, pad],
  ]
  const cloud: Pt[] = []
  for (const p of pins) {
    for (const [dx, dy] of offsets) {
      cloud.push({
        x: Math.max(8, Math.min(632, p.x + dx)),
        y: Math.max(8, Math.min(400, p.y + dy)),
      })
    }
  }

  const hull = convexHull(cloud)
  if (hull.length === 0) return null
  return roundedPolygonPath(hull, cornerRadius)
}
