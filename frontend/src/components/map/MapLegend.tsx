import { useI18n } from '../../i18n/LanguageContext'
import { MAP_BODY_FONT, ZONE_META, mapFontSizes, measureTextWidth } from './layout'
import { CargoRoverIcon } from './MapSprites'
import { OutlinedMapText } from './MapText'

export function MapTitlePanel() {
  const { t, lang } = useI18n()
  const { mapTitleFont, mapTitleSize, mapBodySize } = mapFontSizes(lang)
  return (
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
  )
}

export function ZoneKeyPanel() {
  const { t, lang, zoneName, difficulty } = useI18n()
  const { mapTitleFont, mapLabelSize, mapZoneRowSize } = mapFontSizes(lang)
  return (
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
  )
}

export function ObjectsLegend() {
  const { t, lang } = useI18n()
  const { mapObjectsSize } = mapFontSizes(lang)
  return (
    <>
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
    </>
  )
}
