import { loadRoomAssets, mountPlant } from './room-assets.mjs';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

function surfaceTexture(kind) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const context = canvas.getContext('2d');
    const pixels = context.createImageData(256, 256);
    let seed = 47;

    for (let y = 0; y < 256; y++) {
        for (let x = 0; x < 256; x++) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            const grain = seed / 4294967296 - 0.5;
            const stains = Math.sin(x * 0.069 + Math.sin(y * 0.047)) * Math.cos(y * 0.055);
            let shade = 191 + stains * 24 + grain * 35;

            if (kind === 'steel') {
                shade = 193 + Math.sin(y * 1.81 + Math.sin(x * 0.015)) * 18 + grain * 14;
            } else if (kind === 'fabric') {
                shade = 196 + Math.sin(x * Math.PI / 2) * 19
                    + Math.cos(y * Math.PI / 2) * 17 + grain * 15;
            }

            const i = (y * 256 + x) * 4;
            pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = shade;
            pixels.data[i + 3] = 255;
        }
    }

    context.putImageData(pixels, 0, 0);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const bumpMap = new THREE.CanvasTexture(canvas);
    return { map, bumpMap };
}

function cityTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const context = canvas.getContext('2d');
    const sky = context.createLinearGradient(0, 0, 0, 512);
    sky.addColorStop(0, '#0e152b');
    sky.addColorStop(0.64, '#465278');
    sky.addColorStop(1, '#201b35');
    context.fillStyle = sky;
    context.fillRect(0, 0, 512, 512);

    const noise = (i) => {
        const value = Math.sin(i * 78.233 + 0.91) * 43758.5453;
        return value - Math.floor(value);
    };

    for (let layer = 0; layer < 3; layer++) {
        for (let i = -1; i < 14; i++) {
            const n = i + layer * 19;
            const x = i * 43 + noise(n * 4) * 23;
            const width = 23 + noise(n * 3 + 1) * 30;
            const top = 140 + noise(n * 9 + 7) * 195 + layer * 12;
            context.fillStyle = ['#343b59', '#242b44', '#181e31'][layer];
            context.fillRect(x, top, width, 512 - top);

            for (let row = 0; row < (512 - top) / 10; row++) {
                for (let column = 0; column < (width - 7) / 8; column++) {
                    const light = noise(n * 140 + row * 13 + column * 29);
                    if (light < 0.56) continue;
                    context.fillStyle = light > 0.94 ? '#f4b38f' : '#7fa6be';
                    context.globalAlpha = (light - 0.28) * 0.72;
                    context.fillRect(x + 4 + column * 8, top + 6 + row * 10, 3, 2);
                }
            }
            context.globalAlpha = 1;
        }
    }

    for (let i = 0; i < 118; i++) {
        const x = noise(i * 5 + 2) * 512;
        const y = noise(i * 6 + 4) * 512;
        const length = 6 + noise(i * 7 + 3) * 23;
        context.strokeStyle = `rgba(191, 219, 240, ${0.04 + noise(i * 8) * 0.18})`;
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x - 2, y + length);
        context.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.center.set(0.5, 0.5);
    return texture;
}

