import { MathUtils, Plane, Quaternion, Raycaster, Vector2, Vector3 } from 'three/webgpu'

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0)
// Share of the turn and reaction speed. The eyes arrive first and cover whatever the body leaves.
// The last figure is the share when he looks at a person: there it is a matter of the eyes, and the head barely goes along.
const CHAIN = [['Chest', .09, 1.7, .01], ['Neck', .23, 2.9, .05], ['Head', .46, 4.1, .12]]
// On a flat screen, a face that looks straight out seems to look at you wherever you stand. Turning as far as the
// person really is makes him look past them, so he only goes this share of the way.
const STARE = .3
const EYE_SPEED = 15, EYE_REST = 4, EYE_LIMIT = MathUtils.degToRad(21)
const YAW = MathUtils.degToRad(52), UP = MathUtils.degToRad(26), DOWN = MathUtils.degToRad(40)
const damp = (dt, speed) => 1 - Math.exp(-dt * speed)

/** Layers the look on top of whatever pose the animation left this frame. He follows the viewer's head while the
 *  webcam sees it, and the mouse otherwise. */
export function gaze(root, camera, viewer, stare = STARE) {
  const find = name => root.getObjectByName(name)
  const joints = CHAIN.map(([name, share, speed, glance]) => ({ bone: find(name), share, speed, glance, look: new Vector2() }))
  const head = find('Head')
  const eyes = ['EyeL', 'EyeR'].map(name => {
    const bone = find(name), rest = bone.quaternion.clone()
    return { bone, rest, forward: Y.clone().applyQuaternion(rest) }   // local +Y looks out of the eye
  })
  const pointer = new Vector2(), ray = new Raycaster(), plane = new Plane()
  const origin = new Vector3(), goal = new Vector3(), focus = new Vector3(), v = new Vector3(), w = new Vector3()
  const q = new Quaternion(), p = new Quaternion(), r = new Quaternion()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let hovering = false, tracking = false, eyesOnly = false, started = false

  function between(target) {
    return eyes[0].bone.getWorldPosition(target).add(eyes[1].bone.getWorldPosition(w)).multiplyScalar(.5)
  }

  return {
    reduced,
    move(event) {
      if (event.pointerType !== 'mouse' || reduced.matches) return
      pointer.set(2 * event.clientX / innerWidth - 1, 1 - 2 * event.clientY / innerHeight)
      hovering = true
    },
    reset() { hovering = false },
    toggle() { return eyesOnly = !eyesOnly },
    /** Call after the animation mixer has written the pose. */
    tick(dt) {
      root.updateMatrixWorld(true)
      between(origin)
      const person = reduced.matches ? null : viewer?.tick(dt)
      tracking = !!person || hovering && !viewer?.on && !reduced.matches
      // Without anything to follow, look straight out of the screen.
      goal.copy(camera.position)
      if (person) {
        const distance = camera.position.distanceTo(origin)
        goal.addScaledVector(v.setFromMatrixColumn(camera.matrixWorld, 0), Math.tan(Math.atan(person.x) * stare) * distance)
        goal.addScaledVector(v.setFromMatrixColumn(camera.matrixWorld, 1), Math.tan(Math.atan(person.y) * stare) * distance)
      } else if (tracking) {
        // The cursor lives on a sheet of air between the figure and the viewer.
        ray.setFromCamera(pointer, camera)
        plane.setFromNormalAndCoplanarPoint(v.set(0, 0, 1), w.set(0, 0, origin.z + camera.position.distanceTo(origin) * .155))
        ray.ray.intersectPlane(plane, goal)
      }
      const still = reduced.matches || !started
      started = true
      focus.lerp(goal, still ? 1 : damp(dt, tracking ? EYE_SPEED : EYE_REST))

      v.copy(goal).sub(origin)
      const yaw = MathUtils.clamp(Math.atan2(v.x, v.z), -YAW, YAW)
      const pitch = MathUtils.clamp(Math.atan2(v.y, Math.hypot(v.x, v.z)), -DOWN, UP)
      for (const j of joints) {
        const k = still ? 1 : damp(dt, person ? j.speed / 2 : j.speed), on = eyesOnly || !tracking ? 0 : person ? j.glance : j.share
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
        // How far to the side of straight out of the screen he looks, in degrees. Takes his own drifting out.
        aside: MathUtils.radToDeg(Math.atan2(focus.x - eye.x, focus.z - eye.z) - Math.atan2(camera.position.x - eye.x, camera.position.z - eye.z)),
        // How far each eye's axis misses the point under the cursor, in degrees.
        miss: eyes.map(e => MathUtils.radToDeg(new Vector3(0, 1, 0).applyQuaternion(e.bone.getWorldQuaternion(new Quaternion()))
          .angleTo(goal.clone().sub(e.bone.getWorldPosition(new Vector3())))))
      }
    }
  }
}
