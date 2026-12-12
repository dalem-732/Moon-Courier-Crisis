import type { ActionResult, CreateOrderPayload, Estimate, GameState } from './types'

const SESSION_KEY = 'mcc-session'
const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

let sessionPromise: Promise<string> | null = null

class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

function readStoredSession(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY)
  } catch {
    return null
  }
}

function storeSession(id: string | null) {
  try {
    if (id) localStorage.setItem(SESSION_KEY, id)
    else localStorage.removeItem(SESSION_KEY)
  } catch {
    return
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let detail: unknown = res.statusText
  try {
    const body: unknown = await res.json()
    if (body && typeof body === 'object' && 'detail' in body) {
      detail = (body as { detail: unknown }).detail
    }
  } catch {
    detail = res.statusText
  }
  const message = typeof detail === 'string' ? detail : JSON.stringify(detail)
  return new ApiError(message, res.status)
}

async function createSession(): Promise<string> {
  const res = await fetch(`${API_BASE}/api/session`, { method: 'POST' })
  if (!res.ok) throw await parseError(res)
  const body = (await res.json()) as { session_id: string }
  storeSession(body.session_id)
  return body.session_id
}

function ensureSession(forceNew = false): Promise<string> {
  if (forceNew) {
    storeSession(null)
    sessionPromise = null
  }
  const stored = readStoredSession()
  if (stored) return Promise.resolve(stored)
  if (!sessionPromise) {
    sessionPromise = createSession().finally(() => {
      sessionPromise = null
    })
  }
  return sessionPromise
}

async function request<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  const sessionId = await ensureSession()
  const headers = new Headers(init.headers)
  headers.set('X-Session-Id', sessionId)
  if (init.body) headers.set('Content-Type', 'application/json')
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers })
  if (res.status === 401 && !retried) {
    if (readStoredSession() === sessionId) await ensureSession(true)
    return request<T>(path, init, true)
  }
  if (!res.ok) throw await parseError(res)
  return (await res.json()) as T
}

export function fetchState(): Promise<GameState> {
  return request('/api/state')
}

export function startDelivery(orderId: number, roverId: number) {
  return request<ActionResult>('/api/deliveries', {
    method: 'POST',
    body: JSON.stringify({ order_id: orderId, rover_id: roverId }),
  })
}

export function advanceTick() {
  return request<ActionResult>('/api/tick', { method: 'POST' })
}

export function rechargeRover(roverId: number) {
  return request<ActionResult>(`/api/recharge/${roverId}`, { method: 'POST' })
}

export function newGame() {
  return request<ActionResult>('/api/new-game', { method: 'POST' })
}

export function estimateDelivery(orderId: number, roverId: number): Promise<Estimate> {
  const params = new URLSearchParams({ order_id: String(orderId), rover_id: String(roverId) })
  return request(`/api/estimate?${params.toString()}`)
}

export function moveOrder(orderId: number, x: number, y: number) {
  return request<ActionResult>(`/api/orders/${orderId}`, {
    method: 'PATCH',
    body: JSON.stringify({ x, y }),
  })
}

export function createOrder(payload: CreateOrderPayload) {
  return request<ActionResult>('/api/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}
