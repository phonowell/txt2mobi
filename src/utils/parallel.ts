import { runConcurrent } from 'fire-keeper'

// 每本书仍按顺序收集结果，所有书共享同一批处理名额。
export type BatchRunner = ReturnType<typeof createBatchRunner>
export const createBatchRunner = () => {
  const limit = 5
  let available = limit
  const waiting: Array<() => void> = []
  return <T>(tasks: Array<() => Promise<T>>) =>
    runConcurrent(
      limit,
      tasks.map((task) => async () => {
        if (available) available--
        else await new Promise<void>((resolve) => waiting.push(resolve))
        try {
          return await task()
        } finally {
          const next = waiting.shift()
          if (next) next()
          else available++
        }
      }),
    )
}
