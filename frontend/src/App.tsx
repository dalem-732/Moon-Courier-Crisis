import { useCallback, useEffect, useRef, useState } from 'react'
import {
  advanceTick,
  createOrder,
  estimateDelivery,
  fetchState,
  moveOrder,
  newGame,
  rechargeRover,
  startDelivery,
} from './api'
import { isMuted, play, playForEventKinds, setBgm, setRoverEngine, toggleMute, unlockAudio } from './audio/sfx'
import { ControlPanel } from './components/ControlPanel'
import { HUD } from './components/HUD'
import { LanguageToggle } from './components/LanguageToggle'
import { MoonMap } from './components/MoonMap'
import { TitleScreen } from './components/TitleScreen'
import { useI18n } from './i18n/LanguageContext'
import type { Estimate, GameState } from './types'

function getFullscreenElement() {
  return (
    document.fullscreenElement ||
    (document as Document & { webkitFullscreenElement?: Element }).webkitFullscreenElement ||
    null
  )
}

async function requestFs(el: HTMLElement) {
  const anyEl = el as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void
  }
  if (el.requestFullscreen) {
    await el.requestFullscreen()
  } else if (anyEl.webkitRequestFullscreen) {
    await anyEl.webkitRequestFullscreen()
  }
}

async function exitFs() {
  const doc = document as Document & {
    webkitExitFullscreen?: () => Promise<void> | void
  }
  if (getFullscreenElement()) {
    if (document.exitFullscreen) await document.exitFullscreen()
    else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen()
  }
}

