import { useEffect, useRef } from 'react'

/** 16-bit console look: downsample then nearest-neighbor upscale. */
export function PixelMoonBackground({ src }: { src: string }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return

    let cancelled = false
    let resizeObserver: ResizeObserver | null = null
    const img = new Image()
    img.decoding = 'async'

    const paint = () => {
      if (cancelled || !img.complete || img.naturalWidth === 0) return
      const w = Math.max(1, container.clientWidth)
      const h = Math.max(1, container.clientHeight)

      // SNES-era feel (~320 wide) — clear silhouettes, still chunky
      const pixelW = 320
      const pixelH = Math.max(1, Math.round(pixelW * (h / w)))

      const low = document.createElement('canvas')
      low.width = pixelW
      low.height = pixelH
      const lowCtx = low.getContext('2d')
      if (!lowCtx) return
      lowCtx.imageSmoothingEnabled = false
      // cover-fit into low-res buffer
      const scale = Math.max(pixelW / img.naturalWidth, pixelH / img.naturalHeight)
      const dw = img.naturalWidth * scale
      const dh = img.naturalHeight * scale
      const dx = (pixelW - dw) / 2
      const dy = (pixelH - dh) / 2
      lowCtx.drawImage(img, dx, dy, dw, dh)

      // Mild 16-bit color banding (posterize)
      const frame = lowCtx.getImageData(0, 0, pixelW, pixelH)
      const data = frame.data
      const steps = 24 // mild 16-bit banding, keeps forms readable
      for (let i = 0; i < data.length; i += 4) {
        data[i] = Math.round(data[i] / steps) * steps
        data[i + 1] = Math.round(data[i + 1] / steps) * steps
        data[i + 2] = Math.round(data[i + 2] / steps) * steps
      }
      lowCtx.putImageData(frame, 0, 0)

      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.imageSmoothingEnabled = false
      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(low, 0, 0, w, h)
    }

    img.onload = () => {
      if (cancelled) return
      paint()
      resizeObserver = new ResizeObserver(paint)
      resizeObserver.observe(container)
    }
    img.src = src

    return () => {
      cancelled = true
      resizeObserver?.disconnect()
    }
  }, [src])

  return (
    <div ref={containerRef} className="pointer-events-none absolute inset-0">
      <canvas
        ref={canvasRef}
        className="h-full w-full"
        style={{ imageRendering: 'pixelated' }}
        aria-hidden
      />
    </div>
  )
}
