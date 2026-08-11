import {
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
} from 'react'
import { useI18n } from '../i18n/LanguageContext'
import type { Estimate, GameState, Order, Rover } from '../types'

type Props = {
  state: GameState
  selectedOrderId: number | null
  selectedRoverId: number | null
  estimate: Estimate | null
  error: string | null
  busy: boolean
  onSelectOrder: (id: number) => void
  onSelectRover: (id: number) => void
  onDispatch: () => void
  onTick: () => void
  onRecharge: () => void
  onNewGame: () => void
}

const EDGE_ZONE = 0.22
const MAX_SPEED = 14

export function ControlPanel({
  state,
  selectedOrderId,
  selectedRoverId,
  estimate,
  error,
  busy,
  onSelectOrder,
  onSelectRover,
  onDispatch,
  onTick,
  onRecharge,
  onNewGame,
}: Props) {
  const { t, orderTitle, orderStatus, roverStatus, zoneName } = useI18n()
  const playing = state.status === 'playing'
  const selectedRover = state.rovers.find((r) => r.id === selectedRoverId)
  const selectedOrder = state.orders.find((o) => o.id === selectedOrderId)

  const step =
    !selectedOrderId ? 1 : !selectedRoverId ? 2 : estimate && !estimate.possible ? 2 : 3

  const scrollRef = useRef<HTMLElement>(null)
  const speedRef = useRef(0)
  const rafRef = useRef<number | null>(null)

  const stopEdgeScroll = useCallback(() => {
    speedRef.current = 0
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [])

  const tickScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el || speedRef.current === 0) {
      rafRef.current = null
      return
    }
    el.scrollTop += speedRef.current
    const max = el.scrollHeight - el.clientHeight
    if (el.scrollTop <= 0 || el.scrollTop >= max) {
      // keep looping while cursor stays in edge zone
    }
    rafRef.current = requestAnimationFrame(tickScroll)
  }, [])

  const onMouseMove = useCallback(
    (e: ReactMouseEvent<HTMLElement>) => {
      const el = scrollRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const y = e.clientY - rect.top
      const h = rect.height
      const topEdge = h * EDGE_ZONE
      const bottomEdge = h * (1 - EDGE_ZONE)

      let speed = 0
      if (y < topEdge) {
        const t = 1 - y / topEdge
        speed = -MAX_SPEED * t * t
      } else if (y > bottomEdge) {
        const t = (y - bottomEdge) / (h - bottomEdge)
        speed = MAX_SPEED * t * t
      }

      speedRef.current = speed
      if (speed !== 0 && rafRef.current == null) {
        rafRef.current = requestAnimationFrame(tickScroll)
      }
      if (speed === 0) stopEdgeScroll()
    },
    [stopEdgeScroll, tickScroll],
  )

  useEffect(() => () => stopEdgeScroll(), [stopEdgeScroll])

  const hoverRef = useRef(false)

  useEffect(() => {
    const onWindowKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      const root = scrollRef.current
      if (!root) return
      const active = document.activeElement as HTMLElement | null
      const inPanel = hoverRef.current || (active != null && root.contains(active))
      if (!inPanel) return

      const items = Array.from(
        root.querySelectorAll<HTMLElement>('button:not([disabled])'),
      )
      if (items.length === 0) return
      e.preventDefault()

      let idx = items.findIndex((el) => el === active || el.contains(active))
      if (idx < 0) idx = e.key === 'ArrowDown' ? -1 : items.length

      const next =
        e.key === 'ArrowDown'
          ? items[Math.min(idx + 1, items.length - 1)]
          : items[Math.max(idx - 1, 0)]

      next?.focus()
      next?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
    window.addEventListener('keydown', onWindowKey)
    return () => window.removeEventListener('keydown', onWindowKey)
  }, [])

  return (
    <aside
      ref={scrollRef}
      className="control-panel pixel-panel"
      tabIndex={0}
      onMouseEnter={() => {
        hoverRef.current = true
      }}
      onMouseMove={onMouseMove}
      onMouseLeave={() => {
        hoverRef.current = false
        stopEdgeScroll()
      }}
      aria-label={t('controlPanel')}
    >
      <div className="control-panel__hint" aria-hidden>
        {t('panelHint')}
      </div>

      <section className="border-2 border-[var(--base)] bg-[#1a1608] p-2">
        <h2
          className="m-0 mb-1 text-[8px] text-[var(--base)]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {t('howToPlay')}
        </h2>
        <ol className="m-0 list-decimal space-y-0.5 pl-4 text-[15px] leading-tight text-[var(--text)]">
          <li style={{ opacity: step === 1 ? 1 : 0.5 }}>{t('stepOrder')}</li>
          <li style={{ opacity: step === 2 ? 1 : 0.5 }}>{t('stepRover')}</li>
          <li style={{ opacity: step === 3 ? 1 : 0.5 }}>{t('stepSend')}</li>
        </ol>
        <p className="m-0 mt-1 text-[13px] text-[var(--muted)]">
          {t('goal', { days: state.max_days })}
        </p>
      </section>

      <section>
        <h2
          className="m-0 mb-1 text-[8px] text-[var(--muted)]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {t('orders')}
        </h2>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {state.orders.map((order: Order) => {
            const active = order.id === selectedOrderId
            return (
              <li key={order.id}>
                <button
                  type="button"
                  disabled={order.status !== 'open'}
                  onClick={() => onSelectOrder(order.id)}
                  className="pixel-btn w-full px-2 py-1 text-left"
                  style={{
                    borderColor: active ? 'var(--base)' : undefined,
                    background: active ? '#2a2410' : undefined,
                  }}
                >
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-[16px] text-[var(--text)]">{orderTitle(order.title)}</span>
                    <span className="text-[12px] uppercase text-[var(--muted)]">
                      {orderStatus(order.status)}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-2 text-[13px] text-[var(--muted)]">
                    <span>{order.weight}kg</span>
                    <span>+{order.reward}cr</span>
                    <span>
                      {t('risk')} {(order.risk * 100).toFixed(0)}%
                    </span>
                    <span>T{order.deadline_tick}</span>
                    <span>{zoneName(order.zone)}</span>
                  </div>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <section>
        <h2
          className="m-0 mb-1 text-[8px] text-[var(--muted)]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {t('rovers')}
        </h2>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {state.rovers.map((rover: Rover, i: number) => {
            const active = rover.id === selectedRoverId
            return (
              <li key={rover.id}>
                <button
                  type="button"
                  onClick={() => onSelectRover(rover.id)}
                  className="pixel-btn w-full px-2 py-1 text-left"
                  style={{
                    borderColor: active ? 'var(--ok)' : undefined,
                    background: active ? '#102018' : undefined,
                  }}
                >
                  <div className="flex justify-between">
                    <span className="text-[16px]">
                      <span className="mr-1 text-[var(--ok)]">#{i + 1}</span>
                      {rover.name}
                    </span>
                    <span className="text-[12px] uppercase text-[var(--muted)]">
                      {roverStatus(rover.status)}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[13px] text-[var(--muted)]">
                    {t('bat')} {rover.battery.toFixed(0)}% · {t('cap')} {rover.capacity}kg
                    {rover.at_base ? ` · ${t('base')}` : ''}
                  </div>
                  <div className="mt-1 h-2 overflow-hidden border border-[var(--line)] bg-black">
                    <div
                      className="h-full"
                      style={{
                        width: `${rover.battery}%`,
                        background:
                          rover.battery < 25
                            ? 'var(--danger)'
                            : rover.battery < 50
                              ? 'var(--warn)'
                              : 'var(--ok)',
                      }}
                    />
                  </div>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="border-2 border-[var(--line)] bg-[var(--panel-2)] p-2">
        <h2
          className="m-0 mb-1 text-[8px] text-[var(--muted)]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {t('dispatch')}
        </h2>
        <p className="m-0 mb-1 text-[14px] text-[var(--muted)]">
          {selectedOrder && selectedRover
            ? `${selectedRover.name} → ${orderTitle(selectedOrder.title)}`
            : step === 1
              ? t('selectOrder')
              : t('selectRover')}
        </p>
        {estimate && (
          <p
            className="m-0 mb-1 text-[14px]"
            style={{ color: estimate.possible ? 'var(--ok)' : 'var(--danger)' }}
          >
            {estimate.possible
              ? `OK · ~${estimate.battery_cost}% ${t('bat')} · fail ${(estimate.fail_chance! * 100).toFixed(0)}% · ${estimate.travel_ticks} ${t('tick').toLowerCase()}`
              : estimate.reason}
          </p>
        )}
        {error && (
          <p className="m-0 mb-1 text-[14px]" style={{ color: 'var(--danger)' }}>
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-1.5">
          <ActionBtn disabled={!playing || busy || !selectedOrder || !selectedRover} onClick={onDispatch}>
            {t('send')}
          </ActionBtn>
          <ActionBtn disabled={!playing || busy || !selectedRover} onClick={onRecharge}>
            {t('charge')}
          </ActionBtn>
          <ActionBtn disabled={!playing || busy} onClick={onTick} primary>
            {t('nextTick')}
          </ActionBtn>
          <ActionBtn disabled={busy} onClick={onNewGame}>
            {t('newGame')}
          </ActionBtn>
        </div>
      </section>

      <section>
        <h2
          className="m-0 mb-1 text-[8px] text-[var(--muted)]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {t('log')}
        </h2>
        <ul className="m-0 list-none space-y-0.5 border-2 border-[var(--line)] bg-black p-1 text-[13px] text-[var(--muted)]">
          {state.events.map((ev) => (
            <li key={ev.id} className="border-b border-[var(--line)] pb-0.5">
              <span className="text-[var(--ash)]">D{ev.day}/T{ev.tick}</span> {ev.message}
            </li>
          ))}
        </ul>
      </section>

      <p className="m-0 text-[12px] leading-snug text-[var(--muted)]">{t('tip')}</p>
    </aside>
  )
}

function ActionBtn({
  children,
  onClick,
  disabled,
  primary,
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
  primary?: boolean
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`px-2 py-1 text-[14px] ${primary ? 'pixel-btn-primary pixel-btn' : 'pixel-btn'}`}
      style={{ fontFamily: 'var(--font-body)' }}
    >
      {children}
    </button>
  )
}
