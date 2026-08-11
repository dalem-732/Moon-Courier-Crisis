import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type { GameState, Order, Rover } from '../types'
import { useI18n } from '../i18n/LanguageContext'
import moonSurface from '../assets/moon.webp'
import { zonePathFromPins } from '../zoneHull'
import { PixelMoonBackground } from './PixelMoonBackground'

export type CreateOrderPayload = {
  title: string
  weight: number
  reward: number
  urgency: number
  zone: string
  x: number
  y: number
}

type Props = {
  state: GameState
  selectedOrderId: number | null
  selectedRoverId: number | null
  /** Which selection the map arrow should follow when both are set. */
  selectionFocus?: 'order' | 'rover' | null
  editMode?: boolean
  onSelectOrder: (id: number) => void
  onSelectRover: (id: number) => void
  onMoveOrder?: (id: number, x: number, y: number) => void | Promise<void>
  onCreateOrder?: (payload: CreateOrderPayload) => void | Promise<void>
}

const BASE_X = 48
const BASE_Y = 338

const ZONE_META: Record<string, { color: string; fill: string }> = {
  crater_flats: { color: '#c4b59a', fill: 'rgba(196, 181, 154, 0.32)' },
  ridge: { color: '#8aa0c0', fill: 'rgba(138, 160, 192, 0.34)' },
  dark_side: { color: '#6a78a8', fill: 'rgba(80, 95, 150, 0.38)' },
}

export const ORDER_TEMPLATES: Omit<CreateOrderPayload, 'x' | 'y'>[] = [
  { title: 'Oxygen packs', weight: 15, reward: 60, urgency: 6, zone: 'crater_flats' },
  { title: 'Med kits', weight: 25, reward: 90, urgency: 5, zone: 'crater_flats' },
  { title: 'Solar cells', weight: 35, reward: 110, urgency: 8, zone: 'ridge' },
  { title: 'Drill cores', weight: 50, reward: 160, urgency: 10, zone: 'ridge' },
  { title: 'Dark-side beacons', weight: 45, reward: 220, urgency: 12, zone: 'dark_side' },
  { title: 'Habitat module', weight: 120, reward: 500, urgency: 20, zone: 'dark_side' },
]

const ZONE_KEYS = ['crater_flats', 'ridge', 'dark_side'] as const

/** Blue pixel triangle pointer — bobs above the selected map object. */
function PixelSelectArrow({ x, y }: { x: number; y: number }) {
  const blue = '#3a8cff'
  const hi = '#7ab4ff'
  const ink = '#0a1a40'
  return (
    <g transform={`translate(${x}, ${y})`} style={{ imageRendering: 'pixelated', pointerEvents: 'none' }}>
      <g>
        <animateTransform
          attributeName="transform"
          type="translate"
          values="0 0; 0 -4; 0 0"
          dur="0.7s"
          repeatCount="indefinite"
        />
        {/* Pointing down ▲ inverted → ▼ made of rects */}
        <rect x={-1} y={8} width={2} height={2} fill={ink} shapeRendering="crispEdges" />
        <rect x={-2} y={6} width={4} height={2} fill={ink} shapeRendering="crispEdges" />
        <rect x={-3} y={4} width={6} height={2} fill={ink} shapeRendering="crispEdges" />
        <rect x={-4} y={2} width={8} height={2} fill={ink} shapeRendering="crispEdges" />
        <rect x={-5} y={0} width={10} height={2} fill={ink} shapeRendering="crispEdges" />
        <rect x={-1} y={7} width={2} height={2} fill={blue} shapeRendering="crispEdges" />
        <rect x={-2} y={5} width={4} height={2} fill={blue} shapeRendering="crispEdges" />
        <rect x={-3} y={3} width={6} height={2} fill={blue} shapeRendering="crispEdges" />
        <rect x={-4} y={1} width={8} height={2} fill={blue} shapeRendering="crispEdges" />
        <rect x={-1} y={5} width={2} height={2} fill={hi} shapeRendering="crispEdges" />
        <rect x={-2} y={3} width={2} height={2} fill={hi} shapeRendering="crispEdges" />
      </g>
    </g>
  )
}

