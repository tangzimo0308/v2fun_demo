import { readFileSync } from 'node:fs';
import { AnimationMixer, Group, LoopOnce, MathUtils, Vector3 } from 'three';
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js';

const file = new URL('./assets/relay.bvh', import.meta.url);
const { skeleton, clip } = new BVHLoader().parse(readFileSync(file, 'utf8'));
const times = clip.tracks[0]?.times;

if (!times || times.length < 2) {
    throw new Error('BVH 动作帧不足。');
}

const arms = [
    ['Left_shoulder', 'Left_elbow', 'Left_wrist'],
    ['Right_shoulder', 'Right_elbow', 'Right_wrist'],
].map(names => names.map(name => {
    const joint = skeleton.getBoneByName(name);
    if (!joint) throw new Error(`找不到骨骼 ${name}`);
    return joint;
}));

const rig = new Group();
rig.add(skeleton.bones[0]);

const mixer = new AnimationMixer(rig);
const action = mixer.clipAction(clip);
action.setLoop(LoopOnce, 1);
action.clampWhenFinished = true;
action.play();

function elbowAngle([shoulder, elbow, wrist]) {
    const shoulderPoint = shoulder.getWorldPosition(new Vector3());
    const elbowPoint = elbow.getWorldPosition(new Vector3());
    const wristPoint = wrist.getWorldPosition(new Vector3());

    return MathUtils.radToDeg(
        shoulderPoint.sub(elbowPoint).angleTo(wristPoint.sub(elbowPoint))
    );
}

const samples = Array.from(times, time => {
    mixer.setTime(time);
    return { time, left: elbowAngle(arms[0]), right: elbowAngle(arms[1]) };
});

function findWindows(side, threshold) {
    const windows = [];
    let start = null;

    for (let i = 0; i <= samples.length; i++) {
        const extended = i < samples.length && samples[i][side] >= threshold;

        if (extended) {
            start ??= i;
        } else if (start !== null) {
            const from = samples[start].time;
            const to = samples[i - 1].time;

            if (to - from >= 0.20) {
                windows.push({ from, to });
            }

            start = null;
        }
    }

    return windows;
}

function report(side, label) {
    const angles = samples.map(frame => frame[side]).sort((a, b) => a - b);
    const at = fraction => angles[Math.round(fraction * (angles.length - 1))];

    // 用整段动作较弯和较直时的代表角度，降低个别异常帧的影响。
    const bent = at(0.20);
    const straight = at(0.95);
    const range = straight - bent;

    if (range < 25) {
        console.log(`${label}弯伸差约 ${range.toFixed(0)}°，请检查该侧动作预览。`);
        return;
    }

    const windows = findWindows(side, bent + range * 0.75);
    const formatted = windows.map(({ from, to }) =>
        `${from.toFixed(2)}–${to.toFixed(2)} 秒`
    );

    console.log(`${label}连续伸出 · ${formatted.join('；') || '未检测到'}`);
}

report('left', '左臂');
report('right', '右臂');