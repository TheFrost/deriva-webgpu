import { MathUtils, Plane, Quaternion, Raycaster, Vector2, Vector3 } from 'three/webgpu'

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0)
// Share of the turn and reaction speed. The eyes arrive first and cover whatever the body leaves.
const CHAIN = [['Chest', .09, 1.7], ['Neck', .23, 2.9], ['Head', .46, 4.1]]
const EYE_SPEED = 15, EYE_LIMIT = MathUtils.degToRad(21)
const YAW = MathUtils.degToRad(52), UP = MathUtils.degToRad(26), DOWN = MathUtils.degToRad(40)
const damp = (dt, speed) => 1 - Math.exp(-dt * speed)

/** Layers the look on top of whatever pose the animation left this frame. */
export function gaze(root, camera) {
  const find = name => root.getObjectByName(name)
  const joints = CHAIN.map(([name, share, speed]) => ({ bone: find(name), share, speed, look: new Vector2() }))
  const head = find('Head')
  const eyes = ['EyeL', 'EyeR'].map(name => {
    const bone = find(name), rest = bone.quaternion.clone()
    return { bone, rest, forward: Y.clone().applyQuaternion(rest) }   // local +Y looks out of the eye
  })
  const pointer = new Vector2(), ray = new Raycaster(), plane = new Plane()
  const origin = new Vector3(), goal = new Vector3(), focus = new Vector3(), v = new Vector3(), w = new Vector3()
  const q = new Quaternion(), p = new Quaternion(), r = new Quaternion()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let tracking = false, eyesOnly = false, started = false

  function between(target) {
    return eyes[0].bone.getWorldPosition(target).add(eyes[1].bone.getWorldPosition(w)).multiplyScalar(.5)
  }

  return {
    reduced,
    move(event) {
      if (event.pointerType !== 'mouse' || reduced.matches) return
      pointer.set(2 * event.clientX / innerWidth - 1, 1 - 2 * event.clientY / innerHeight)
      tracking = true
    },
    reset() { tracking = false },
    toggle() { return eyesOnly = !eyesOnly },
    /** Call after the animation mixer has written the pose. */
    tick(dt) {
      root.updateMatrixWorld(true)
      between(origin)
      // The cursor lives on a sheet of air between the figure and the viewer. Without one, look at the viewer.
      goal.copy(camera.position)
      if (tracking && !reduced.matches) {
        ray.setFromCamera(pointer, camera)
        plane.setFromNormalAndCoplanarPoint(v.set(0, 0, 1), w.set(0, 0, origin.z + camera.position.distanceTo(origin) * .155))
        ray.ray.intersectPlane(plane, goal)
      }
      const still = reduced.matches || !started
      started = true
      focus.lerp(goal, still ? 1 : damp(dt, EYE_SPEED))

      v.copy(goal).sub(origin)
      const yaw = MathUtils.clamp(Math.atan2(v.x, v.z), -YAW, YAW)
      const pitch = MathUtils.clamp(Math.atan2(v.y, Math.hypot(v.x, v.z)), -DOWN, UP)
      for (const j of joints) {
        const k = still ? 1 : damp(dt, j.speed), on = eyesOnly || !tracking ? 0 : j.share
        j.look.x += (yaw * on - j.look.x) * k
        j.look.y += (pitch * on - j.look.y) * k
        // Turn about world axes: local' = parent⁻¹ · turn · parent · local
        j.bone.parent.getWorldQuaternion(p)
        r.setFromAxisAngle(Y, j.look.x).multiply(q.setFromAxisAngle(X, -j.look.y))
        j.bone.quaternion.premultiply(p).premultiply(r).premultiply(p.invert())
        j.bone.updateMatrixWorld(true)
      }
      // The eyes hold their target while the body drifts underneath.
      head.getWorldQuaternion(p).invert()
      for (const { bone, rest, forward } of eyes) {
        v.copy(focus).sub(bone.getWorldPosition(w)).normalize().applyQuaternion(p)
        const angle = forward.angleTo(v)
        q.setFromUnitVectors(forward, v)
        if (angle > EYE_LIMIT) q.slerp(r.identity(), 1 - EYE_LIMIT / angle)
        bone.quaternion.copy(q).multiply(rest)
        bone.updateMatrixWorld(true)
      }
    },
    report() {
      const direction = (bone, axis) => axis.applyQuaternion(bone.getWorldQuaternion(new Quaternion())).toArray()
      const eye = between(new Vector3())
      const screen = eye.clone().project(camera)
      return {
        tracking, eyesOnly, screen: [(screen.x + 1) / 2 * innerWidth, (1 - screen.y) / 2 * innerHeight],
        look: joints.map(j => j.look.toArray().map(MathUtils.radToDeg)),
        eyes: eyes.map(e => direction(e.bone, new Vector3(0, 1, 0))),
        // How far each eye's axis misses the point under the cursor, in degrees.
        miss: eyes.map(e => MathUtils.radToDeg(new Vector3(0, 1, 0).applyQuaternion(e.bone.getWorldQuaternion(new Quaternion()))
          .angleTo(goal.clone().sub(e.bone.getWorldPosition(new Vector3())))))
      }
    }
  }
}
