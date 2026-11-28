import { useState } from 'react'
import { useI18n } from '../../i18n/LanguageContext'
import type { OrderTemplate } from '../../types'
import { ZONE_KEYS } from './layout'

type Props = {
  left: number
  top: number
  templates: OrderTemplate[]
  onCancel: () => void
  onCreate: (template: OrderTemplate, zone: string) => void | Promise<void>
}

export function CreatePinMenu({ left, top, templates, onCancel, onCreate }: Props) {
  const { t, orderTitle, zoneName, difficulty } = useI18n()
  const [templateIdx, setTemplateIdx] = useState(0)
  const [zone, setZone] = useState<string>(templates[0]?.zone ?? 'crater_flats')
  const template = templates[templateIdx] ?? templates[0]

  return (
    <div className="map-ctx-menu" style={{ left, top }} onClick={(e) => e.stopPropagation()}>
      <p className="map-ctx-menu__title">{t('createPin')}</p>
      <label className="map-ctx-menu__row">
        <span>{t('pinTemplate')}</span>
        <select
          value={templateIdx}
          onChange={(e) => {
            const idx = Number(e.target.value)
            setTemplateIdx(idx)
            setZone(templates[idx]?.zone ?? 'crater_flats')
          }}
        >
          {templates.map((tpl, i) => (
            <option key={tpl.title} value={i}>
              {orderTitle(tpl.title)} · {tpl.weight}kg
            </option>
          ))}
        </select>
      </label>
      <label className="map-ctx-menu__row">
        <span>{t('zones')}</span>
        <select value={zone} onChange={(e) => setZone(e.target.value)}>
          {ZONE_KEYS.map((key) => (
            <option key={key} value={key}>
              {zoneName(key)} — {difficulty(key)}
            </option>
          ))}
        </select>
      </label>
      <div className="map-ctx-menu__actions">
        <button type="button" className="pixel-btn" onClick={onCancel}>
          {t('cancel')}
        </button>
        <button
          type="button"
          className="pixel-btn pixel-btn-primary"
          disabled={!template}
          onClick={() => {
            if (template) void onCreate(template, zone)
          }}
        >
          {t('create')}
        </button>
      </div>
    </div>
  )
}
