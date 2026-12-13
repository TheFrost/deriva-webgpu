import { Quaternion, Vector2, Vector3, MathUtils } from 'three/webgpu'

// Express the camera's yaw/pitch axes in each bone's own neutral coordinate system.
// Local +Y of the eye bones points forward. Head and neck have a different basis.
function joint(root, name, yawLimit, pitchLimit, speed) {
  const bone = root.getObjectByName(name)
  const rest = bone.quaternion.clone()
  const inv = bone.getWorldQuaternion(new Quaternion()).invert()
  const up = new Vector3(0, 1, 0).applyQuaternion(inv)
  const right = new Vector3(1, 0, 0).applyQuaternion(inv)
  const current = new Vector2()
  const delta = new Quaternion()
  const yaw = MathUtils.degToRad(yawLimit)
  const pitch = MathUtils.degToRad(pitchLimit)
  return {
    bone, current,
    advance(target, dt, snap) {
      current.lerp(target, 1 - Math.exp(-dt * speed))
      if (snap || current.distanceToSquared(target) < 1e-7) current.copy(target)
      bone.quaternion.copy(rest)
        .multiply(delta.setFromAxisAngle(up, yaw * current.x))
        .multiply(delta.setFromAxisAngle(right, -pitch * current.y))
      return !current.equals(target)
    }
  }
}

export function gaze(root) {
  root.updateMatrixWorld(true)
  const neck = joint(root, 'Neck', 2.4, 1.5, 4.6)
  const head = joint(root, 'Head', 4.6, 2.6, 6.1)
  const eyes = ['EyeL', 'EyeR'].map(n => joint(root, n, 14, 8, 19))
  const origin = new Vector2()
  const target = new Vector2()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let eyesOnly = false
  return {
    move(event) {
      if (event.pointerType !== 'mouse' || reduced.matches) return target.set(0, 0)
      target.set(2 * event.clientX / innerWidth - 1, 1 - 2 * event.clientY / innerHeight)
      target.clampLength(0, 1)
    },
    reset() { target.set(0, 0) },
    toggle() { return eyesOnly = !eyesOnly },
    reduced,
    tick(dt) {
      const still = reduced.matches
      const follow = eyesOnly || still ? origin : target
      let moving = neck.advance(follow, dt, still)
      moving = head.advance(follow, dt, still) || moving
      for (const eye of eyes) moving = eye.advance(still ? origin : target, dt, still) || moving
      return moving
    },
    report() {
      const direction = (bone, axis) => axis.applyQuaternion(bone.getWorldQuaternion(new Quaternion())).toArray()
      return {
        eyesOnly, target: target.toArray(),
        eyes: eyes.map(e => direction(e.bone, new Vector3(0, 1, 0))),
        head: direction(head.bone, new Vector3(0, 0, 1)),
        neck: direction(neck.bone, new Vector3(0, 0, 1)),
        progress: [eyes[0], head, neck].map(j => j.current.length())
      }
    }
  }
}