/** 16-bit pixel cargo rover (block sprites, no soft curves). */
function CargoRoverIcon({
  color,
  label,
  sublabel,
  scale = 1,
}: {
  color: string
  label?: string
  sublabel?: string
  scale?: number
}) {
  const outline = '#0a0c10'
  const body = '#3a4450'
  const bodyDark = '#252c34'
  const bodyLight = '#5a6674'
  const glass = '#7ec8d4'
  const glassHi = '#b8e8f0'
  const tire = '#1a1a1e'
  const tireHi = '#3a3a42'
  const bed = '#2a3038'
  const bedIn = '#181c22'
  const px = (x: number, y: number, w: number, h: number, fill: string) => (
    <rect x={x} y={y} width={w} height={h} fill={fill} shapeRendering="crispEdges" />
  )

  return (
    <g
      transform={scale !== 1 ? `scale(${scale})` : undefined}
      style={{ imageRendering: 'pixelated' }}
    >
      {/* Shadow strip */}
      <rect x={-16} y={10} width={34} height={2} fill="#000000" opacity={0.45} shapeRendering="crispEdges" />

      {/* Wheels — smaller pixel circles */}
      {(
        [
          [-11, 6],
          [0, 6],
          [11, 6],
        ] as const
      ).map(([cx, cy]) => (
        <g key={`${cx}-${cy}`}>
          {/* diameter ~10, stepped disc */}
          {px(cx - 3, cy - 5, 6, 1, tire)}
          {px(cx - 4, cy - 4, 8, 1, tire)}
          {px(cx - 5, cy - 3, 10, 6, tire)}
          {px(cx - 4, cy + 3, 8, 1, tire)}
          {px(cx - 3, cy + 4, 6, 1, tire)}
          {px(cx - 2, cy - 3, 4, 1, tireHi)}
          {px(cx - 3, cy - 2, 6, 4, tireHi)}
          {px(cx - 2, cy + 2, 4, 1, tireHi)}
          {px(cx - 1, cy - 1, 2, 2, color)}
          {px(cx, cy, 1, 1, bodyDark)}
        </g>
      ))}

      {/* Rocker / suspension */}
      {px(-15, 3, 32, 2, bodyDark)}
      {px(-12, 2, 4, 2, body)}
      {px(-2, 2, 3, 2, body)}
      {px(9, 2, 4, 2, body)}

      {/* Chassis rail */}
      {px(-16, -1, 34, 5, body)}
      {px(-16, -1, 34, 1, bodyLight)}
      {px(-16, 3, 34, 1, bodyDark)}
      {/* Outline chassis */}
      {px(-17, -2, 36, 1, outline)}
      {px(-17, 4, 36, 1, outline)}
      {px(-17, -1, 1, 5, outline)}
      {px(18, -1, 1, 5, outline)}

      {/* Cargo bed — oversized block */}
      {px(-16, -15, 22, 14, bed)}
      {px(-15, -14, 20, 12, bedIn)}
      {px(-16, -15, 22, 1, outline)}
      {px(-16, -2, 22, 1, outline)}
      {px(-16, -14, 1, 12, outline)}
      {px(5, -14, 1, 12, outline)}
      {/* Status stripe on bed rim */}
      {px(-15, -14, 20, 2, color)}

      {/* Cabin block */}
      {px(6, -11, 11, 10, bodyDark)}
      {px(6, -11, 11, 1, outline)}
      {px(6, -2, 11, 1, outline)}
      {px(6, -10, 1, 8, outline)}
      {px(16, -10, 1, 8, outline)}
      {/* Windshield pixels */}
      {px(8, -9, 7, 4, glass)}
      {px(8, -9, 7, 1, glassHi)}
      {px(8, -9, 1, 4, '#4a9aaa')}
      {/* Roof light */}
      {px(10, -12, 3, 1, color)}

      {/* Antenna mast + dish (pixel) */}
      {px(-14, -19, 2, 5, bodyLight)}
      {px(-16, -21, 6, 2, color)}
      {px(-15, -22, 4, 1, outline)}
      {px(-17, -20, 1, 1, outline)}
      {px(-10, -20, 1, 1, outline)}

      {label && (
        <text
          x={-5}
          y={sublabel ? -9.5 : -8}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#e8e0d0"
          fontSize="7"
          fontFamily={MAP_BODY_FONT}
          stroke="#000000"
          strokeWidth="1.5"
          paintOrder="stroke fill"
          strokeLinejoin="round"
        >
          {label}
        </text>
      )}
      {sublabel && (
        <text
          x={-5}
          y={-4.5}
          textAnchor="middle"
          dominantBaseline="central"
          fill={color}
          fontSize="5.5"
          fontFamily={MAP_BODY_FONT}
          stroke="#000000"
          strokeWidth="1.3"
          paintOrder="stroke fill"
          strokeLinejoin="round"
        >
          {sublabel}
        </text>
      )}
    </g>
  )
}

