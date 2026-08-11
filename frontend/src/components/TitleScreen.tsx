import moonSurface from '../assets/moon.webp'
import { useI18n } from '../i18n/LanguageContext'
import { LanguageToggle } from './LanguageToggle'

type Props = {
  onStart: () => void
  starting?: boolean
}

export function TitleScreen({ onStart, starting }: Props) {
  const { t } = useI18n()

  return (
    <div className="title-screen">
      <img src={moonSurface} alt="" className="title-screen__bg" draggable={false} />
      <div className="title-screen__veil" />
      <div className="title-screen__top-actions">
        <LanguageToggle />
      </div>
      <div className="title-screen__card pixel-panel">
        <p className="title-screen__eyebrow">{t('lunarLogistics')}</p>
        <h1 className="title-screen__title">{t('gameTitle')}</h1>
        <p className="title-screen__tagline">{t('titleTagline')}</p>
        <button
          type="button"
          className="pixel-btn pixel-btn-primary title-screen__play"
          onClick={onStart}
          disabled={starting}
        >
          {starting ? t('starting') : t('playFullscreen')}
        </button>
      </div>
    </div>
  )
}
