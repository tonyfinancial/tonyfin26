import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'

await mkdir('dist/server', { recursive: true })
await mkdir('dist/.openai', { recursive: true })
await mkdir('dist/client', { recursive: true })
for (const entry of await readdir('dist')) {
  if (['server', '.openai', 'client'].includes(entry)) continue
  await cp(`dist/${entry}`, `dist/client/${entry}`, { recursive: true })
}
await cp('src/site-worker.mjs','dist/server/index.js')
await writeFile('dist/.openai/hosting.json', await readFile('.openai/hosting.json'))