function roverDisplayPos(
  rover: Rover,
  atBaseIds: number[],
  deliveries: GameState['deliveries'],
  orders: Order[],
) {
  if (rover.status === 'en_route') {
    const delivery = deliveries.find((d) => d.rover_id === rover.id && d.status === 'en_route')
    const order = delivery ? orders.find((o) => o.id === delivery.order_id) : undefined
    if (order) {
      // Always show mid-route (even if DB still has old pin coords)
      return {
        x: (BASE_X + order.x) / 2,
        y: (BASE_Y + order.y) / 2,
      }
    }
    return { x: rover.x, y: rover.y }
  }
  if (!rover.at_base) {
    return { x: rover.x, y: rover.y }
  }
  const slot = Math.max(0, atBaseIds.indexOf(rover.id))
  // Vertical stack just above the base; keep fixed gap between rovers
  return {
    x: BASE_X,
    y: BASE_Y - 36 - slot * 36,
  }
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

function calloutBoxSize(title: string, subtitle: string | undefined, dense?: boolean) {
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

type LayoutBox = { key: string; x: number; y: number; w: number; h: number }

/** Push overlapping callout boxes apart until they clear (or iterations end). */
function separateBoxes(items: LayoutBox[], gap = 5): LayoutBox[] {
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

function hasCyrillic(text: string) {
  return /[а-яА-ЯёЁ]/.test(text)
}

const MAP_BODY_FONT = 'VT323, monospace'

let measureCanvasCtx: CanvasRenderingContext2D | null | undefined

/** Real glyph width — Cyrillic in VT323 is wider than Latin estimates. */
function measureTextWidth(text: string, fontSize: number, fontFamily = MAP_BODY_FONT) {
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

/** Map labels over bright regolith — black stroke then fill. */
function OutlinedMapText({
  x,
  y,
  children,
  fill,
  fontSize,
  fontFamily = MAP_BODY_FONT,
  textAnchor = 'start',
  dominantBaseline,
}: {
  x?: number
  y?: number
  children: string
  fill: string
  fontSize: number
  fontFamily?: string
  textAnchor?: 'start' | 'middle' | 'end'
  dominantBaseline?: 'auto' | 'central' | 'hanging' | 'middle'
}) {
  return (
    <text
      x={x}
      y={y}
      fill={fill}
      fontSize={fontSize}
      fontFamily={fontFamily}
      textAnchor={textAnchor}
      dominantBaseline={dominantBaseline}
      stroke="#000000"
      strokeWidth={Math.max(1.6, fontSize * 0.22)}
      paintOrder="stroke fill"
      strokeLinejoin="round"
    >
      {children}
    </text>
  )
}

/** Compact map callouts — same plaque/text size in EN and RU. */
function Callout({
  x,
  y,
  title,
  subtitle,
  accent,
  dense,
}: {
  x: number
  y: number
  title: string
  subtitle?: string
  accent: string
  /** Slightly tighter for rover pins */
  dense?: boolean
}) {
  const titleCyr = hasCyrillic(title)
  const subCyr = subtitle ? hasCyrillic(subtitle) : false
  // Shared sizes (matched to the compact RU look)
  const titleSize = dense ? 7 : 7
  const subSize = dense ? 5 : 6
  // Cyrillic glyphs read heavier — nudge down; Latin stays 1:1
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
  const safety = 1.08
  const w = Math.ceil(Math.max(titleW, subW) * safety + padX * 2 + 6)
  const contentH = subtitle ? titleLine + lineGap + subLine : titleLine
  const h = Math.ceil(contentH + padY * 2)
  const cx = clamp(x, w / 2 + 4, 636 - w / 2)
  const cy = clamp(y, h / 2 + 4, 400 - h / 2)
  const top = -h / 2 + padY
  const titleY = top + titleLine / 2
  const subY = top + titleLine + lineGap + subLine / 2

  return (
    <g transform={`translate(${cx}, ${cy})`}>
      <rect
        x={-w / 2 - 1}
        y={-h / 2 - 1}
        width={w + 2}
        height={h + 2}
        fill="none"
        stroke="#000000"
        strokeWidth={2}
      />
      <rect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        fill="#0c1018"
        stroke={accent}
        strokeWidth={2}
      />
      <rect x={-w / 2} y={-h / 2} width={3} height={h} fill={accent} />
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fill="#e8e0d0"
        fontSize={titleSize}
        fontFamily={MAP_BODY_FONT}
        transform={`translate(0 ${titleY}) scale(${titleScale})`}
      >
        {title}
      </text>
      {subtitle && (
        <text
          textAnchor="middle"
          dominantBaseline="central"
          fill={accent}
          fontSize={subSize}
          fontFamily={MAP_BODY_FONT}
          transform={`translate(0 ${subY}) scale(${subScale})`}
        >
          {subtitle}
        </text>
      )}
    </g>
  )
}

export function MoonMap({
  state,
  selectedOrderId,
  selectedRoverId,
  selectionFocus = null,
  editMode = false,
  onSelectOrder,
  onSelectRover,
  onMoveOrder,
  onCreateOrder,
}: Props) {
  const { t, lang, orderTitle, roverStatus, zoneName, difficulty } = useI18n()
  const svgRef = useRef<SVGSVGElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [posOverrides, setPosOverrides] = useState<Record<number, { x: number; y: number }>>({})
  const posOverridesRef = useRef(posOverrides)
  posOverridesRef.current = posOverrides
  const dragRef = useRef<{
    id: number
    startX: number
    startY: number
    origX: number
    origY: number
  } | null>(null)
  const [menu, setMenu] = useState<{
    clientX: number
    clientY: number
    mapX: number
    mapY: number
  } | null>(null)
  const [menuZone, setMenuZone] = useState<string>('crater_flats')
  const [menuTemplate, setMenuTemplate] = useState(0)

  // Press Start 2P has no Cyrillic — use VT323 at sizes matched to EN optical weight
  const mapTitleFont = lang === 'ru' ? MAP_BODY_FONT : 'Press Start 2P, monospace'
  const mapTitleSize = lang === 'ru' ? 8 : 7
  const mapLabelSize = lang === 'ru' ? 7 : 6
  const mapBodySize = lang === 'ru' ? 8 : 10
  const mapZoneRowSize = lang === 'ru' ? 7 : 9
  const mapObjectsSize = lang === 'ru' ? 7 : 9
  const mapBaseTitleSize = lang === 'ru' ? 8 : 8
  const mapBaseSubSize = lang === 'ru' ? 7 : 9

  const visibleOrders = state.orders
    .filter((o) => o.status === 'open' || o.status === 'in_transit')
    .map((o) => {
      const ov = posOverrides[o.id]
      return ov ? { ...o, x: ov.x, y: ov.y } : o
    })

  const atBaseIds = state.rovers
    .filter((r) => r.at_base && r.status !== 'en_route')
    .map((r) => r.id)

  const roverPositions = Object.fromEntries(
    state.rovers.map((r) => [
      r.id,
      roverDisplayPos(r, atBaseIds, state.deliveries, visibleOrders),
    ]),
  ) as Record<number, { x: number; y: number }>

  // Preferred callout centers, then separate so plaques never stack
  const layoutSeed: LayoutBox[] = []
  for (const order of visibleOrders) {
    const title = orderTitle(order.title)
    const zoneLabel = zoneName(order.zone)
    const impossible = order.weight > 80
    const subtitle = impossible
      ? `${t('tooHeavy')} ${zoneLabel}`
      : order.id === selectedOrderId
        ? `${order.weight} kg · ${zoneLabel}`
        : `${t('zonePrefix')} ${zoneLabel}`
    const { w, h } = calloutBoxSize(title, subtitle)
    layoutSeed.push({
      key: `o-${order.id}`,
      x: order.x,
      y: order.y - 40,
      w,
      h,
    })
  }
  const layout = Object.fromEntries(
    separateBoxes(layoutSeed).map((b) => [b.key, b]),
  ) as Record<string, LayoutBox>

  useEffect(() => {
    setPosOverrides({})
  }, [state.orders])

  useEffect(() => {
    if (!editMode) setMenu(null)
  }, [editMode])

  const clientToMap = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current
    if (!svg) return { x: 0, y: 0 }
    const pt = svg.createSVGPoint()
    pt.x = clientX
    pt.y = clientY
    const ctm = svg.getScreenCTM()
    if (!ctm) return { x: 0, y: 0 }
    const p = pt.matrixTransform(ctm.inverse())
    return { x: clamp(p.x, 16, 624), y: clamp(p.y, 24, 390) }
  }, [])

  const onPinPointerDown = (order: Order, e: ReactPointerEvent) => {
    if (!editMode || !e.ctrlKey) {
      if (order.status === 'open') onSelectOrder(order.id)
      return
    }
    e.preventDefault()
    e.stopPropagation()
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    dragRef.current = {
      id: order.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: order.x,
      origY: order.y,
    }
  }

  const onSvgPointerMove = (e: ReactPointerEvent) => {
    const drag = dragRef.current
    if (!drag) return
    const cur = clientToMap(e.clientX, e.clientY)
    const start = clientToMap(drag.startX, drag.startY)
    const x = clamp(drag.origX + (cur.x - start.x), 16, 624)
    const y = clamp(drag.origY + (cur.y - start.y), 24, 390)
    setPosOverrides((prev) => ({ ...prev, [drag.id]: { x, y } }))
  }

  const endDrag = async () => {
    const drag = dragRef.current
    if (!drag) return
    dragRef.current = null
    const pos = posOverridesRef.current[drag.id]
    if (pos && onMoveOrder) {
      await onMoveOrder(drag.id, pos.x, pos.y)
    }
  }

  const onSvgContextMenu = (e: ReactMouseEvent) => {
    if (!editMode) return
    e.preventDefault()
    const { x, y } = clientToMap(e.clientX, e.clientY)
    const rect = wrapRef.current?.getBoundingClientRect()
    setMenu({
      clientX: e.clientX - (rect?.left ?? 0),
      clientY: e.clientY - (rect?.top ?? 0),
      mapX: x,
      mapY: y,
    })
    setMenuTemplate(0)
    setMenuZone(ORDER_TEMPLATES[0].zone)
  }

  const submitCreate = async () => {
    if (!menu || !onCreateOrder) return
    const tpl = ORDER_TEMPLATES[menuTemplate] ?? ORDER_TEMPLATES[0]
    await onCreateOrder({
      ...tpl,
      zone: menuZone,
      x: menu.mapX,
      y: menu.mapY,
    })
    setMenu(null)
  }

  return (
    <div
      ref={wrapRef}
      className={`relative h-full min-h-[380px] w-full overflow-hidden ${editMode ? 'moon-map--edit' : ''}`}
    >
      <PixelMoonBackground src={moonSurface} />

      <svg
        ref={svgRef}
        viewBox="0 0 640 410"
        className="moon-map-svg relative z-[1] h-full w-full"
        role="img"
        aria-label="Lunar surface map"
        onPointerMove={onSvgPointerMove}
        onPointerUp={() => void endDrag()}
        onPointerLeave={() => void endDrag()}
        onContextMenu={onSvgContextMenu}
      >
        <defs>
          <marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
            <path d="M0,0.5 L6,3 L0,5.5 Z" fill="#000000" />
            <path d="M0.6,1.2 L5,3 L0.6,4.8 Z" fill="#6db8bf" />
          </marker>
          <filter id="map-ink" x="-25%" y="-25%" width="150%" height="150%" colorInterpolationFilters="sRGB">
            <feMorphology in="SourceAlpha" operator="dilate" radius="1.1" result="fat" />
            <feFlood floodColor="#000000" result="ink" />
            <feComposite in="ink" in2="fat" operator="in" result="outline" />
            <feMerge>
              <feMergeNode in="outline" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Zones auto-fit to pin groups */}
        {ZONE_KEYS.map((key) => {
          const pins = visibleOrders.filter((o) => o.zone === key).map((o) => ({ x: o.x, y: o.y }))
          const d = zonePathFromPins(pins, 44)
          if (!d) return null
          const z = ZONE_META[key]
          return (
            <path
              key={key}
              d={d}
              fill={z.fill}
              stroke={z.color}
              strokeWidth="2"
              strokeDasharray="5 3"
              pointerEvents="none"
            />
          )
        })}

        {/* Title + legend — left edge, outlined so they read on bright terrain */}
        <g transform="translate(4, 4)">
          {(() => {
            const title = t('lunarSurface')
            const legend = t('mapLegend')
            const titleW = measureTextWidth(title, mapTitleSize, mapTitleFont)
            const legendW = measureTextWidth(legend, mapBodySize)
            const panelW = Math.ceil(Math.max(titleW, legendW) + 14)
            const panelH = lang === 'ru' ? 28 : 32
            return (
              <>
                <rect
                  width={panelW}
                  height={panelH}
                  fill="#0c1018"
                  stroke="#3a4555"
                  strokeWidth="2"
                  filter="url(#map-ink)"
                />
                <OutlinedMapText
                  x={7}
                  y={lang === 'ru' ? 11 : 12}
                  fill="#e8e0d0"
                  fontSize={mapTitleSize}
                  fontFamily={mapTitleFont}
                >
                  {title}
                </OutlinedMapText>
                <OutlinedMapText
                  x={7}
                  y={lang === 'ru' ? 22 : 24}
                  fill="#c8c0b0"
                  fontSize={mapBodySize}
                >
                  {legend}
                </OutlinedMapText>
              </>
            )
          })()}
        </g>

        {/* Compact zones key — flush right so pin plaques don’t overlap */}
        <g>
          {(() => {
            const rows = (
              [
                ['crater_flats', 20],
                ['ridge', 30],
                ['dark_side', 40],
              ] as const
            ).map(([key, y]) => ({
              key,
              y,
              label: `${zoneName(key)} — ${difficulty(key)}`,
              color: ZONE_META[key].color,
            }))
            const rowW = Math.max(
              ...rows.map((r) => 22 + measureTextWidth(r.label, mapZoneRowSize)),
              8 + measureTextWidth(t('zones'), mapLabelSize, mapTitleFont),
            )
            const panelW = Math.ceil(rowW + 12)
            const panelH = lang === 'ru' ? 50 : 58
            const left = 640 - panelW - 6
            return (
              <g transform={`translate(${left}, 8)`}>
                <rect width={panelW} height={panelH} fill="#0c1018" stroke="#3a4555" strokeWidth="2" />
                <text
                  x="8"
                  y={lang === 'ru' ? 10 : 12}
                  fill="#8890a0"
                  fontSize={mapLabelSize}
                  fontFamily={mapTitleFont}
                >
                  {t('zones')}
                </text>
                {rows.map((r) => (
                  <g key={r.key}>
                    <rect
                      x="8"
                      y={r.y - (lang === 'ru' ? 3 : 4)}
                      width={lang === 'ru' ? 7 : 8}
                      height={lang === 'ru' ? 6 : 7}
                      fill={r.color}
                    />
                    <text
                      x="22"
                      y={r.y}
                      fill="#e8e0d0"
                      fontSize={mapZoneRowSize}
                      fontFamily={MAP_BODY_FONT}
                      dominantBaseline="central"
                    >
                      {r.label}
                    </text>
                  </g>
                ))}
              </g>
            )
          })()}
        </g>

        {state.deliveries.map((d) => {
          const order = visibleOrders.find((o) => o.id === d.order_id)
          if (!order) return null
          return (
            <g key={d.id} opacity={0.95}>
              <line
                x1={BASE_X}
                y1={BASE_Y}
                x2={order.x}
                y2={order.y}
                stroke="#000000"
                strokeWidth="3.5"
                strokeDasharray="5 4"
                strokeLinecap="butt"
              >
                <animate
                  attributeName="stroke-dashoffset"
                  from="18"
                  to="0"
                  dur="1s"
                  repeatCount="indefinite"
                />
              </line>
              <line
                x1={BASE_X}
                y1={BASE_Y}
                x2={order.x}
                y2={order.y}
                stroke="#6db8bf"
                strokeWidth="1.5"
                strokeDasharray="5 4"
                strokeLinecap="butt"
                markerEnd="url(#arrow)"
              >
                <animate
                  attributeName="stroke-dashoffset"
                  from="18"
                  to="0"
                  dur="1s"
                  repeatCount="indefinite"
                />
              </line>
            </g>
          )
        })}

        {/* Base — chunky pixel building */}
        <g
          transform={`translate(${BASE_X}, ${BASE_Y})`}
          style={{ imageRendering: 'pixelated' }}
          filter="url(#map-ink)"
        >
          <rect x="-22" y="-14" width="44" height="26" fill="#1a1c20" stroke="#f0c040" strokeWidth="2" />
          <rect x="-18" y="-10" width="36" height="8" fill="#2a3038" />
          <rect x="-18" y="0" width="10" height="8" fill="#3a4048" />
          <rect x="-4" y="0" width="10" height="8" fill="#3a4048" />
          <rect x="10" y="0" width="8" height="8" fill="#58d68d" />
          <rect x="-6" y="-22" width="4" height="10" fill="#f0c040" />
          <rect x="-8" y="-24" width="8" height="4" fill="#58d68d" />
        </g>
        {/* Base labels — right of building (clear of bottom legend) */}
        <g transform={`translate(${BASE_X + 28}, ${BASE_Y - 2})`}>
          <OutlinedMapText
            x={0}
            y={0}
            textAnchor="start"
            fill="#f0c040"
            fontSize={mapBaseTitleSize}
            fontFamily={mapTitleFont}
          >
            {t('base')}
          </OutlinedMapText>
          <OutlinedMapText
            x={0}
            y={11}
            textAnchor="start"
            fill="#d0c8b8"
            fontSize={mapBaseSubSize}
          >
            {t('rechargeHere')}
          </OutlinedMapText>
        </g>

        {visibleOrders.map((order: Order) => {
          const selected = order.id === selectedOrderId
          const impossible = order.weight > 80
          const zoneLabel = zoneName(order.zone)
          const accent = impossible ? '#c45c4a' : '#e8b84a'
          const calloutX = layout[`o-${order.id}`]?.x ?? order.x
          const calloutY = layout[`o-${order.id}`]?.y ?? order.y - 40
          return (
            <g
              key={order.id}
              style={{
                cursor: editMode ? 'grab' : order.status === 'open' ? 'pointer' : 'default',
              }}
              onPointerDown={(e) => onPinPointerDown(order, e)}
              onClick={(e) => {
                if (editMode && e.ctrlKey) return
                if (order.status === 'open') onSelectOrder(order.id)
              }}
            >
              <g transform={`translate(${order.x}, ${order.y})`} style={{ imageRendering: 'pixelated' }}>
                <path
                  d="M0,1 L-8,-8 V-19 Q-8,-21 -6,-21 H6 Q8,-21 8,-19 V-8 Z"
                  fill="#000000"
                />
                <path
                  d="M0,0 L-6.5,-7.5 V-17.5 Q-6.5,-19 -5,-19 H5 Q6.5,-19 6.5,-17.5 V-7.5 Z"
                  fill={impossible ? '#801818' : '#1a1208'}
                  stroke={accent}
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <rect
                  x="-2.5"
                  y="-15.5"
                  width="5"
                  height="5"
                  rx="1"
                  fill={accent}
                  stroke="#000000"
                  strokeWidth="1"
                />
              </g>
              <Callout
                x={calloutX}
                y={calloutY}
                title={orderTitle(order.title)}
                subtitle={
                  impossible
                    ? `${t('tooHeavy')} ${zoneLabel}`
                    : selected
                      ? `${order.weight} kg · ${zoneLabel}`
                      : `${t('zonePrefix')} ${zoneLabel}`
                }
                accent={accent}
              />
            </g>
          )
        })}

        {state.rovers.map((rover: Rover) => {
          const pos = roverPositions[rover.id]
          const color =
            rover.status === 'idle'
              ? '#6dbf8a'
              : rover.status === 'en_route'
                ? '#6db8bf'
                : rover.status === 'broken'
                  ? '#c45c4a'
                  : '#d4a017'
          const sublabel = rover.at_base ? t('atBase') : roverStatus(rover.status)
          return (
            <g
              key={rover.id}
              style={{ cursor: 'pointer' }}
              onClick={() => onSelectRover(rover.id)}
            >
              <g transform={`translate(${pos.x}, ${pos.y})`}>
                <CargoRoverIcon
                  color={color}
                  label={rover.name}
                  sublabel={sublabel}
                />
              </g>
            </g>
          )
        })}

        {(() => {
          const orderL = t('objectsOrder')
          const roverL = t('objectsRover')
          const baseL = t('objectsBase')
          const fs = mapObjectsSize
          const padX = 10
          const gap = lang === 'ru' ? 10 : 12
          const iconGap = 5
          const orderIcon = 8
          const roverIcon = 18
          const baseIcon = 12
          const orderW = orderIcon + iconGap + measureTextWidth(orderL, fs)
          const roverW = roverIcon + iconGap + measureTextWidth(roverL, fs)
          const baseW = baseIcon + iconGap + measureTextWidth(baseL, fs)
          const panelW = Math.ceil(padX * 2 + orderW + gap + roverW + gap + baseW)
          const panelH = lang === 'ru' ? 26 : 30
          let cursor = padX
          const orderX = cursor
          cursor += orderW + gap
          const roverX = cursor
          cursor += roverW + gap
          const baseX = cursor
          const midY = panelH / 2
          return (
            <g transform="translate(8, 352)">
              <rect
                width={panelW}
                height={panelH}
                fill="#0c1018"
                stroke="#3a4555"
                strokeWidth="2"
                filter="url(#map-ink)"
              />
              <path
                transform={`translate(${orderX + 4}, ${midY + 5})`}
                d="M0,0 L-3.5,-3.5 V-8 Q-3.5,-9 -2.5,-9 H2.5 Q3.5,-9 3.5,-8 V-3.5 Z"
                fill="#1a1208"
                stroke="#f0c040"
                strokeWidth="1"
                strokeLinejoin="round"
              />
              <OutlinedMapText
                x={orderX + orderIcon + iconGap}
                y={midY}
                fill="#cfc4b0"
                fontSize={fs}
                dominantBaseline="central"
              >
                {orderL}
              </OutlinedMapText>
              <g transform={`translate(${roverX + roverIcon / 2}, ${midY + 1})`}>
                <CargoRoverIcon color="#58d68d" scale={0.42} />
              </g>
              <OutlinedMapText
                x={roverX + roverIcon + iconGap}
                y={midY}
                fill="#cfc4b0"
                fontSize={fs}
                dominantBaseline="central"
              >
                {roverL}
              </OutlinedMapText>
              <rect
                x={baseX}
                y={midY - 4}
                width={baseIcon}
                height={8}
                fill="#1a1c20"
                stroke="#f0c040"
                strokeWidth="1"
              />
              <OutlinedMapText
                x={baseX + baseIcon + iconGap}
                y={midY}
                fill="#cfc4b0"
                fontSize={fs}
                dominantBaseline="central"
              >
                {baseL}
              </OutlinedMapText>
            </g>
          )
        })()}

        {/* Selection arrow last so it paints over rovers / pins / legend */}
        {(() => {
          const order = selectedOrderId
            ? visibleOrders.find((o) => o.id === selectedOrderId)
            : undefined
          const rover = selectedRoverId
            ? state.rovers.find((r) => r.id === selectedRoverId)
            : undefined

          const showRover =
            (selectionFocus === 'rover' && rover) ||
            (selectionFocus !== 'order' && !order && rover)
          const showOrder = !showRover && order

          if (showRover && rover) {
            const pos = roverPositions[rover.id]
            return (
              <PixelSelectArrow
                key={`sel-r-${rover.id}-${pos.x.toFixed(0)}-${pos.y.toFixed(0)}`}
                x={pos.x}
                y={pos.y - 34}
              />
            )
          }
          if (showOrder && order) {
            return (
              <PixelSelectArrow
                key={`sel-o-${order.id}-${order.x.toFixed(0)}-${order.y.toFixed(0)}`}
                x={order.x}
                y={order.y - 36}
              />
            )
          }
          return null
        })()}
      </svg>

      {editMode && (
        <div className="edit-mode-hint" aria-hidden>
          {t('editHint')}
        </div>
      )}

      {menu && editMode && (
        <div
          className="map-ctx-menu"
          style={{ left: menu.clientX, top: menu.clientY }}
          onClick={(e) => e.stopPropagation()}
        >
          <p className="map-ctx-menu__title">{t('createPin')}</p>
          <label className="map-ctx-menu__row">
            <span>{t('pinTemplate')}</span>
            <select
              value={menuTemplate}
              onChange={(e) => {
                const idx = Number(e.target.value)
                setMenuTemplate(idx)
                setMenuZone(ORDER_TEMPLATES[idx]?.zone ?? 'crater_flats')
              }}
            >
              {ORDER_TEMPLATES.map((tpl, i) => (
                <option key={tpl.title} value={i}>
                  {orderTitle(tpl.title)} · {tpl.weight}kg
                </option>
              ))}
            </select>
          </label>
          <label className="map-ctx-menu__row">
            <span>{t('zones')}</span>
            <select value={menuZone} onChange={(e) => setMenuZone(e.target.value)}>
              {ZONE_KEYS.map((key) => (
                <option key={key} value={key}>
                  {zoneName(key)} — {difficulty(key)}
                </option>
              ))}
            </select>
          </label>
          <div className="map-ctx-menu__actions">
            <button type="button" className="pixel-btn" onClick={() => setMenu(null)}>
              {t('cancel')}
            </button>
            <button type="button" className="pixel-btn pixel-btn-primary" onClick={() => void submitCreate()}>
              {t('create')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
