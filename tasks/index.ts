import { prompt } from 'fire-keeper'

const tasks = new Map([
  ['fix-extensions', () => import('./fix-extensions.js')],
  ['format', () => import('./format.js')],
  ['lf', () => import('./lf.js')],
  ['update', () => import('./update.js')],
])

const name =
  process.argv[2] ??
  (await prompt({
    id: 'default-task',
    list: [...tasks.keys()],
    message: 'Select a task',
    type: 'auto',
  }))
if (name) {
  const load = tasks.get(name)
  if (!load) throw new Error(`Unknown task '${name}'`)
  const task = await load()
  await task.default()
}
