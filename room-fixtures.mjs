import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

function mesh(parent, geometry, material, x, y, z) {
    const part = new THREE.Mesh(geometry, material);
    part.position.set(x, y, z);
    part.castShadow = part.receiveShadow = true;
    parent.add(part);
    return part;
}

export function addRoomBox(parent, size, center, material, bevel = 0.008) {
    const radius = Math.min(bevel, Math.min(...size) * 0.44);
    const geometry = radius
        ? new RoundedBoxGeometry(...size, 2, radius)
        : new THREE.BoxGeometry(...size);
    return mesh(parent, geometry, material, ...center);
}

function createMirrorSurface(geometry) {
    const target = new THREE.WebGLRenderTarget(256, 512, { type: THREE.HalfFloatType });
    const camera = new THREE.OrthographicCamera();
    camera.layers.enable(1);
    const textureMatrix = new THREE.Matrix4();
    const shader = Reflector.ReflectorShader;
    const uniforms = THREE.UniformsUtils.clone(shader.uniforms);
    uniforms.color.value = new THREE.Color('#b5c4d4');
    uniforms.tDiffuse.value = target.texture;
    uniforms.textureMatrix.value = textureMatrix;
    const surface = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
        uniforms,
        vertexShader: shader.vertexShader,
        fragmentShader: shader.fragmentShader,
    }));

    const origin = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const eye = new THREE.Vector3();
    const direction = new THREE.Vector3();
    const look = new THREE.Vector3();
    const orientation = new THREE.Quaternion();
    const plane = new THREE.Plane();
    const clip = new THREE.Vector4();
    const corner = new THREE.Vector4();
    const inverse = new THREE.Matrix4();
    const bias = new THREE.Matrix4().set(
        0.5, 0, 0, 0.5,
        0, 0.5, 0, 0.5,
        0, 0, 0.5, 0.5,
        0, 0, 0, 1,
    );

    surface.onBeforeRender = (renderer, scene, viewer) => {
        surface.getWorldPosition(origin);
        surface.getWorldQuaternion(orientation);
        normal.set(0, 0, 1).applyQuaternion(orientation);
        viewer.getWorldPosition(eye).sub(origin);
        if (eye.dot(normal) <= 0) return;

        camera.position.copy(eye.reflect(normal).add(origin));
        viewer.getWorldDirection(direction).reflect(normal);
        viewer.getWorldQuaternion(orientation);
        camera.up.set(0, 1, 0).applyQuaternion(orientation).reflect(normal);
        camera.lookAt(look.copy(camera.position).add(direction));
        camera.updateMatrixWorld(true);
        camera.projectionMatrix.copy(viewer.projectionMatrix);
        textureMatrix.copy(bias).multiply(camera.projectionMatrix)
            .multiply(camera.matrixWorldInverse).multiply(surface.matrixWorld);

        // Calculate the oblique near plane using the full orthographic projection.
        plane.setFromNormalAndCoplanarPoint(normal, origin).applyMatrix4(camera.matrixWorldInverse);
        clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
        inverse.copy(camera.projectionMatrix).invert();
        corner.set(Math.sign(clip.x), Math.sign(clip.y), 1, 1).applyMatrix4(inverse);
        const denominator = clip.dot(corner);
        if (Math.abs(denominator) < 0.00001) return;
        clip.multiplyScalar(2 / denominator);
        const projection = camera.projectionMatrix.elements;
        projection[2] = clip.x - projection[3];
        projection[6] = clip.y - projection[7];
        projection[10] = clip.z - projection[11];
        projection[14] = clip.w - projection[15] - 0.0002;
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

        const previous = renderer.getRenderTarget();
        const shadows = renderer.shadowMap.autoUpdate;
        surface.visible = false;
        try {
            renderer.shadowMap.autoUpdate = false;
            renderer.setRenderTarget(target);
            renderer.state.buffers.depth.setMask(true);
            if (!renderer.autoClear) renderer.clear();
            renderer.render(scene, camera);
        } finally {
            renderer.setRenderTarget(previous);
            renderer.shadowMap.autoUpdate = shadows;
            surface.visible = true;
        }
    };
    return surface;
}

export function addFloorMirror(parent, night, reflect = true) {
    const hinge = new THREE.Group();
    parent.add(hinge);
    const frame = night.frame;

    // The fixed base carries two bearings so the tall mirror can fold into the floor.
    for (const x of [-0.30, 0.30]) {
        addRoomBox(parent, [0.095, 0.038, 0.32], [x, 0.02, -0.09], frame);
        addRoomBox(parent, [0.077, 0.11, 0.072], [x, 0.067, 0], frame);
    }
    hinge.position.y = 0.07;
    addRoomBox(hinge, [0.70, 1.66, 0.033], [0, 0.83, -0.019], frame, 0.013);
    for (const side of [-1, 1]) {
        addRoomBox(hinge, [0.027, 1.66, 0.040], [side * 0.342, 0.83, 0.009], frame);
        addRoomBox(hinge, [0.70, 0.027, 0.040], [0, 0.83 + side * 0.82, 0.009], frame);
    }

    const glass = new THREE.PlaneGeometry(0.656, 1.609);
    const surface = reflect ? createMirrorSurface(glass) : new THREE.Mesh(glass, night.mirror);
    surface.position.set(0, 0.83, 0.006);
    hinge.add(surface);
    if (reflect) {
        // The viewer sees a cutaway. In the reflection, the fourth wall is still in place.
        const reflectedWall = new THREE.Group();
        parent.parent.add(reflectedWall);
        const plaster = new THREE.MeshBasicMaterial({ color: '#56687b' });
        const cupboard = new THREE.MeshBasicMaterial({ color: '#708398' });
        addRoomBox(reflectedWall, [0.12, 3.50, 3.96], [3.54, 0.59, 1.39], plaster, 0);
        for (const z of [1.66, 2.23, 2.80]) {
            addRoomBox(reflectedWall, [0.055, 2.38, 0.53], [3.435, 0.10, z], cupboard, 0.014);
            addRoomBox(reflectedWall, [0.075, 0.23, 0.027], [3.40, 0.02, z + 0.16], frame);
        }
        reflectedWall.traverse((object) => {
            object.layers.set(1);
            object.castShadow = object.receiveShadow = false;
        });
    }
    return hinge;
}

