import * as THREE from 'three';
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js';

export async function loadRiseMotion() {
    const response = await fetch('./assets/squat.bvh');
    if (!response.ok) throw new Error('找不到下蹲动捕 assets/squat.bvh。');

    const { skeleton, clip } = new BVHLoader().parse(await response.text());
    const rig = new THREE.Group();
    rig.add(skeleton.bones[0]);
    const mixer = new THREE.AnimationMixer(rig);
    mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1).play();

    const legs = ['Left', 'Right'].map((side) =>
        ['hip', 'knee', 'ankle'].map((joint) => skeleton.getBoneByName(side + '_' + joint))
    );
    if (legs.flat().some((bone) => !bone) || clip.duration < 1) {
        throw new Error('下蹲动捕缺少可用的髋、膝、踝数据。');
    }

    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const start = Math.max(0, clip.duration - 2.8);
    const end = Math.max(start + 0.05, clip.duration - 0.6);

    function sample(fraction) {
        mixer.setTime(THREE.MathUtils.lerp(start, end, fraction));
        rig.updateMatrixWorld(true);
        return legs.map(([hip, knee, ankle]) => {
            hip.getWorldPosition(a);
            knee.getWorldPosition(b);
            ankle.getWorldPosition(c);
            return 180 - THREE.MathUtils.radToDeg(a.sub(b).angleTo(c.sub(b)));
        });
    }

    return { sample, bent: sample(0), upright: sample(1) };
}

export function playRiseReference(video) {
    video.muted = true;
    video.src = './assets/source-squat.mp4';
    video.setAttribute('aria-label', '起身动作参考视频');
    const startSegment = () => {
        if (Number.isFinite(video.duration)) video.currentTime = Math.max(0, video.duration - 2.8);
    };
    video.addEventListener('loadedmetadata', startSegment, { once: true });
    video.play().catch(() => {});

    return () => {
        video.removeEventListener('loadedmetadata', startSegment);
        video.src = './assets/source-relay.mp4';
        video.setAttribute('aria-label', '双臂接力动作参考视频');
        video.play().catch(() => {});
    };
}
