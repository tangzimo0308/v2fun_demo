import { readFileSync, writeFileSync } from 'node:fs';
import { AnimationMixer, Group, LoopOnce, MathUtils, Vector3 } from 'three';
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js';

const bvhFile = new URL('./assets/squat.bvh', import.meta.url);
const motion = new BVHLoader().parse(readFileSync(bvhFile, 'utf8'));

const [hip, knee, ankle] = ['Left_hip', 'Left_knee', 'Left_ankle']
  .map(name => motion.skeleton.getBoneByName(name));

if (!hip || !knee || !ankle) {
  throw new Error('找不到左髋、左膝或左踝，请核对 BVH 里的骨骼名称。');
}

const rig = new Group();
rig.add(motion.skeleton.bones[0]);

const mixer = new AnimationMixer(rig);
const action = mixer.clipAction(motion.clip);
action.setLoop(LoopOnce, 1);
action.clampWhenFinished = true;
action.play();

const hipPosition = new Vector3();
const kneePosition = new Vector3();
const anklePosition = new Vector3();

const samples = Array.from(motion.clip.tracks[0].times, time => {
  mixer.setTime(time);
  hip.getWorldPosition(hipPosition);
  knee.getWorldPosition(kneePosition);
  ankle.getWorldPosition(anklePosition);

  const thigh = hipPosition.sub(kneePosition);
  const shin = anklePosition.sub(kneePosition);
  const bend = 180 - MathUtils.radToDeg(thigh.angleTo(shin));

  return {
    seconds: Number(time.toFixed(4)),
    bendDegrees: Number(bend.toFixed(2)),
  };
});

const peak = samples.reduce((best, sample) =>
  sample.bendDegrees > best.bendDegrees ? sample : best
);

console.table(samples.filter((sample, index) => index % 12 === 0));
console.log('总帧数', samples.length);
console.log('最大弯曲出现在', peak.seconds, '秒，角度', peak.bendDegrees, '度');

const output = new URL('./assets/knee-motion.json', import.meta.url);
writeFileSync(output, JSON.stringify(samples, null, 2) + '\n');