import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Available 3D pixel-letter models in /public/assets/3D/*.glb
 */
const DEFAULT_HERO_WORD = 'KYORO.DEV';
const SUPPORTED_LETTERS = new Set(['A', 'D', 'E', 'G', 'K', 'N', 'O', 'P', 'R', 'V', 'Y', '.']);

interface LetterInstance {
  pivot: THREE.Group;
  edgeMaterials: THREE.LineBasicMaterial[];
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  phase: number;
  hoverAmount: number;
}

const EDGE_IDLE_COLOR = new THREE.Color('#eef4f7');
const EDGE_HOVER_COLOR = new THREE.Color('#37c13e');

function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget | null {
  let pmrem: THREE.PMREMGenerator | null = null;
  let roomEnv: RoomEnvironment | null = null;
  const extraDisposables: Array<{ dispose: () => void }> = [];

  try {
    pmrem = new THREE.PMREMGenerator(renderer);

    roomEnv = new RoomEnvironment();

    // Add front-facing studio softboxes behind the camera (+Z) so flat extruded pixel-letter
    // front faces catch crisp metallic reflections instead of reflecting dark room walls.
    const panelGeo = new THREE.PlaneGeometry(14, 5.5);
    extraDisposables.push(panelGeo);

    const upperSoftboxMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 2.55, 2.7),
      side: THREE.DoubleSide,
    });
    const upperSoftbox = new THREE.Mesh(panelGeo, upperSoftboxMat);
    upperSoftbox.position.set(-2.5, 4.2, 12);
    upperSoftbox.lookAt(0, 0, 0);
    roomEnv.add(upperSoftbox);
    extraDisposables.push(upperSoftboxMat);

    const lowerSoftboxMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.15, 1.3, 1.4),
      side: THREE.DoubleSide,
    });
    const lowerSoftbox = new THREE.Mesh(panelGeo, lowerSoftboxMat);
    lowerSoftbox.position.set(3.5, -3.2, 11);
    lowerSoftbox.lookAt(0, 0, 0);
    roomEnv.add(lowerSoftbox);
    extraDisposables.push(lowerSoftboxMat);

    // Emerald rim accent card matching KYORODEV's #37c13e palette
    const rimGeo = new THREE.PlaneGeometry(10, 10);
    const rimMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.35, 2.2, 0.72),
      side: THREE.DoubleSide,
    });
    const rimCard = new THREE.Mesh(rimGeo, rimMat);
    rimCard.position.set(9.5, 2.0, -5.5);
    rimCard.lookAt(0, 0, 0);
    roomEnv.add(rimCard);
    extraDisposables.push(rimGeo, rimMat);

    const target = pmrem.fromScene(roomEnv, 0.035);
    return target;
  } catch (err) {
    console.warn('[heroLetters] Studio PMREM environment unavailable, using direct lighting fallback:', err);
    return null;
  } finally {
    extraDisposables.forEach((d) => d.dispose());
    roomEnv?.dispose();
    pmrem?.dispose();
  }
}