export function addPlanterLift(parent, night) {
    const anchor = new THREE.Vector3(-0.87, -1, 1.59);
    const length = 1;
    const depth = 0.94;
    const steel = night.material('#c39465');
    const pinMetal = night.material('#c49657', { metalness: 0.54 });
    const base = night.frame;

    addRoomBox(parent, [2.24, 0.12, 1.16],
        [anchor.x + length, -1.091, anchor.z], base, 0.025);
    const boards = Array.from({ length: 2 }, () => {
        const board = addRoomBox(parent, [length, 0.09, depth], [0, 0, 0], steel, 0.02);
        night.addMachining(board, length, depth, 0.045);
        return board;
    });
    const pinGeometry = new THREE.CylinderGeometry(0.058, 0.058, 1.01, 24);
    const pins = Array.from({ length: 3 }, () => {
        const pin = mesh(parent, pinGeometry, pinMetal, 0, 0, 0);
        pin.rotation.x = Math.PI / 2;
        return pin;
    });
    pins[0].position.copy(anchor);

    // Two bearing ears pick up the hinge pin. The pot rests on the shelf and its rim.
    const shelf = new THREE.Group();
    parent.add(shelf);
    for (const z of [-0.185, 0.185]) {
        const bearing = mesh(shelf, new THREE.CylinderGeometry(0.062, 0.062, 0.06, 20),
            pinMetal, 0, 0, z);
        bearing.rotation.x = Math.PI / 2;
        addRoomBox(shelf, [0.14, 0.045, 0.07], [0, 0.038, z], base);
    }
    mesh(shelf, new THREE.CylinderGeometry(0.229, 0.206, 0.04, 40), steel, 0, 0.050, 0);
    const lip = mesh(shelf, new THREE.TorusGeometry(0.184, 0.012, 8, 42),
        pinMetal, 0, 0.074, 0);
    lip.rotation.x = Math.PI / 2;

    const plant = new THREE.Group();
    plant.position.y = 0.071;
    shelf.add(plant);
    const scanGrowth = night.addScannedPlant(plant);
    const leafMaterial = night.material('#527b58', {
        roughness: 0.76, emissive: '#ffa565', emissiveIntensity: 0, side: THREE.DoubleSide,
    });
    const blades = [];

    if (!scanGrowth) {
        mesh(plant, new THREE.CylinderGeometry(0.126, 0.085, 0.19, 24),
            night.material('#a56b50'), 0, 0.095, 0);
        mesh(plant, new THREE.CylinderGeometry(0.009, 0.015, 0.24, 12),
            leafMaterial, 0, 0.27, 0);
        const profile = new THREE.Shape();
        profile.moveTo(0, 0);
        profile.quadraticCurveTo(0.13, 0.095, 0, 0.22);
        profile.quadraticCurveTo(-0.11, 0.11, 0, 0);
        const blade = new THREE.ShapeGeometry(profile, 24);
        for (let i = 0; i < 6; i++) {
            const leaf = mesh(plant, blade, leafMaterial, 0, 0.23 + i * 0.021, 0);
            leaf.rotation.set(0.22, i * 1.52, (i % 2 ? 1 : -1) * 0.83);
            blades.push(leaf);
        }
    }

    function update(angle) {
        const half = THREE.MathUtils.degToRad(angle * 0.5);
        const dx = length * Math.cos(half);
        const dy = length * Math.sin(half);
        for (const [i, direction] of [1, -1].entries()) {
            boards[i].position.set(anchor.x + dx * (i + 0.5), anchor.y + dy * 0.5, anchor.z);
            boards[i].rotation.z = half * direction;
        }
        pins[1].position.set(anchor.x + dx, anchor.y + dy, anchor.z);
        pins[2].position.set(anchor.x + 2 * dx, anchor.y, anchor.z);
        shelf.position.copy(pins[1].position);
    }

    function grow(seconds, lit = seconds > 0) {
        if (scanGrowth) {
            scanGrowth(seconds, lit);
            return;
        }
        leafMaterial.emissiveIntensity = lit ? 0.28 : 0;
        for (const [i, leaf] of blades.entries()) {
            const growth = i < 3 ? 0.73 : THREE.MathUtils.clamp(seconds - (i - 3), 0, 1);
            leaf.visible = growth > 0;
            leaf.scale.setScalar(growth);
        }
    }

    update(0);
    grow(0);
    return { anchor, length, shelf, plant, update, grow };
}
