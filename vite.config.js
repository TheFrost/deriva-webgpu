export default {
  // Vite does not look inside workers when it starts: without this, the first visit reloads halfway through.
  optimizeDeps: { include: ['@tensorflow/tfjs-core', '@tensorflow/tfjs-converter', '@tensorflow/tfjs-backend-wasm'] }
}
