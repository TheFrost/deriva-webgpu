import { preview } from 'vite'
const server = await preview({ preview: { host: '127.0.0.1', port: 4193, strictPort: true } })
try {
  process.argv[2] = '4193'
  await import('./browser.mjs')
} finally {
  await server.close()
}
