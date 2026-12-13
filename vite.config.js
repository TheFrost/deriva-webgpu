import { defineConfig } from 'vite'

// Published under https://lab.thefrost.xyz/deriva/; development stays at the root.
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/deriva/' : '/'
}))