export async function createNightRoom(scene, renderer) {
    const scans = await loadRoomAssets();
    scene.background = new THREE.Color('#101722');
    const studio = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const reflection = pmrem.fromScene(studio, 0.08);
    scene.environment = reflection.texture;
    scene.environmentIntensity = 0.48;
    studio.dispose();
    pmrem.dispose();

    const concrete = surfaceTexture('concrete');
    const brushed = surfaceTexture('steel');
    const fabric = surfaceTexture('fabric');

    const palette = new Map();
    const groups = [
        [['#aab1a2'], scans.wall
            ? { ...scans.wall, color: '#afc0ce', roughness: 0.95, tileMeters: 2 }
            : { ...concrete, color: '#697580', roughness: 0.87, bumpScale: 0.018 }],
        [['#607d6a', '#607d6b'], { ...brushed, color: '#344653', roughness: 0.59, metalness: 0.32, bumpScale: 0.007 }],
        [['#594239', '#594138'], { ...brushed, color: '#252d38', roughness: 0.44, metalness: 0.48, bumpScale: 0.006 }],
        [['#a37450', '#a67750', '#c39465', '#6b9a88'], { ...brushed, color: '#546676', roughness: 0.38, metalness: 0.54, bumpScale: 0.006 }],
        [['#c49657', '#cd9a55', '#c49455', '#e4cfad'], { ...brushed, color: '#788794', roughness: 0.29, metalness: 0.65, bumpScale: 0.005 }],
        [['#b08963', '#a67e5b', '#b9916b', '#ad8563'], scans.floor
            ? { ...scans.floor, color: '#aebdc9', roughness: 0.92, tileMeters: 2 }
            : { ...concrete, color: '#49545f', roughness: 0.63, metalness: 0.18, bumpScale: 0.011 }],
        [['#b8a78f', '#e6dcc4', '#e5dac1'], { ...fabric, color: '#68747b', roughness: 0.93, bumpScale: 0.008 }],
        [['#a56b50'], { ...concrete, color: '#754b42', roughness: 0.78, bumpScale: 0.009 }],
    ];
    for (const [colors, finish] of groups) {
        for (const color of colors) palette.set(color, finish);
    }

    function material(color, options = {}) {
        const { tileMeters, ...finish } = palette.get(color) ?? {};
        const surface = new THREE.MeshStandardMaterial({
            color, roughness: 0.72, ...finish, ...options,
        });
        if (tileMeters) surface.userData.tileMeters = tileMeters;
        return surface;
    }

    const frame = material('#232e3a', { ...brushed, metalness: 0.62, roughness: 0.32 });
    const panel = material('#4b5b69', { ...brushed, metalness: 0.45, roughness: 0.47 });
    const black = material('#101720', { roughness: 0.74 });
    const sheet = material('#aab2b5', { ...fabric, roughness: 0.9, bumpScale: 0.007 });
    const quilt = material('#535f74', { ...fabric, roughness: 0.94, bumpScale: 0.009 });
    const cyan = new THREE.MeshBasicMaterial({ color: '#80e7f5' });
    const violet = new THREE.MeshBasicMaterial({ color: '#d18cda' });

    const city = new THREE.MeshBasicMaterial({ map: cityTexture(), toneMapped: false });
    const mirror = new THREE.MeshPhysicalMaterial({
        color: '#d6e8ef', metalness: 0.93, roughness: 0.12,
        envMapIntensity: 1.6, side: THREE.DoubleSide,
    });

    function put(parent, geometry, surface, position, shadow = true) {
        const object = new THREE.Mesh(geometry, surface);
        object.position.set(...position);
        object.castShadow = shadow;
        object.receiveShadow = shadow;
        parent.add(object);
        return object;
    }

    function block(parent, size, position, surface, bevel = 0.008, shadow = true) {
        const radius = Math.min(bevel, Math.min(...size) * 0.45);
        const geometry = radius > 0
            ? new RoundedBoxGeometry(...size, 2, radius)
            : new THREE.BoxGeometry(...size);
        return put(parent, geometry, surface, position, shadow);
    }

    function addBed(parent) {
        block(parent, [1.69, 0.13, 2.54], [0, -0.145, 0], frame, 0.018);
        for (const x of [-0.70, 0.70]) {
            for (const z of [-1.03, 1.03]) {
                block(parent, [0.12, 0.16, 0.14], [x, -0.285, z], frame, 0.012);
            }
            block(parent, [0.028, 0.075, 2.40], [x * 1.17, -0.085, 0], panel);
        }
        block(parent, [1.72, 0.82, 0.12], [0, 0.16, -1.26], frame, 0.020);
        for (const x of [-0.392, 0.392]) {
            block(parent, [0.765, 0.54, 0.075], [x, 0.26, -1.181], quilt, 0.032);
        }

        block(parent, [1.60, 0.22, 2.45], [0, 0.06, 0], sheet, 0.040);
        block(parent, [1.61, 0.029, 2.46], [0, 0.12, 0], sheet, 0.009);

        const drape = new THREE.PlaneGeometry(1.68, 1.72, 36, 38);
        drape.rotateX(-Math.PI / 2);
        const points = drape.attributes.position;
        for (let i = 0; i < points.count; i++) {
            const x = points.getX(i);
            const z = points.getZ(i);
            const edge = THREE.MathUtils.smoothstep(Math.abs(x), 0.67, 0.84);
            const ripples = Math.sin(x * 29 + z * 9) * 0.012 + Math.cos(z * 16 - x * 7) * 0.012;
            points.setXYZ(i, x, 0.267 + ripples - edge * 0.112, z + 0.34);
        }
        drape.computeVertexNormals();
        block(parent, [1.49, 0.07, 1.62], [0, 0.205, 0.34], quilt, 0.024);
        put(parent, drape, quilt, [0, 0, 0]).material.side = THREE.DoubleSide;

        const pillow = new THREE.SphereGeometry(1, 32, 20);
        const puff = pillow.attributes.position;
        const square = (value) => Math.sign(value) * Math.pow(Math.abs(value), 0.59);
        for (let i = 0; i < puff.count; i++) {
            const x = puff.getX(i);
            const y = puff.getY(i);
            const z = puff.getZ(i);
            puff.setXYZ(i, square(x) * 0.315,
                y * 0.089 * (0.9 + Math.sin(x * 7 + z * 5) * 0.12),
                square(z) * 0.226);
        }
        pillow.computeVertexNormals();
        put(parent, pillow, sheet, [-0.355, 0.242, -0.88]).rotation.y = -0.06;
        put(parent, pillow, sheet, [0.355, 0.242, -0.88]).rotation.y = 0.04;
    }

    function addArchitecture(parent, windowWall = parent) {
        for (const z of [0.16, 0.88, 1.60, 2.32, 3.04]) {
            block(parent, [0.032, 3.31, 0.042], [-3.462, 0.58, z], frame);
        }
        block(parent, [1.72, 0.41, 0.12], [-2.40, 1.26, -0.40], frame, 0.013);
        for (let row = 0; row < 5; row++) {
            block(parent, [1.52, 0.026, 0.012], [-2.40, 1.14 + row * 0.060, -0.335], black);
        }
        if (scans.lamp) {
            scans.lamp.position.set(-3.08, 0.84, -0.468);
            scans.lamp.traverse((object) => {
                if (!object.isMesh) return;
                if (object.material.emissiveMap) object.material.emissiveIntensity = 2.8;
                if (object.material.transmission > 0) {
                    object.material.transmission = 0;
                    object.material.roughness = 0.58;
                }
            });
            parent.add(scans.lamp);
            const bulb = new THREE.PointLight('#ffbe8f', 3.3, 2.5, 2);
            bulb.position.set(-3.08, 0.81, -0.23);
            parent.add(bulb);
        } else {
            block(parent, [1.47, 0.07, 0.14], [-2.40, 0.89, -0.37], panel);
            block(parent, [1.30, 0.014, 0.018], [-2.40, 0.865, -0.293], cyan, 0, false);
        }
        block(parent, [0.044, 1.03, 0.043], [-3.23, 1.69, -0.43], frame);
        block(parent, [1.12, 0.042, 0.043], [-2.68, 2.19, -0.43], frame);
        block(parent, [2.25, 0.023, 0.022], [0.87, -1.28, 3.39], cyan, 0, false);

        for (const offset of [-0.70, 0.70]) {
            block(windowWall, [0.035, 1.59, 0.035], [2.17 + offset, 0.28, -0.454], frame);
        }
        block(windowWall, [1.26, 0.017, 0.021], [2.17, 1.08, -0.428], violet, 0, false);

        const bedLight = new THREE.PointLight('#8cbdd8', 6.4, 4.2, 2);
        bedLight.position.set(-2.40, 0.94, -0.02);
        parent.add(bedLight);
        const windowLight = new THREE.PointLight('#b38be1', 5.8, 4.5, 2);
        windowLight.position.set(2.42, 1.12, -0.05);
        windowWall.add(windowLight);
    }

    function addMachining(parent, width, depth, top) {
        block(parent, [width * 0.84, 0.01, depth * 0.75], [0, top + 0.004, 0], panel);
        for (const x of [-width * 0.365, width * 0.365]) {
            for (const z of [-depth * 0.29, depth * 0.29]) {
                put(parent, new THREE.CylinderGeometry(0.021, 0.021, 0.013, 12),
                    frame, [x, top + 0.013, z], false);
            }
        }
        block(parent, [width * 0.70, 0.012, 0.019],
            [0, top + 0.009, depth * 0.46], cyan, 0, false);
    }

    const addScannedPlant = (parent) => mountPlant(parent, scans.plant);
    return { material, frame, city, mirror, addBed, addArchitecture, addMachining, addScannedPlant };
}
