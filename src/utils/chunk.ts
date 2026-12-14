export const createChunks = <T>(
  parts: T[],
  maxSize: number,
  measure: (part: T) => number,
): T[][] => {
  const chunks: T[][] = []
  let current: T[] = []
  let charCount = 0

  for (const part of parts) {
    const size = measure(part)
    if (current.length && charCount + size > maxSize) {
      chunks.push(current)
      current = []
      charCount = 0
    }
    current.push(part)
    charCount += size
  }
  if (current.length) chunks.push(current)
  return chunks
}
