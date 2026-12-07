import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const root = './assets/real-room/';
const models = new GLTFLoader();
const textures = new THREE.TextureLoader();

async function model(name) {
    try {
        const { scene } = await models.loadAsync(root + name + '/' + name + '_1k.gltf');
        scene.traverse((object) => {
            if (!object.isMesh) return;
            object.castShadow = true;
            object.receiveShadow = true;
        });
        return scene;
    } catch (error) {
        console.warn(`模型加载失败 ${name}`, error);
        return null;
    }
}

async function surface(name) {
    try {
        const [map, normalMap, roughnessMap] = await Promise.all(
            ['diff', 'nor_gl', 'arm'].map((channel) =>
                textures.loadAsync(root + name + '/' + channel + '.jpg')
            )
        );
        map.colorSpace = THREE.SRGBColorSpace;
        for (const texture of [map, normalMap, roughnessMap]) {
            texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
            texture.anisotropy = 4;
        }
        return { map, normalMap, roughnessMap, normalScale: new THREE.Vector2(0.85, 0.85) };
    } catch (error) {
        console.warn(`材质加载失败 ${name}`, error);
        return null;
    }
}

export async function loadRoomAssets() {
    const [plant, lamp, wall, floor] = await Promise.all([
        model('potted_plant_02'),
        model('industrial_wall_lamp'),
        surface('blue_plaster_wall'),
        surface('smooth_concrete_floor'),
    ]);
    return { plant, lamp, wall, floor };
}

export function mapRoomSurface(geometry, position, material) {
    const meters = material.userData.tileMeters;
    if (!meters) return;

    const points = geometry.attributes.position;
    const normals = geometry.attributes.normal;
    const uv = geometry.attributes.uv;
    for (let i = 0; i < points.count; i++) {
        const x = points.getX(i) + position[0];
        const y = points.getY(i) + position[1];
        const z = points.getZ(i) + position[2];
        const nx = normals.getX(i);
        const ny = normals.getY(i);
        const nz = normals.getZ(i);
        const ax = Math.abs(nx);
        const ay = Math.abs(ny);
        const az = Math.abs(nz);

        if (ax >= ay && ax >= az) {
            uv.setXY(i, -Math.sign(nx) * z / meters, y / meters);
        } else if (ay >= az) {
            uv.setXY(i, x / meters, -Math.sign(ny) * z / meters);
        } else {
            uv.setXY(i, Math.sign(nz) * x / meters, y / meters);
        }
    }
    uv.needsUpdate = true;
}

export function mountPlant(parent, plant) {
    const leaves = plant?.getObjectByName('potted_plant_02_leaves');
    if (!leaves?.isMesh) return null;

    for (const child of parent.children) child.visible = false;
    plant.scale.setScalar(0.54);
    parent.add(plant);
    const material = leaves.material;
    material.emissive.set('#ffba69');
    material.emissiveMap = material.map;
    material.emissiveIntensity = 0;

    const source = leaves.geometry;
    // The installed Potted Plant 02 scan contains separate, contiguous leaf islands.
    const shoots = [];
    if (source.index?.count === 10692 * 3) {
        const definitions = [
            [4596, 320, -0.13, 0.65, 0.09, -0.13],
            [7236, 320, 0.12, 0.67, 0.06, 0.37],
            [7556, 304, -0.025, 0.74, -0.075, -0.31],
        ];
        const stemGeometry = new THREE.CylinderGeometry(0.006, 0.009, 1, 8);
        const stemMaterial = new THREE.MeshStandardMaterial({ color: '#526a3c', roughness: 0.8 });
        const up = new THREE.Vector3(0, 1, 0);
        for (const [first, count, x, y, z, yaw] of definitions) {
            const piece = new THREE.BufferGeometry();
            for (const [name, attribute] of Object.entries(source.attributes)) {
                piece.setAttribute(name, attribute);
            }
            piece.setIndex(new THREE.BufferAttribute(
                source.index.array.slice(first * 3, (first + count) * 3), 1
            ));
            const blade = piece.toNonIndexed();
            const points = blade.attributes.position;
            let base = 0;
            for (let i = 1; i < points.count; i++) {
                if (points.getY(i) < points.getY(base)) base = i;
            }
            blade.translate(-points.getX(base), -points.getY(base), -points.getZ(base));
            const shoot = new THREE.Mesh(blade, material);
            shoot.position.set(x, y, z);
            shoot.rotation.y = yaw;
            shoot.castShadow = shoot.receiveShadow = true;
            shoot.visible = false;
            const stem = new THREE.Mesh(stemGeometry, stemMaterial);
            stem.castShadow = true;
            stem.visible = false;
            const stemStart = new THREE.Vector3(x * 0.23, y - 0.16, z * 0.23);
            const end = new THREE.Vector3(x, y, z);
            const distance = end.distanceTo(stemStart);
            stem.quaternion.setFromUnitVectors(up, end.clone().sub(stemStart).normalize());
            plant.add(shoot, stem);
            shoots.push({ shoot, stem, stemStart, end, distance });
        }
    }

    return (seconds, lit) => {
        const growth = THREE.MathUtils.clamp(seconds / 3, 0, 1);
        leaves.scale.set(1 + 0.04 * growth, 1 + 0.07 * growth, 1 + 0.04 * growth);
        material.emissiveIntensity = lit ? 0.19 + 0.47 * growth : 0;
        for (const [index, { shoot, stem, stemStart, end, distance }] of shoots.entries()) {
            const part = THREE.MathUtils.smoothstep(seconds, index + 0.13, index + 0.93);
            shoot.visible = stem.visible = part > 0.001;
            shoot.position.lerpVectors(stemStart, end, part);
            stem.position.lerpVectors(stemStart, end, part * 0.5);
            stem.scale.y = distance * part;
            shoot.scale.set(0.85 * part, 0.35 + 0.80 * part, 0.88 * part);
            shoot.rotation.z = (index % 2 ? -1 : 1) * (1 - part) * 0.55;
        }
    };
}
