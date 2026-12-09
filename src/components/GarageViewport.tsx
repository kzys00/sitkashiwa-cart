import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildKartMesh, detectSoftwareWebGL, disposeObject3D } from '../game/models';
import { createContactShadowTexture, createGarageFloorTexture } from '../game/textures';
import type { ChassisId, QualityMode, TireId } from '../game/types';

interface GarageViewportProps {
  chassisId: ChassisId;
  tireId: TireId;
  playerColor: string;
  quality: QualityMode;
}

export function GarageViewport({ chassisId, tireId, playerColor, quality }: GarageViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const turntableRef = useRef<THREE.Group | null>(null);
  const shadowTexRef = useRef<THREE.Texture | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);
  const isLightRef = useRef(quality === 'light');
  isLightRef.current = quality === 'light';

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const softwareGlRef = useRef(false);

  // Initialize Three.js Garage scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    softwareGlRef.current = isSoftwareGl;
    const lowPerf = isSoftwareGl || isLightRef.current;

    const renderer = new THREE.WebGLRenderer({
      antialias: !lowPerf,
      powerPreference: 'high-performance',
    });
    rendererRef.current = renderer;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.setPixelRatio(lowPerf ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = !lowPerf;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0F172A');
    scene.fog = new THREE.FogExp2('#0F172A', 0.025);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 1280) / (container.clientHeight || 720),
      0.1,
      120
    );
    camera.position.set(4.1, 2.45, 4.95);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.72, 0);
    controls.enablePan = false;
    controls.minDistance = 3.1;
    controls.maxDistance = 8.2;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minPolarAngle = 0.22;
    controls.enableDamping = !isSoftwareGl;
    controls.autoRotate = !isSoftwareGl;
    controls.autoRotateSpeed = 1.1;

    // 3-Point Garage Studio Lighting
    const hemi = new THREE.HemisphereLight('#BAE6FD', '#1E293B', 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFF7ED', 1.9);
    keyLight.position.set(5, 9, 6);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -6;
      keyLight.shadow.camera.right = 6;
      keyLight.shadow.camera.top = 6;
      keyLight.shadow.camera.bottom = -6;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#38BDF8', 0.95);
    rimLight.position.set(-6, 4, -5);
    scene.add(rimLight);

    // Garage Pit Floor & Turntable Plinth
    const maxAniso = lowPerf ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const floorTex = createGarageFloorTexture(maxAniso);
    const floorGeo = new THREE.PlaneGeometry(36, 36);
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.72,
      metalness: 0.15,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = !lowPerf;
    scene.add(floor);

    const plinthGeo = new THREE.CylinderGeometry(2.35, 2.55, 0.18, 36);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.42,
      metalness: 0.55,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = 0.09;
    plinth.receiveShadow = !lowPerf;
    scene.add(plinth);

    const ringGeo = new THREE.RingGeometry(2.22, 2.34, 40);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#F59E0B' });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.185;
    scene.add(ring);

    const wallMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.8 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(28, 9, 0.5), wallMat);
    backWall.position.set(0, 4.5, -7.5);
    scene.add(backWall);

    const ledMat = new THREE.MeshBasicMaterial({ color: '#F8FAFC' });
    for (const lx of [-3.5, 0, 3.5]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 0.25), ledMat);
      strip.position.set(lx, 5.2, 0);
      scene.add(strip);
    }

    const cabinetMat = new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.45, metalness: 0.35 });
    const cabinetL = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.8, 0.9), cabinetMat);
    cabinetL.position.set(-10.5, 0.9, -6.5);
    const cabinetR = cabinetL.clone();
    cabinetR.position.x = 10.5;
    scene.add(cabinetL, cabinetR);

    const turntable = new THREE.Group();
    turntable.position.y = 0.18;
    scene.add(turntable);
    turntableRef.current = turntable;

    const shadowTex = createContactShadowTexture();
    shadowTexRef.current = shadowTex;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (isSoftwareGl) {
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame(() => {
          if (disposed) return;
          renderDirty = false;
          controls.update();
          renderer.render(scene, camera);
          afterDraw(() => {
            renderBusy = false;
            if (renderDirty) requestRender();
          });
        });
      }
    };
    requestRenderRef.current = requestRender;

    const onControlChange = () => requestRender();
    controls.addEventListener('change', onControlChange);

    const tickGpu = () => {
      if (disposed) return;
      controls.update();
      renderer.render(scene, camera);
      frameId = requestAnimationFrame(tickGpu);
    };

    if (isSoftwareGl) {
      requestRender();
    } else {
      frameId = requestAnimationFrame(tickGpu);
    }

    const ro = new ResizeObserver(() => {
      if (disposed) return;
      const w = container.clientWidth || 1280;
      const h = container.clientHeight || 720;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      disposeObject3D(scene);
      envTex.dispose();
      floorTex.dispose();
      shadowTex.dispose();
      renderer.dispose();
      rendererRef.current = null;
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || softwareGlRef.current) return;
    const lowPerf = quality === 'light';
    renderer.setPixelRatio(lowPerf ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = !lowPerf;
  }, [quality]);

  // Rebuild kart mesh whenever 骨格 / タイヤ / color changes & dispose previous geometry
  useEffect(() => {
    const turntable = turntableRef.current;
    if (!turntable) return;

    while (turntable.children.length > 0) {
      const child = turntable.children[0];
      turntable.remove(child);
      disposeObject3D(child);
    }

    const rig = buildKartMesh(
      chassisId,
      tireId,
      playerColor,
      shadowTexRef.current ?? undefined,
      !softwareGlRef.current && quality !== 'light'
    );
    rig.root.rotation.y = Math.PI * 0.15;
    turntable.add(rig.root);
    requestRenderRef.current?.();
  }, [chassisId, tireId, playerColor, quality]);

  return (
    <div
      ref={mountRef}
      data-testid="garage-canvas"
      className="fixed inset-0 w-full h-full z-0"
    />
  );
}
