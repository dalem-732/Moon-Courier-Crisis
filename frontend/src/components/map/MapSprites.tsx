import { MAP_BODY_FONT } from './layout'

export function PixelSelectArrow({ x, y }: { x: number; y: number }) {
  const blue = '#3a8cff'
  const hi = '#7ab4ff'
  const ink = '#0a1a40'
  return (
    <g
      transform={`translate(${x}, ${y})`}
      style={{ imageRendering: 'pixelated', pointerEvents: 'none' }}
    >
      <g>
        <animateTransform
          attributeName="transform"
          type="translate"
          values="0 0; 0 -4; 0 0"
          dur="0.7s"
          repeatCount="indefinite"
        />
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

export function CargoRoverIcon({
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
      <rect
        x={-16}
        y={10}
        width={34}
        height={2}
        fill="#000000"
        opacity={0.45}
        shapeRendering="crispEdges"
      />

      {(
        [
          [-11, 6],
          [0, 6],
          [11, 6],
        ] as const
      ).map(([cx, cy]) => (
        <g key={`${cx}-${cy}`}>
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

      {px(-15, 3, 32, 2, bodyDark)}
      {px(-12, 2, 4, 2, body)}
      {px(-2, 2, 3, 2, body)}
      {px(9, 2, 4, 2, body)}

      {px(-16, -1, 34, 5, body)}
      {px(-16, -1, 34, 1, bodyLight)}
      {px(-16, 3, 34, 1, bodyDark)}
      {px(-17, -2, 36, 1, outline)}
      {px(-17, 4, 36, 1, outline)}
      {px(-17, -1, 1, 5, outline)}
      {px(18, -1, 1, 5, outline)}

      {px(-16, -15, 22, 14, bed)}
      {px(-15, -14, 20, 12, bedIn)}
      {px(-16, -15, 22, 1, outline)}
      {px(-16, -2, 22, 1, outline)}
      {px(-16, -14, 1, 12, outline)}
      {px(5, -14, 1, 12, outline)}
      {px(-15, -14, 20, 2, color)}

      {px(6, -11, 11, 10, bodyDark)}
      {px(6, -11, 11, 1, outline)}
      {px(6, -2, 11, 1, outline)}
      {px(6, -10, 1, 8, outline)}
      {px(16, -10, 1, 8, outline)}
      {px(8, -9, 7, 4, glass)}
      {px(8, -9, 7, 1, glassHi)}
      {px(8, -9, 1, 4, '#4a9aaa')}
      {px(10, -12, 3, 1, color)}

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
