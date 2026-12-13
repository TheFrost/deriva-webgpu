const IDLE = 3   // seconds before the cursor hides

/** What an unattended screen needs: no cursor or controls, and a screen that never sleeps. */
export function installation(renderer) {
  const root = document.documentElement
  root.classList.add('installation')
  const awake = () => { if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {}) }
  document.addEventListener('visibilitychange', awake)
  awake()
  let idle
  addEventListener('pointermove', () => {
    root.classList.add('busy')
    clearTimeout(idle)
    idle = setTimeout(() => root.classList.remove('busy'), IDLE * 1000)
  })
  // The graphics driver restarted: nothing on the page survives that.
  renderer.backend.device?.lost.then(() => setTimeout(() => location.reload(), 2000))
}

/** C, and five seconds to stand where the visitors will. */
export function calibration(person, status) {
  let running = false
  addEventListener('keydown', async event => {
    if (event.key !== 'c' || event.metaKey || event.ctrlKey || event.altKey || running || !person.on) return
    running = true
    const pause = seconds => new Promise(done => setTimeout(done, seconds * 1000))
    for (let left = 5; left; left--) {
      status.textContent = 'Ponte frente a David y míralo a los ojos · ' + left
      await pause(1)
    }
    status.textContent = await person.calibrate() ? 'Listo' : 'No te veo. Repite con la tecla C'
    await pause(3)
    status.textContent = ''
    running = false
  })
}

/** Lowers the resolution until the movement is smooth. If lowering it does not help, the limit is the screen
 *  itself (30 or 50 Hz) and the resolution comes back. `apply` receives the share of the full resolution. */
export function pace(apply) {
  let scale = 1, sum = 0, count = 0, before = 0, settled = false
  return dt => {
    if (settled || !dt) return
    sum += dt
    if (++count < 120) return
    const mean = sum / count
    sum = count = 0
    if (before && mean > before * .95) {
      settled = true
      return apply(scale /= .85)
    }
    if (mean < 1 / 55 || scale < .5) return before = 0
    before = mean
    apply(scale *= .85)
  }
}
