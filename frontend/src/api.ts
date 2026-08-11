import type { Estimate, GameState } from './types'

const BASE = ''

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  })
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      detail = body.detail ?? detail
    } catch {
      /* ignore */
    }
    throw new Error(typeof detail === 'string' ? detail : JSON.stringify(detail))
  }
  return res.json() as Promise<T>
}

export function fetchState(): Promise<GameState> {
  return request('/api/state')
}

export function startDelivery(orderId: number, roverId: number) {
  return request<{ ok: boolean; message: string }>('/api/deliveries', {
    method: 'POST',
    body: JSON.stringify({ order_id: orderId, rover_id: roverId }),
  })
}

export function advanceTick() {
  return request<{ ok: boolean; message: string }>('/api/tick', { method: 'POST' })
}

export function rechargeRover(roverId: number) {
  return request<{ ok: boolean; message: string }>(`/api/recharge/${roverId}`, {
    method: 'POST',
  })
}

export function newGame() {
  return request<{ ok: boolean; message: string }>('/api/new-game', { method: 'POST' })
}

export function estimateDelivery(orderId: number, roverId: number): Promise<Estimate> {
  return request(`/api/estimate?order_id=${orderId}&rover_id=${roverId}`)
}

export function moveOrder(orderId: number, x: number, y: number) {
  return request<{ ok: boolean; message: string }>(`/api/orders/${orderId}`, {
    method: 'PATCH',
    body: JSON.stringify({ x, y }),
  })
}

export function createOrder(payload: {
  title: string
  weight: number
  reward: number
  urgency: number
  zone: string
  x: number
  y: number
}) {
  return request<{ ok: boolean; message: string; detail?: string }>('/api/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}
