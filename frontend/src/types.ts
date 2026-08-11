export type Rover = {
  id: number
  name: string
  battery: number
  capacity: number
  status: string
  x: number
  y: number
  at_base: boolean
}

export type Order = {
  id: number
  title: string
  weight: number
  reward: number
  urgency: number
  deadline_tick: number
  risk: number
  zone: string
  x: number
  y: number
  status: string
}

export type Delivery = {
  id: number
  order_id: number
  rover_id: number
  status: string
  ticks_remaining: number
  battery_cost: number
  fail_chance: number
  started_tick: number
}

export type GameEvent = {
  id: number
  tick: number
  day: number
  kind: string
  message: string
}

export type ZoneInfo = {
  battery_mult: number
  risk: number
  label: string
}

export type GameState = {
  day: number
  tick: number
  credits: number
  rating: number
  status: string
  max_days: number
  ticks_per_day: number
  rovers: Rover[]
  orders: Order[]
  deliveries: Delivery[]
  events: GameEvent[]
  zones: Record<string, ZoneInfo>
}

export type Estimate = {
  possible: boolean
  reason: string | null
  battery_cost: number | null
  fail_chance: number | null
  travel_ticks: number | null
}
