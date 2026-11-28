import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type { CreateOrderPayload, GameState, Order, Point, Rover } from '../types'
import { useI18n } from '../i18n/LanguageContext'
import moonSurface from '../assets/moon.webp'
import { zonePathFromPins } from '../zoneHull'
import { PixelMoonBackground } from './PixelMoonBackground'
import { CreatePinMenu } from './map/CreatePinMenu'
import {
  ZONE_KEYS,
  ZONE_META,
  calloutBoxSize,
  clamp,
  mapFontSizes,
  separateBoxes,
  type LayoutBox,
} from './map/layout'
import { MapTitlePanel, ObjectsLegend, ZoneKeyPanel } from './map/MapLegend'
import { CargoRoverIcon, PixelSelectArrow } from './map/MapSprites'
import { Callout, OutlinedMapText } from './map/MapText'

type Props = {
  state: GameState
  selectedOrderId: number | null
  selectedRoverId: number | null
  selectionFocus?: 'order' | 'rover' | null
  editMode?: boolean
  onSelectOrder: (id: number) => void
  onSelectRover: (id: number) => void
  onMoveOrder?: (id: number, x: number, y: number) => void | Promise<void>
  onCreateOrder?: (payload: CreateOrderPayload) => void | Promise<void>
}

function roverDisplayPos(
  rover: Rover,
  base: Point,
  atBaseIds: number[],
  deliveries: GameState['deliveries'],
  orders: Order[],
): Point {
  if (rover.status === 'en_route') {
    const delivery = deliveries.find((d) => d.rover_id === rover.id && d.status === 'en_route')
    const order = delivery ? orders.find((o) => o.id === delivery.order_id) : undefined
    if (order) {
      return {
        x: (base.x + order.x) / 2,
        y: (base.y + order.y) / 2,
      }
    }
    return { x: rover.x, y: rover.y }
  }
  if (!rover.at_base) {
    return { x: rover.x, y: rover.y }
  }
  const slot = Math.max(0, atBaseIds.indexOf(rover.id))
  return {
    x: base.x,
    y: base.y - 36 - slot * 36,
  }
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
  const { t, lang, orderTitle, roverStatus, zoneName } = useI18n()
  const svgRef = useRef<SVGSVGElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [posOverrides, setPosOverrides] = useState<Record<number, Point>>({})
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

  const { mapTitleFont, mapBaseTitleSize, mapBaseSubSize } = mapFontSizes(lang)
  const { base, map: bounds } = state
  const maxCapacity = state.rovers.reduce((m, r) => Math.max(m, r.capacity), 0)
  const isImpossible = (order: Order) => order.weight > maxCapacity

  const visibleOrders = state.orders
    .filter((o) => o.status === 'open' || o.status === 'in_transit')
    .map((o) => {
      const ov = posOverrides[o.id]
      return ov ? { ...o, x: ov.x, y: ov.y } : o
    })

  const atBaseIds = state.rovers
    .filter((r) => r.at_base && r.status !== 'en_route')
    .map((r) => r.id)

  const roverPositions: Record<number, Point> = Object.fromEntries(
    state.rovers.map((r) => [
      r.id,
      roverDisplayPos(r, base, atBaseIds, state.deliveries, visibleOrders),
    ]),
  )

  const layoutSeed: LayoutBox[] = []
  for (const order of visibleOrders) {
    const title = orderTitle(order.title)
    const zoneLabel = zoneName(order.zone)
    const subtitle = isImpossible(order)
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
  const layout: Record<string, LayoutBox> = Object.fromEntries(
    separateBoxes(layoutSeed).map((b) => [b.key, b]),
  )

  useEffect(() => {
    setPosOverrides({})
  }, [state.orders])

  useEffect(() => {
    if (!editMode) setMenu(null)
  }, [editMode])

  const clientToMap = useCallback(
    (clientX: number, clientY: number): Point => {
      const svg = svgRef.current
      if (!svg) return { x: bounds.min_x, y: bounds.min_y }
      const pt = svg.createSVGPoint()
      pt.x = clientX
      pt.y = clientY
      const ctm = svg.getScreenCTM()
      if (!ctm) return { x: bounds.min_x, y: bounds.min_y }
      const p = pt.matrixTransform(ctm.inverse())
      return {
        x: clamp(p.x, bounds.min_x, bounds.max_x),
        y: clamp(p.y, bounds.min_y, bounds.max_y),
      }
    },
    [bounds.min_x, bounds.max_x, bounds.min_y, bounds.max_y],
  )

  const onPinPointerDown = (order: Order, e: ReactPointerEvent) => {
    if (!editMode || !e.ctrlKey || order.status !== 'open') {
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
    const x = clamp(drag.origX + (cur.x - start.x), bounds.min_x, bounds.max_x)
    const y = clamp(drag.origY + (cur.y - start.y), bounds.min_y, bounds.max_y)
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
          <filter
            id="map-ink"
            x="-25%"
            y="-25%"
            width="150%"
            height="150%"
            colorInterpolationFilters="sRGB"
          >
            <feMorphology in="SourceAlpha" operator="dilate" radius="1.1" result="fat" />
            <feFlood floodColor="#000000" result="ink" />
            <feComposite in="ink" in2="fat" operator="in" result="outline" />
            <feMerge>
              <feMergeNode in="outline" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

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

        <MapTitlePanel />
        <ZoneKeyPanel />

        {state.deliveries.map((d) => {
          const order = visibleOrders.find((o) => o.id === d.order_id)
          if (!order) return null
          return (
            <g key={d.id} opacity={0.95}>
              <line
                x1={base.x}
                y1={base.y}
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
                x1={base.x}
                y1={base.y}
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

        <g
          transform={`translate(${base.x}, ${base.y})`}
          style={{ imageRendering: 'pixelated' }}
          filter="url(#map-ink)"
        >
          <rect
            x="-22"
            y="-14"
            width="44"
            height="26"
            fill="#1a1c20"
            stroke="#f0c040"
            strokeWidth="2"
          />
          <rect x="-18" y="-10" width="36" height="8" fill="#2a3038" />
          <rect x="-18" y="0" width="10" height="8" fill="#3a4048" />
          <rect x="-4" y="0" width="10" height="8" fill="#3a4048" />
          <rect x="10" y="0" width="8" height="8" fill="#58d68d" />
          <rect x="-6" y="-22" width="4" height="10" fill="#f0c040" />
          <rect x="-8" y="-24" width="8" height="4" fill="#58d68d" />
        </g>
        <g transform={`translate(${base.x + 28}, ${base.y - 2})`}>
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
          <OutlinedMapText x={0} y={11} textAnchor="start" fill="#d0c8b8" fontSize={mapBaseSubSize}>
            {t('rechargeHere')}
          </OutlinedMapText>
        </g>

        {visibleOrders.map((order: Order) => {
          const selected = order.id === selectedOrderId
          const impossible = isImpossible(order)
          const zoneLabel = zoneName(order.zone)
          const accent = impossible ? '#c45c4a' : '#e8b84a'
          const calloutX = layout[`o-${order.id}`]?.x ?? order.x
          const calloutY = layout[`o-${order.id}`]?.y ?? order.y - 40
          return (
            <g
              key={order.id}
              style={{
                cursor:
                  editMode && order.status === 'open'
                    ? 'grab'
                    : order.status === 'open'
                      ? 'pointer'
                      : 'default',
              }}
              onPointerDown={(e) => onPinPointerDown(order, e)}
              onClick={(e) => {
                if (editMode && e.ctrlKey) return
                if (order.status === 'open') onSelectOrder(order.id)
              }}
            >
              <g
                transform={`translate(${order.x}, ${order.y})`}
                style={{ imageRendering: 'pixelated' }}
              >
                <path d="M0,1 L-8,-8 V-19 Q-8,-21 -6,-21 H6 Q8,-21 8,-19 V-8 Z" fill="#000000" />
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
            <g key={rover.id} style={{ cursor: 'pointer' }} onClick={() => onSelectRover(rover.id)}>
              <g transform={`translate(${pos.x}, ${pos.y})`}>
                <CargoRoverIcon color={color} label={rover.name} sublabel={sublabel} />
              </g>
            </g>
          )
        })}

        <ObjectsLegend />

        {(() => {
          const order = selectedOrderId
            ? visibleOrders.find((o) => o.id === selectedOrderId)
            : undefined
          const rover = selectedRoverId
            ? state.rovers.find((r) => r.id === selectedRoverId)
            : undefined

          const showRover =
            (selectionFocus === 'rover' && rover) || (selectionFocus !== 'order' && !order && rover)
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

      {menu && editMode && onCreateOrder && (
        <CreatePinMenu
          key={`${menu.clientX}-${menu.clientY}`}
          left={menu.clientX}
          top={menu.clientY}
          templates={state.order_templates}
          onCancel={() => setMenu(null)}
          onCreate={async (tpl, zone) => {
            await onCreateOrder({ ...tpl, zone, x: menu.mapX, y: menu.mapY })
            setMenu(null)
          }}
        />
      )}
    </div>
  )
}