export function mountHeroLetters(container: HTMLElement): (() => void) | null {
  const canvas = container.querySelector<HTMLCanvasElement>('[data-hero-canvas]');
  if (!canvas) return null;

  const rawWord = (container.dataset.heroWord || DEFAULT_HERO_WORD).toUpperCase();
  const filteredWord = rawWord
    .split('')
    .filter((ch) => SUPPORTED_LETTERS.has(ch))
    .join('');
  const heroWord = filteredWord.length > 0 ? filteredWord : DEFAULT_HERO_WORD;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: true,
      });
    } catch (err) {
      console.warn('[heroLetters] Unable to initialize WebGL context:', err);
      return null;
    }
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();

  const envTarget = createStudioEnvironment(renderer);
  if (envTarget) {
    scene.environment = envTarget.texture;
  }

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 120);
  camera.position.set(0, 0, 9.2);
  camera.lookAt(0, 0, 0);

  // Direct lights tuned so flat-faced pixel extrusions stay crisp and luminous even without IBL
  const hemiLight = new THREE.HemisphereLight(0xf2f7ff, 0x16241b, 1.35);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffffff, 2.5);
  keyLight.position.set(3.5, 4.8, 7.5);
  scene.add(keyLight);

  const frontFillLight = new THREE.DirectionalLight(0xd4e6ff, 1.35);
  frontFillLight.position.set(-4.5, -1.8, 6.5);
  scene.add(frontFillLight);

  const rimLight = new THREE.DirectionalLight(0x37c13e, 2.1);
  rimLight.position.set(0.8, 2.8, -5.5);
  scene.add(rimLight);

  const wordGroup = new THREE.Group();
  scene.add(wordGroup);

  // Satin-chrome material balanced for low-poly flat faces + sharp 90deg extrusions
  const sharedMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#e6edf2'),
    metalness: 0.58,
    roughness: 0.24,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.35,
    emissive: new THREE.Color('#0c1710'),
    emissiveIntensity: 0.4,
    side: THREE.DoubleSide,
  });

  const letters: LetterInstance[] = [];
  const pickMeshes: THREE.Object3D[] = [];
  const disposableGeometries = new Set<THREE.BufferGeometry>();
  const disposableMaterials = new Set<THREE.Material>();
  const loader = new GLTFLoader();

  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;

  const targetHeight = 1.05;
  const uniqueChars = [...new Set(heroWord.split(''))];

  const loadNormalizedTemplate = async (char: string): Promise<{ group: THREE.Group; width: number }> => {
    const fileKey = char === '.' ? 'dot' : char;
    const url = `${normalizedBase}assets/3D/${fileKey}.glb`;
    const gltf = await loader.loadAsync(url);
    const raw = gltf.scene;

    // Auto-detect Blender flat-lying exports (e.g. D.glb) vs upright exports (E.glb, V.glb).
    // dot.glb is already upright with deeper Z extrusion (0.15 > 0.10), so skip the flip check for '.'.
    raw.updateMatrixWorld(true);
    const initialBox = new THREE.Box3().setFromObject(raw);
    const initialSize = initialBox.getSize(new THREE.Vector3());

    if (char !== '.' && initialSize.z > initialSize.y * 1.4) {
      raw.rotation.x += Math.PI / 2;
      raw.updateMatrixWorld(true);
    }

    // Center geometry at origin and normalize uniform font scale (preserve relative pixel scale for '.')
    const box = new THREE.Box3().setFromObject(raw);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    const referenceHeight = char === '.' ? 0.5 : size.y;
    const scale = referenceHeight > 0.001 ? targetHeight / referenceHeight : 1;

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
        if (mesh.geometry) {
          disposableGeometries.add(mesh.geometry);
        }
      }
    });

    wrapper.updateMatrixWorld(true);
    const finalSize = new THREE.Box3().setFromObject(wrapper).getSize(new THREE.Vector3());
    return { group: wrapper, width: finalSize.x };
  };

  let destroyed = false;
  let totalWordWidth = 8.2;

  // Subtle sculptural stagger & tilt across letters
  const yStagger = [0.065, -0.045, 0.04, -0.055, 0.045, 0, -0.05, 0.05, -0.04];
  const zTilt = [-0.06, 0.045, -0.04, 0.055, -0.045, 0.03, -0.05, 0.045, -0.055];
  const yTurn = [0.14, -0.1, 0.11, -0.13, 0.1, 0.08, -0.12, 0.11, -0.14];

  const getStageSize = () => {
    const rect = canvas.getBoundingClientRect();
    const width = canvas.clientWidth || rect.width || container.clientWidth;
    const height = canvas.clientHeight || rect.height || container.clientHeight;
    return { width: Math.round(width), height: Math.round(height) };
  };

  const fitCamera = () => {
    const { width, height } = getStageSize();
    if (width <= 0 || height <= 0) return false;

    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);

    const vFovRad = THREE.MathUtils.degToRad(camera.fov);
    const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * camera.aspect);

    const hPadding = width < 720 ? 1.12 : 1.44;
    const vPadding = width < 720 ? 3.2 : 4.2;
    const neededZH = (totalWordWidth * hPadding) / (2 * Math.tan(hFovRad / 2));
    // Ensure vertical breathing room for top & bottom perimeter windows
    const neededZV = (targetHeight * vPadding) / (2 * Math.tan(vFovRad / 2));

    const z = THREE.MathUtils.clamp(Math.max(neededZH, neededZV), 5.0, 48);
    const visibleHeight = 2 * z * Math.tan(vFovRad / 2);

    // Position KYORO.DEV slightly above optical center on both desktop and mobile
    wordGroup.position.y = (width < 720 ? 0.07 : 0.035) * visibleHeight;
    camera.position.set(0, 0, z);
    camera.lookAt(0, 0, 0);
    return true;
  };

  const renderOnce = () => {
    if (destroyed) return;
    renderer.render(scene, camera);
  };

  const pointer = new THREE.Vector2(0, 0);
  const smoothPointer = new THREE.Vector2(0, 0);
  const raycaster = new THREE.Raycaster();
  let hoveredIndex = -1;
  let pointerInside = false;

  const onPointerMove = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    pointer.x = THREE.MathUtils.clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    pointer.y = THREE.MathUtils.clamp(-((e.clientY - rect.top) / rect.height) * 2 + 1, -1, 1);
    pointerInside = true;

    // Only raycast individual letters when pointer is directly over the canvas (not over UI windows)
    if (e.target === canvas && pickMeshes.length > 0) {
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickMeshes, false);
      hoveredIndex = hits.length > 0 ? (hits[0].object.userData.letterIndex ?? -1) : -1;
      canvas.style.cursor = hoveredIndex >= 0 ? 'pointer' : 'default';
    } else {
      hoveredIndex = -1;
      canvas.style.cursor = 'default';
    }
  };

  const onPointerLeave = () => {
    pointerInside = false;
    hoveredIndex = -1;
    pointer.set(0, 0);
    canvas.style.cursor = 'default';
  };

  const onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      hoveredIndex = -1;
      pointerInside = false;
      pointer.set(0, 0);
    }
  };

  container.addEventListener('pointermove', onPointerMove);
  container.addEventListener('pointerleave', onPointerLeave);
  container.addEventListener('pointercancel', onPointerLeave);
  container.addEventListener('pointerup', onPointerUp);

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let isInView = true;
  let isDocVisible = !document.hidden;
  let rafId = 0;
  let startTime = performance.now();
  let lastTime = startTime;

  const cancelLoop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const tick = (now: number) => {
    rafId = 0;
    if (destroyed || reducedMotion || !isInView || !isDocVisible) return;

    const dt = Math.max(0, Math.min((now - lastTime) / 1000, 0.05));
    const elapsed = Math.max(0, (now - startTime) * 0.001);
    lastTime = now;

    const targetX = pointerInside ? pointer.x : 0;
    const targetY = pointerInside ? pointer.y : 0;
    smoothPointer.x += (targetX - smoothPointer.x) * (1 - Math.exp(-5.5 * dt));
    smoothPointer.y += (targetY - smoothPointer.y) * (1 - Math.exp(-5.5 * dt));

    // Gentle whole-word parallax response
    wordGroup.rotation.y = smoothPointer.x * 0.22;
    wordGroup.rotation.x = -smoothPointer.y * 0.14;

    for (let i = 0; i < letters.length; i++) {
      const item = letters[i];
      const targetHover = hoveredIndex === i ? 1 : 0;
      item.hoverAmount += (targetHover - item.hoverAmount) * (1 - Math.exp(-9.5 * dt));

      const bobY = Math.sin(elapsed * 1.35 + item.phase) * 0.055;
      const swayZ = Math.cos(elapsed * 0.95 + item.phase) * 0.032;

      item.pivot.position.set(
        item.basePos.x,
        item.basePos.y + bobY + item.hoverAmount * 0.16,
        item.basePos.z + item.hoverAmount * 0.34
      );
      item.pivot.rotation.set(
        item.baseRot.x - item.hoverAmount * 0.12,
        item.baseRot.y + item.hoverAmount * 0.45,
        item.baseRot.z + swayZ
      );

      for (let j = 0; j < item.edgeMaterials.length; j++) {
        const edgeMat = item.edgeMaterials[j];
        edgeMat.color.copy(EDGE_IDLE_COLOR).lerp(EDGE_HOVER_COLOR, item.hoverAmount);
        edgeMat.opacity = 0.22 + item.hoverAmount * 0.58;
      }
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

  Promise.all(uniqueChars.map(async (ch) => [ch, await loadNormalizedTemplate(ch)] as const))
    .then((entries) => {
      if (destroyed) return;
      const templates = new Map(entries);
      const chars = heroWord.split('');
      const gapAfter = (idx: number) =>
        idx >= chars.length - 1
          ? 0
          : chars[idx] === '.' || chars[idx + 1] === '.'
            ? 0.095
            : 0.145;

      const widths = chars.map((c) => templates.get(c)?.width ?? 1.0);
      totalWordWidth = widths.reduce((sum, w, idx) => sum + w + gapAfter(idx), 0);

      let cursorX = -totalWordWidth / 2;

      chars.forEach((char, idx) => {
        const tpl = templates.get(char);
        if (!tpl) return;

        const isDot = char === '.';
        const w = widths[idx];
        const x = cursorX + w / 2;
        cursorX += w + gapAfter(idx);

        const clone = tpl.group.clone(true);
        const pivot = new THREE.Group();
        pivot.add(clone);

        const basePos = new THREE.Vector3(
          x,
          isDot ? -targetHeight * 0.4 : yStagger[idx % yStagger.length],
          isDot ? 0.04 : idx % 2 === 0 ? 0.12 : -0.08
        );
        const baseRot = new THREE.Euler(
          isDot ? 0.02 : idx % 2 === 0 ? 0.06 : -0.05,
          isDot ? 0.08 : yTurn[idx % yTurn.length],
          isDot ? 0.03 : zTilt[idx % zTilt.length]
        );

        pivot.position.copy(basePos);
        pivot.rotation.copy(baseRot);
        pivot.userData.letterIndex = idx;

        const edgeMaterials: THREE.LineBasicMaterial[] = [];

        clone.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.userData.letterIndex = idx;
            pickMeshes.push(mesh);

            // Crisp architectural wireframe accent along hard 3D pixel edges
            const edgeGeo = new THREE.EdgesGeometry(mesh.geometry, 32);
            const edgeMat = new THREE.LineBasicMaterial({
              color: EDGE_IDLE_COLOR.clone(),
              transparent: true,
              opacity: 0.22,
              depthWrite: false,
            });
            const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
            edgeLines.raycast = () => {};
            mesh.add(edgeLines);

            disposableGeometries.add(edgeGeo);
            disposableMaterials.add(edgeMat);
            edgeMaterials.push(edgeMat);
          }
        });

        wordGroup.add(pivot);
        letters.push({
          pivot,
          edgeMaterials,
          basePos,
          baseRot,
          phase: idx * 0.95,
          hoverAmount: 0,
        });
      });

      fitCamera();
      renderOnce();
      scheduleLoop();
    })
    .catch((err) => {
      console.error('[heroLetters] Failed to load hero 3D letters:', err);
    });

  const ro = new ResizeObserver(() => {
    if (fitCamera()) {
      renderOnce();
    }
  });
  ro.observe(canvas);
  ro.observe(container);

  const io = new IntersectionObserver(
    ([entry]) => {
      isInView = entry.isIntersecting;
      if (isInView) scheduleLoop();
      else cancelLoop();
    },
    { threshold: 0.02 }
  );
  io.observe(container);

  const onVisibility = () => {
    isDocVisible = !document.hidden;
    if (isDocVisible) scheduleLoop();
    else cancelLoop();
  };
  document.addEventListener('visibilitychange', onVisibility);

  const onContextLost = (e: Event) => {
    e.preventDefault();
    cancelLoop();
  };
  const onContextRestored = () => {
    fitCamera();
    renderOnce();
    scheduleLoop();
  };
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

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
    container.removeEventListener('pointermove', onPointerMove);
    container.removeEventListener('pointerleave', onPointerLeave);
    container.removeEventListener('pointercancel', onPointerLeave);
    container.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
    disposableGeometries.forEach((g) => g.dispose());
    disposableMaterials.forEach((m) => m.dispose());
    sharedMaterial.dispose();
    envTarget?.dispose();
    renderer.dispose();
  };
}
