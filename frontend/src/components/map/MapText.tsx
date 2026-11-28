import { MAP_BODY_FONT, clamp, hasCyrillic, measureTextWidth } from './layout'

export function OutlinedMapText({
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

export function Callout({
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
  dense?: boolean
}) {
  const titleCyr = hasCyrillic(title)
  const subCyr = subtitle ? hasCyrillic(subtitle) : false
  const titleSize = dense ? 7 : 7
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
