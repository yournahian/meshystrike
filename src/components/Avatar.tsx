/** Deterministic blocky identicon generated from any username or account id. */
export function Avatar({ seed, size = 40 }: { seed: string; size?: number }) {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const hue = (h >>> 0) % 360
  const cells: { x: number; y: number }[] = []
  let bits = h >>> 0
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      bits = Math.imul(bits ^ 0x9e3779b9, 0x85ebca6b) >>> 0
      if ((bits & 1) === 0) {
        cells.push({ x, y })
        if (x < 2) cells.push({ x: 4 - x, y })
      }
    }
  }
  return (
    <svg width={size} height={size} viewBox="0 0 5 5" role="img" aria-label="Player avatar" className="shrink-0 rounded-xl bg-[#14263d]" shapeRendering="crispEdges">
      {cells.map((c) => (
        <rect key={`${c.x}-${c.y}`} x={c.x} y={c.y} width="1" height="1" fill={`hsl(${hue} 70% 62%)`} />
      ))}
    </svg>
  )
}
