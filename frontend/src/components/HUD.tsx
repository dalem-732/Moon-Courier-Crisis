import type { GameState } from '../types'
import { useI18n } from '../i18n/LanguageContext'
import type { ReactNode } from 'react'

type Props = {
  state: GameState
  actions?: ReactNode
}

export function HUD({ state, actions }: Props) {
  const { t } = useI18n()
  const dayProgress = ((state.tick % state.ticks_per_day) / state.ticks_per_day) * 100
  const statusLabel =
    state.status === 'playing'
      ? t('onShift')
      : state.status === 'won'
        ? t('missionClear')
        : t('gameOver')

  return (
    <header className="pixel-panel game-hud flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b-0 px-3 py-2">
      <div className="min-w-0 shrink pl-1">
        <p
          className="m-0 text-[8px] leading-relaxed text-[var(--muted)] uppercase"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {t('lunarLogistics')}
        </p>
        <h1
          className="m-0 mt-1 text-[11px] leading-relaxed text-[var(--base)] sm:text-[13px]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {t('gameTitleShort')}
        </h1>
      </div>

      <div
        className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-2 text-[16px]"
        style={{ fontFamily: 'var(--font-body)' }}
      >
        <Stat label={t('day')} value={`${Math.min(state.day, state.max_days)}/${state.max_days}`} />
        <Stat label={t('tick')} value={`${state.tick}`} />
        <Stat label={t('credits')} value={`${state.credits}`} accent />
        <Stat label={t('rating')} value={`${state.rating}`} danger={state.rating < 40} />
        <div className="min-w-[90px]">
          <p className="m-0 text-[12px] uppercase text-[var(--muted)]">{t('shift')}</p>
          <div className="mt-1 h-2 overflow-hidden border border-[var(--line)] bg-black">
            <div className="h-full bg-[var(--base)]" style={{ width: `${dayProgress}%` }} />
          </div>
        </div>
        <div
          className="shrink-0 self-center border-2 px-2 py-0.5 text-[10px] whitespace-nowrap"
          style={{
            fontFamily: 'var(--font-display)',
            borderColor:
              state.status === 'won'
                ? 'var(--ok)'
                : state.status === 'lost'
                  ? 'var(--danger)'
                  : 'var(--base)',
            color:
              state.status === 'won'
                ? 'var(--ok)'
                : state.status === 'lost'
                  ? 'var(--danger)'
                  : 'var(--base)',
            background: '#0c1018',
          }}
        >
          {statusLabel}
        </div>
        {actions ? <div className="shell-top-actions">{actions}</div> : null}
      </div>
    </header>
  )
}

function Stat({
  label,
  value,
  accent,
  danger,
}: {
  label: string
  value: string
  accent?: boolean
  danger?: boolean
}) {
  return (
    <div className="min-w-[56px]">
      <p className="m-0 text-[12px] uppercase text-[var(--muted)]">{label}</p>
      <p
        className="m-0 text-[18px] leading-none"
        style={{
          color: danger ? 'var(--danger)' : accent ? 'var(--base)' : 'var(--text)',
        }}
      >
        {value}
      </p>
    </div>
  )
}
