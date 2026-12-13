import { AnimationMixer } from 'three/webgpu'

/** Plays the looping clip. Keeps its own copy of the animated pose, because the gaze edits the
 *  same bones afterwards and three skips tracks whose value did not change. */
export function floating(root, clip) {
  const mixer = new AnimationMixer(root)
  const action = mixer.clipAction(clip).play()
  const bones = []
  root.traverse(o => { if (o.isBone) bones.push([o, o.quaternion.clone()]) })
  return {
    duration: clip.duration,
    get time() { return action.time },
    tick(dt) {
      for (const [bone, pose] of bones) bone.quaternion.copy(pose)
      mixer.update(dt)
      for (const [bone, pose] of bones) pose.copy(bone.quaternion)
    },
    seek(time) { this.tick(0); mixer.setTime(time); for (const [bone, pose] of bones) pose.copy(bone.quaternion) }
  }
}
