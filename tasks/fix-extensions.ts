import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { Project } from 'ts-morph'

import format, { getTsFiles } from './format.js'

export default async () => {
  const project = new Project()
  const changed: string[] = []
  for (const path of await getTsFiles()) {
    const file = project.addSourceFileAtPath(path)
    const declarations = [
      ...file.getImportDeclarations(),
      ...file.getExportDeclarations(),
    ]
    for (const declaration of declarations) {
      const spec = declaration.getModuleSpecifier()
      if (!spec) continue
      const name = spec.getLiteralValue()
      if (!/^(?:\.\.?|@)\//.test(name)) continue
      if (/\.[jt]sx?$/.test(name)) continue
      const base = name.startsWith('@/')
        ? resolve('src', name.slice(2))
        : resolve(dirname(path), name)
      const ext = ['.ts', '.tsx', '.js', '.jsx'].find((ext) =>
        existsSync(base + ext),
      )
      if (ext) spec.setLiteralValue(name + ext.replace('.ts', '.js'))
      else if (!existsSync(base)) console.warn(`✗ ${path}:找不到 ${name}`)
    }
    if (!file.isSaved()) {
      await file.save()
      changed.push(path)
    }
  }
  await format(changed)
  console.log(`✓ 修复 ${changed.length} 个文件`)
}
