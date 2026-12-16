export function next(seed: number) {
  const state = (seed + 0x6d2b79f5) >>> 0
  let value = Math.imul(state ^ (state >>> 15), state | 1)
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
  return [((value ^ (value >>> 14)) >>> 0) / 4294967296, state] as const
}

export function shuffle<T>(values: readonly T[], seed: number) {
  const items = [...values]
  for (let i = items.length - 1; i > 0; i--) {
    const [roll, state] = next(seed)
    seed = state
    const j = Math.floor(roll * (i + 1))
    const item = items[i]
    items[i] = items[j]
    items[j] = item
  }
  return { items, seed }
}
