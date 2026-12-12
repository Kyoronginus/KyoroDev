import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Temporary hero text — swap this string later using any letters present in /public/assets/3D/*.glb
 * (currently available: A, D, E, G, N, P, R, V).
 */
const HERO_WORD = 'DEVDEV';

interface LetterInstance {
  pivot: THREE.Group;
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  phase: number;
  hoverAmount: number;
}

export function mountHeroLetters(container: HTMLElement): (() => void) | null {
  const canvas = container.querySelector<HTMLCanvasElement>('[data-hero-canvas]');
  if (!canvas) return null;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    return null;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();

  // Studio environment reflections for sculpted liquid-chrome / metallic letters
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 0.15, 7.6);

  // Calibrated three-point studio lights + subtle Kyororoom emerald rim
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(4, 6, 6);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xc8dcf5, 1.3);
  fillLight.position.set(-5, -2, 4);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0x52df7a, 1.25);
  rimLight.position.set(0, 3.5, -5);
  scene.add(rimLight);

  const wordGroup = new THREE.Group();
  scene.add(wordGroup);

  const sharedMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#dfe6ea'),
    metalness: 0.9,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.45,
    side: THREE.DoubleSide,
  });

  const letters: LetterInstance[] = [];
  const pickMeshes: THREE.Object3D[] = [];
  const loader = new GLTFLoader();

  // Load each unique letter GLB once, normalize upright orientation & center pivot
  const uniqueChars = [...new Set(HERO_WORD.split(''))];

  const loadNormalizedTemplate = async (char: string): Promise<{ group: THREE.Group; width: number }> => {
    const gltf = await loader.loadAsync(`/assets/3D/${char}.glb`);
    const raw = gltf.scene;

    // Auto-detect Blender flat-lying exports (e.g. D.glb) vs upright exports (E.glb, V.glb)
    raw.updateMatrixWorld(true);
    const initialBox = new THREE.Box3().setFromObject(raw);
    const initialSize = initialBox.getSize(new THREE.Vector3());

    if (initialSize.z > initialSize.y * 1.4) {
      raw.rotation.x += Math.PI / 2;
      raw.updateMatrixWorld(true);
    }

    // Center geometry at origin and normalize uniform target height
    const box = new THREE.Box3().setFromObject(raw);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    const targetHeight = 1.25;
    const scale = size.y > 0.001 ? targetHeight / size.y : 1;

    const wrapper = new THREE.Group();
    raw.position.sub(center);
    wrapper.add(raw);
    wrapper.scale.setScalar(scale);

    wrapper.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.material = sharedMaterial;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      }
    });

    wrapper.updateMatrixWorld(true);
    const finalSize = new THREE.Box3().setFromObject(wrapper).getSize(new THREE.Vector3());
    return { group: wrapper, width: finalSize.x };
  };

  let destroyed = false;
  let totalWordWidth = 6.2;

  // Playful staggered y-offsets and subtle sculptural rotations echoing the reference wordmark
  const yStagger = [0.16, -0.1, 0.08, -0.14, 0.12, -0.06];
  const zTilt = [-0.1, 0.07, -0.06, 0.09, -0.07, 0.08];
  const yTurn = [0.18, -0.12, 0.14, -0.16, 0.12, -0.18];

  Promise.all(uniqueChars.map(async (ch) => [ch, await loadNormalizedTemplate(ch)] as const))
    .then((entries) => {
      if (destroyed) return;
      const templates = new Map(entries);
      const chars = HERO_WORD.split('');
      const gap = 0.2;

      const widths = chars.map((c) => templates.get(c)?.width ?? 0.9);
      totalWordWidth = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, chars.length - 1);

      let cursorX = -totalWordWidth / 2;

      chars.forEach((char, idx) => {
        const tpl = templates.get(char);
        if (!tpl) return;

        const w = widths[idx];
        const x = cursorX + w / 2;
        cursorX += w + gap;

        const clone = tpl.group.clone(true);
        const pivot = new THREE.Group();
        pivot.add(clone);

        const basePos = new THREE.Vector3(x, yStagger[idx % yStagger.length], (idx % 2 === 0 ? 0.12 : -0.08));
        const baseRot = new THREE.Euler(
          (idx % 2 === 0 ? 0.06 : -0.05),
          yTurn[idx % yTurn.length],
          zTilt[idx % zTilt.length]
        );

        pivot.position.copy(basePos);
        pivot.rotation.copy(baseRot);
        pivot.userData.letterIndex = idx;

        clone.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.userData.letterIndex = idx;
            pickMeshes.push(obj);
          }
        });

        wordGroup.add(pivot);
        letters.push({
          pivot,
          basePos,
          baseRot,
          phase: idx * 0.95,
          hoverAmount: 0,
        });
      });

      fitCamera();
      renderOnce();
    })
    .catch((err) => {
      console.error('Failed to load hero 3D letters:', err);
    });

  // Fit camera distance cleanly across desktop & mobile aspect ratios
  const fitCamera = () => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width <= 0 || height <= 0) return;

    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);

    const vFovRad = THREE.MathUtils.degToRad(camera.fov);
    const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * camera.aspect);
    const padding = width < 768 ? 1.24 : 1.55;
    const neededZ = (totalWordWidth * padding) / (2 * Math.tan(hFovRad / 2));
    camera.position.z = THREE.MathUtils.clamp(neededZ, 6.2, 13.5);
  };

  const pointer = new THREE.Vector2(0, 0);
  const smoothPointer = new THREE.Vector2(0, 0);
  const raycaster = new THREE.Raycaster();
  let hoveredIndex = -1;
  let pointerInside = false;

  const onPointerMove = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    pointerInside = true;

    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pickMeshes, false);
    hoveredIndex = hits.length > 0 ? (hits[0].object.userData.letterIndex ?? -1) : -1;
    canvas.style.cursor = hoveredIndex >= 0 ? 'pointer' : 'default';
  };

  const onPointerLeave = () => {
    pointerInside = false;
    hoveredIndex = -1;
    pointer.set(0, 0);
    canvas.style.cursor = 'default';
  };

  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let isInView = true;
  let isDocVisible = !document.hidden;
  let rafId = 0;
  let startTime = performance.now();
  let lastTime = startTime;

  const renderOnce = () => {
    renderer.render(scene, camera);
  };

  const cancelLoop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const tick = (now: number) => {
    rafId = 0;
    if (destroyed || reducedMotion || !isInView || !isDocVisible) return;

    const dt = Math.min((now - lastTime) / 1000, 0.05);
    const elapsed = (now - startTime) * 0.001;
    lastTime = now;

    const targetX = pointerInside ? pointer.x : 0;
    const targetY = pointerInside ? pointer.y : 0;
    smoothPointer.x += (targetX - smoothPointer.x) * (1 - Math.exp(-5 * dt));
    smoothPointer.y += (targetY - smoothPointer.y) * (1 - Math.exp(-5 * dt));

    // Gentle whole-word parallax response
    wordGroup.rotation.y = smoothPointer.x * 0.22;
    wordGroup.rotation.x = -smoothPointer.y * 0.14;

    for (let i = 0; i < letters.length; i++) {
      const item = letters[i];
      const targetHover = hoveredIndex === i ? 1 : 0;
      item.hoverAmount += (targetHover - item.hoverAmount) * (1 - Math.exp(-9 * dt));

      const bobY = Math.sin(elapsed * 1.35 + item.phase) * 0.055;
      const swayZ = Math.cos(elapsed * 0.95 + item.phase) * 0.035;

      item.pivot.position.set(
        item.basePos.x,
        item.basePos.y + bobY + item.hoverAmount * 0.16,
        item.basePos.z + item.hoverAmount * 0.32
      );
      item.pivot.rotation.set(
        item.baseRot.x - item.hoverAmount * 0.12,
        item.baseRot.y + item.hoverAmount * 0.45,
        item.baseRot.z + swayZ
      );
    }

    renderer.render(scene, camera);
    rafId = requestAnimationFrame(tick);
  };

  const scheduleLoop = () => {
    if (!rafId && !destroyed && !reducedMotion && isInView && isDocVisible) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  };

  const ro = new ResizeObserver(() => {
    fitCamera();
    if (reducedMotion) renderOnce();
  });
  ro.observe(canvas);

  const io = new IntersectionObserver(
    ([entry]) => {
      isInView = entry.isIntersecting;
      if (isInView) scheduleLoop();
      else cancelLoop();
    },
    { threshold: 0.05 }
  );
  io.observe(container);

  const onVisibility = () => {
    isDocVisible = !document.hidden;
    if (isDocVisible) scheduleLoop();
    else cancelLoop();
  };
  document.addEventListener('visibilitychange', onVisibility);

  fitCamera();
  if (reducedMotion) {
    renderOnce();
  } else {
    scheduleLoop();
  }

  return () => {
    destroyed = true;
    cancelLoop();
    ro.disconnect();
    io.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    sharedMaterial.dispose();
    envTex.dispose();
    pmrem.dispose();
    renderer.dispose();
  };
}