export default function App() {
  const { t } = useI18n()
  const shellRef = useRef<HTMLDivElement>(null)
  const [started, setStarted] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [starting, setStarting] = useState(false)

  const [state, setState] = useState<GameState | null>(null)
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null)
  const [selectedRoverId, setSelectedRoverId] = useState<number | null>(null)
  const [selectionFocus, setSelectionFocus] = useState<'order' | 'rover' | null>(null)
  const [estimate, setEstimate] = useState<Estimate | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [editMode, setEditMode] = useState(false)
  const [muted, setMutedUi] = useState(() => isMuted())
  const lastEventIdRef = useRef(0)

  const refresh = useCallback(async () => {
    const next = await fetchState()
    setState(next)
    setLoadError(null)
    return next
  }, [])

  const noticeNewEvents = useCallback((next: GameState) => {
    const prevId = lastEventIdRef.current
    const fresh = next.events.filter((e) => e.id > prevId)
    if (fresh.length) {
      lastEventIdRef.current = Math.max(...fresh.map((e) => e.id), prevId)
      playForEventKinds(fresh.map((e) => e.kind))
    } else if (next.events.length) {
      lastEventIdRef.current = Math.max(lastEventIdRef.current, ...next.events.map((e) => e.id))
    }
  }, [])

  useEffect(() => {
    if (!started) return
    refresh()
      .then((next) => {
        if (next.events.length) {
          lastEventIdRef.current = Math.max(...next.events.map((e) => e.id))
        }
      })
      .catch((err: Error) => setLoadError(err.message))
  }, [started, refresh])

  useEffect(() => {
    setRoverEngine(
      !!started && !!state?.rovers.some((r) => r.status === 'en_route'),
    )
  }, [state?.rovers, started])

  useEffect(() => {
    if (!started) {
      setBgm('off')
      return
    }
    const ended = state?.status === 'won' || state?.status === 'lost'
    setBgm(ended ? 'end' : 'play')
  }, [started, state?.status])

  useEffect(() => {
    return () => {
      setRoverEngine(false)
      setBgm('off')
    }
  }, [])

  useEffect(() => {
    const sync = () => setIsFullscreen(!!getFullscreenElement())
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('webkitfullscreenchange', sync)
    sync()
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('webkitfullscreenchange', sync)
    }
  }, [])

  useEffect(() => {
    if (!selectedOrderId || !selectedRoverId || !started) {
      setEstimate(null)
      return
    }
    let cancelled = false
    estimateDelivery(selectedOrderId, selectedRoverId)
      .then((est) => {
        if (!cancelled) setEstimate(est)
      })
      .catch(() => {
        if (!cancelled) setEstimate(null)
      })
    return () => {
      cancelled = true
    }
  }, [selectedOrderId, selectedRoverId, state?.tick, state?.rovers, started])

  useEffect(() => {
    if (!started || !shellRef.current) return
    let cancelled = false
    void (async () => {
      try {
        await requestFs(shellRef.current!)
      } catch {
        /* fullscreen may be blocked — play windowed */
      }
      if (!cancelled) {
        setStarting(false)
        setIsFullscreen(!!getFullscreenElement())
      }
    })()
    return () => {
      cancelled = true
    }
  }, [started])

  function handleStart() {
    unlockAudio()
    play('start')
    setBgm('play')
    setStarting(true)
    setStarted(true)
  }

  async function handleQuitToTitle() {
    play('ui')
    setBgm('off')
    setRoverEngine(false)
    setBusy(true)
    try {
      await exitFs()
    } catch {
      /* ignore */
    }
    try {
      await newGame()
    } catch {
      /* still leave title even if reset failed */
    }
    lastEventIdRef.current = 0
    setEditMode(false)
    setSelectedOrderId(null)
    setSelectedRoverId(null)
    setSelectionFocus(null)
    setEstimate(null)
    setError(null)
    setLoadError(null)
    setState(null)
    setBusy(false)
    setStarting(false)
    setStarted(false)
  }

  async function handleExitFullscreen() {
    try {
      await exitFs()
    } catch {
      /* ignore */
    }
  }

  async function run(action: () => Promise<unknown>, okSound?: 'send' | 'tick' | 'charge' | 'ui') {
    setBusy(true)
    setError(null)
    try {
      await action()
      const next = await refresh()
      if (okSound) play(okSound)
      noticeNewEvents(next)
    } catch (err) {
      play('error')
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  if (!started) {
    return <TitleScreen onStart={handleStart} starting={starting} />
  }

  const topActions = (
    <>
      <button
        type="button"
        className="pixel-btn exit-fs-btn"
        onClick={() => void handleQuitToTitle()}
        title="Exit game and reset progress"
      >
        Exit game
      </button>
      <button
        type="button"
        className={`pixel-btn exit-fs-btn ${muted ? '' : 'edit-mode-btn is-on'}`}
        onClick={() => {
          setMutedUi(toggleMute())
        }}
        title={muted ? 'Unmute sound effects' : 'Mute sound effects'}
      >
        {muted ? 'MUTE' : 'SFX'}
      </button>
      <button
        type="button"
        className={`pixel-btn exit-fs-btn ${editMode ? 'edit-mode-btn is-on' : 'edit-mode-btn'}`}
        onClick={() => {
          play('ui')
          setEditMode((v) => !v)
        }}
        title="Ctrl+drag pin · Right-click empty map to create"
      >
        {editMode ? 'EDIT' : 'Edit'}
      </button>
      {isFullscreen ? (
        <button
          type="button"
          className="pixel-btn exit-fs-btn"
          onClick={() => {
            play('ui')
            void handleExitFullscreen()
          }}
          title="Exit fullscreen (Esc)"
        >
          Exit FS
        </button>
      ) : (
        <button
          type="button"
          className="pixel-btn exit-fs-btn"
          onClick={() => {
            play('ui')
            if (shellRef.current) void requestFs(shellRef.current)
          }}
          title="Enter fullscreen"
        >
          Fullscreen
        </button>
      )}
      <LanguageToggle />
    </>
  )

  return (
    <div ref={shellRef} className="game-shell">
      {(loadError || !state) && (
        <div className="shell-top-actions shell-top-actions--float">{topActions}</div>
      )}

      {loadError && (
        <div className="flex flex-1 items-center justify-center p-6 text-center">
          <div>
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 14 }}>{t('gameTitle')}</h1>
            <p className="text-[var(--danger)]">
              {t('cannotReachApi')}: {loadError}
            </p>
            <p className="text-[var(--muted)]">{t('startBackend')}</p>
          </div>
        </div>
      )}

      {!loadError && !state && (
        <div className="flex flex-1 items-center justify-center text-[var(--muted)]">
          {t('loading')}
        </div>
      )}

      {!loadError && state && (
        <>
          <HUD state={state} actions={topActions} />
          <div className="game-layout">
            <main className="game-stage">
              <div className="pixel-panel mission-banner">
                <strong
                  style={{ color: 'var(--base)', fontFamily: 'var(--font-display)', fontSize: 8 }}
                >
                  {t('missionPrefix')}{' '}
                </strong>
                {t('missionBody')}
              </div>
              <div className="pixel-panel map-frame">
                <MoonMap
                  state={state}
                  selectedOrderId={selectedOrderId}
                  selectedRoverId={selectedRoverId}
                  selectionFocus={selectionFocus}
                  editMode={editMode}
                  onSelectOrder={(id) => {
                    play('select')
                    setSelectedOrderId(id)
                    setSelectionFocus('order')
                    setError(null)
                  }}
                  onSelectRover={(id) => {
                    play('select')
                    setSelectedRoverId(id)
                    setSelectionFocus('rover')
                    setError(null)
                  }}
                  onMoveOrder={async (id, x, y) => {
                    try {
                      await moveOrder(id, x, y)
                      await refresh()
                      play('ui')
                    } catch (err) {
                      play('error')
                      setError(err instanceof Error ? err.message : String(err))
                      await refresh()
                    }
                  }}
                  onCreateOrder={async (payload) => {
                    try {
                      await createOrder(payload)
                      await refresh()
                      play('ok')
                    } catch (err) {
                      play('error')
                      setError(err instanceof Error ? err.message : String(err))
                    }
                  }}
                />
              </div>
            </main>
            <ControlPanel
              state={state}
              selectedOrderId={selectedOrderId}
              selectedRoverId={selectedRoverId}
              estimate={estimate}
              error={error}
              busy={busy}
              onSelectOrder={(id) => {
                play('select')
                setSelectedOrderId(id)
                setSelectionFocus('order')
                setError(null)
              }}
              onSelectRover={(id) => {
                play('select')
                setSelectedRoverId(id)
                setSelectionFocus('rover')
                setError(null)
              }}
              onDispatch={() => {
                if (selectedOrderId == null || selectedRoverId == null) return
                void run(() => startDelivery(selectedOrderId, selectedRoverId), 'send')
              }}
              onTick={() => void run(() => advanceTick(), 'tick')}
              onRecharge={() => {
                if (selectedRoverId == null) return
                void run(() => rechargeRover(selectedRoverId), 'charge')
              }}
              onNewGame={() =>
                void (async () => {
                  setBusy(true)
                  setError(null)
                  try {
                    await newGame()
                    setSelectedOrderId(null)
                    setSelectedRoverId(null)
                    setSelectionFocus(null)
                    setEstimate(null)
                    const next = await refresh()
                    lastEventIdRef.current = next.events.length
                      ? Math.max(...next.events.map((e) => e.id))
                      : 0
                    play('start')
                  } catch (err) {
                    play('error')
                    setError(err instanceof Error ? err.message : String(err))
                  } finally {
                    setBusy(false)
                  }
                })()
              }
            />
          </div>
        </>
      )}
    </div>
  )
}
