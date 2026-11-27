import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import { CohortStudent } from '../types';

// Pre-allocated scratch helpers (zero GC inside animation loop)
const _camTargetPos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

type CameraPreset = 'overview' | 'trajectory' | 'clusters' | 'core';

const PRESETS: Record<CameraPreset, { pos: [number, number, number]; look: [number, number, number]; label: string }> = {
  overview: { pos: [11.5, 7.2, 12.5], look: [0, 1.4, 0], label: 'Overview' },
  trajectory: { pos: [0.5, 13.5, 9.5], look: [0, 0.8, 0], label: 'Trajectory' },
  clusters: { pos: [-11.0, 5.2, 10.5], look: [0, 1.5, 0], label: 'Risk Clusters' },
  core: { pos: [4.8, 3.6, 5.2], look: [0, 1.8, 0], label: 'Predictor Core' },
};

function createFloorGridTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(size / 2, size / 2, 40, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(37, 99, 235, 0.18)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.08)');
  grad.addColorStop(1, 'rgba(11, 18, 32, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle concentric rings + technical grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1.5;
  const step = 64;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
  ctx.lineWidth = 2;
  [180, 320, 440].forEach((r) => {
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(2, 6, 23, 0.85)');
  grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.35)');
  grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface AcademicLandscape3DProps {
  students: CohortStudent[];
  activeModelName?: string;
  heightClass?: string;
}

export function AcademicLandscape3D({
  students,
  activeModelName = 'Neural Network (MLP)',
  heightClass = 'h-[520px] sm:h-[580px]',
}: AcademicLandscape3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [preset, setPreset] = useState<CameraPreset>('overview');
  const [explodeFactor, setExplodeFactor] = useState<number>(0);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [selectedStudent, setSelectedStudent] = useState<CohortStudent | null>(
    students[0] || null
  );
  const [webglError, setWebglError] = useState<boolean>(false);

  const explodeRef = useRef<number>(0);
  const presetRef = useRef<CameraPreset>('overview');
  const transitionActiveRef = useRef<boolean>(false);
  const studentsRef = useRef<CohortStudent[]>(students);
  const onSelectRef = useRef<(s: CohortStudent) => void>((s) => setSelectedStudent(s));

  useEffect(() => {
    explodeRef.current = explodeFactor;
  }, [explodeFactor]);

  useEffect(() => {
    presetRef.current = preset;
    transitionActiveRef.current = true;
  }, [preset]);

  useEffect(() => {
    studentsRef.current = students;
    if (students.length > 0 && !selectedStudent) {
      setSelectedStudent(students[0]);
    }
  }, [students]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'h' && document.activeElement?.tagName !== 'INPUT') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Software WebGL detection via renderer string
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    const width = container.clientWidth || 960;
    const height = container.clientHeight || 540;

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const onContextRestored = () => setWebglError(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const bgHex = 0x0b1220;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.024);

    // Mandatory studio environment reflection
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 120);
    camera.position.set(...PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...PRESETS.overview.look);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minDistance = 4;
    controls.maxDistance = 28;
    controls.addEventListener('start', () => {
      transitionActiveRef.current = false;
    });

    // Warm/cool 3-point studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    keyLight.position.set(10, 16, 10);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -14;
    keyLight.shadow.camera.right = 14;
    keyLight.shadow.camera.top = 14;
    keyLight.shadow.camera.bottom = -14;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rimLight.position.set(-10, 8, -10);
    scene.add(rimLight);

    // Procedural floor + contact shadow grounding
    const floorTex = createFloorGridTexture();
    floorTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const floorGeo = new THREE.CircleGeometry(24, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.72,
      metalness: 0.18,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = 0;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const shadowTex = createContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.48,
    });
    const centerContact = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6), shadowMat);
    centerContact.rotation.x = -Math.PI / 2;
    centerContact.position.y = 0.012;
    scene.add(centerContact);

    // =========================================================================
    // COMPOSITE 9-PART PROCEDURAL CENTRAL ML PREDICTOR OBSERVATORY
    // =========================================================================
    const observatoryGroup = new THREE.Group();
    observatoryGroup.position.set(0, 0.02, 0);

    const matSlate = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78, metalness: 0.18 });
    const matTitanium = new THREE.MeshPhysicalMaterial({
      color: 0xcbd5e1,
      roughness: 0.18,
      metalness: 0.92,
      anisotropy: 0.8,
    });
    const matCobalt = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.25, metalness: 0.75 });
    const matGlass = new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc,
      roughness: 0.06,
      metalness: 0.0,
      transmission: isSoftwareGl ? 0 : 0.88,
      transparent: true,
      opacity: isSoftwareGl ? 0.45 : 1.0,
      ior: 1.55,
      thickness: 1.2,
      clearcoat: 1.0,
    });

    // Part 1: Octagonal stepped base
    const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.95, 0.34, 8), matSlate);
    basePlinth.position.y = 0.17;
    basePlinth.castShadow = true;
    basePlinth.receiveShadow = true;
    observatoryGroup.add(basePlinth);

    // Part 2: Brushed titanium collar
    const collarRing = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.38, 0.22, 32), matTitanium);
    collarRing.position.y = 0.45;
    collarRing.castShadow = true;
    observatoryGroup.add(collarRing);

    // Parts 3-6: 4 Beveled ExtrudeGeometry buttress fins
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(0.48, 0);
    finShape.lineTo(0.18, 1.35);
    finShape.lineTo(0, 1.35);
    finShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    finGeo.computeTangents();
    const finGroup = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(finGeo, matCobalt);
      const angle = (i * Math.PI) / 2;
      fin.position.set(Math.cos(angle) * 0.65, 0.56, Math.sin(angle) * 0.65);
      fin.rotation.y = -angle;
      fin.castShadow = true;
      finGroup.add(fin);
    }
    observatoryGroup.add(finGroup);

    // Part 7: Gimbal ring
    const gimbalRing = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.065, 16, 48), matTitanium);
    gimbalRing.position.y = 1.95;
    gimbalRing.rotation.x = Math.PI / 5;
    gimbalRing.castShadow = true;
    observatoryGroup.add(gimbalRing);

    // Part 8: Optical crystal core sphere
    const coreOrb = new THREE.Mesh(new THREE.SphereGeometry(0.56, 32, 24), matGlass);
    coreOrb.position.y = 1.95;
    coreOrb.renderOrder = 2;
    observatoryGroup.add(coreOrb);

    // Inner glowing nucleus
    const nucleusMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x2563eb,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const innerNucleus = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 1), nucleusMat);
    innerNucleus.position.y = 1.95;
    observatoryGroup.add(innerNucleus);

    // Part 9: Upper telemetry crown ring
    const crownRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.038, 12, 48), matCobalt);
    crownRing.position.y = 2.68;
    crownRing.rotation.x = Math.PI / 2;
    observatoryGroup.add(crownRing);

    scene.add(observatoryGroup);

    // =========================================================================
    // COMPOSITE 4-PART STUDENT GPA TRAJECTORY PILLARS
    // =========================================================================
    const nodeRecords: Array<{
      group: THREE.Group;
      collar: THREE.Mesh;
      spire: THREE.Mesh;
      orb: THREE.Mesh;
      baseH: number;
      student: CohortStudent;
    }> = [];
    const clickableMeshes: THREE.Object3D[] = [];

    const riskColorMap: Record<string, number> = {
      Low: 0x16a34a,
      Medium: 0xd97706,
      High: 0xdc2626,
    };

    const list = studentsRef.current.slice(0, 16);
    const totalNodes = Math.max(1, list.length);

    const sharedNodePlinthGeo = new THREE.CylinderGeometry(0.42, 0.5, 0.16, 6);
    const sharedNodeCollarGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.12, 16);
    const sharedSpireGeo = new THREE.CylinderGeometry(0.16, 0.24, 1.0, 8);
    const sharedOrbGeo = new THREE.OctahedronGeometry(0.18, 1);

    list.forEach((student, idx) => {
      const angle = (idx / totalNodes) * Math.PI * 2 + 0.35;
      // Risk tier concentric radius: High closer to core alert zone, Medium middle, Low outer orbit
      const baseRadius =
        student.risk_level === 'High' ? 3.8 : student.risk_level === 'Medium' ? 5.6 : 7.4;
      const radius = baseRadius + ((idx % 3) - 1) * 0.45;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      const nodeGroup = new THREE.Group();
      nodeGroup.position.set(x, 0.02, z);

      const plinth = new THREE.Mesh(sharedNodePlinthGeo, matSlate);
      plinth.position.y = 0.08;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      nodeGroup.add(plinth);

      const collar = new THREE.Mesh(sharedNodeCollarGeo, matTitanium);
      collar.position.y = 0.22;
      nodeGroup.add(collar);

      const gpaHeight = Math.max(0.45, (student.predicted_gpa / 4.0) * 2.8);
      const spireMat = new THREE.MeshStandardMaterial({
        color: riskColorMap[student.risk_level] || 0x2563eb,
        roughness: 0.32,
        metalness: 0.22,
      });
      const spire = new THREE.Mesh(sharedSpireGeo, spireMat);
      spire.scale.y = gpaHeight;
      spire.position.y = 0.28 + gpaHeight / 2;
      spire.castShadow = true;
      spire.layers.enable(1);
      spire.userData.student = student;
      nodeGroup.add(spire);
      clickableMeshes.push(spire);

      const orbMat = new THREE.MeshPhysicalMaterial({
        color: riskColorMap[student.risk_level] || 0x38bdf8,
        emissive: riskColorMap[student.risk_level] || 0x2563eb,
        emissiveIntensity: 0.35,
        roughness: 0.14,
        metalness: 0.1,
        clearcoat: 1.0,
      });
      const orb = new THREE.Mesh(sharedOrbGeo, orbMat);
      orb.position.y = 0.28 + gpaHeight + 0.24;
      orb.layers.enable(1);
      orb.userData.student = student;
      nodeGroup.add(orb);
      clickableMeshes.push(orb);

      scene.add(nodeGroup);
      nodeRecords.push({ group: nodeGroup, collar, spire, orb, baseH: gpaHeight, student });
    });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycaster on Layer 1
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let lastMove = 0;

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastMove < 50) return;
      lastMove = now;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    const handleClick = (e: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0 && hits[0].object.userData.student) {
        onSelectRef.current(hits[0].object.userData.student as CohortStudent);
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('click', handleClick);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 540;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // Animation loop with software-WebGL afterDraw pacing
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let currentExplode = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (sync && state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.08);
      const elapsed = clock.getElapsedTime();

      // Smooth damped camera preset transitions
      if (transitionActiveRef.current) {
        const target = PRESETS[presetRef.current];
        _camTargetPos.set(...target.pos);
        _lookTarget.set(...target.look);
        const alpha = 1 - Math.exp(-5.5 * dt);
        camera.position.lerp(_camTargetPos, alpha);
        controls.target.lerp(_lookTarget, alpha);
        if (camera.position.distanceTo(_camTargetPos) < 0.04) {
          transitionActiveRef.current = false;
        }
      }

      // Smooth damped exploded-view layer separation
      currentExplode = THREE.MathUtils.damp(currentExplode, explodeRef.current, 7, dt);
      collarRing.position.y = 0.45 + currentExplode * 0.25;
      finGroup.position.y = currentExplode * 0.5;
      gimbalRing.position.y = 1.95 + currentExplode * 0.9;
      coreOrb.position.y = 1.95 + currentExplode * 0.9;
      innerNucleus.position.y = 1.95 + currentExplode * 0.9;
      crownRing.position.y = 2.68 + currentExplode * 1.35;

      // Subtle living motion on observatory rings & student orbs
      gimbalRing.rotation.z = elapsed * 0.35;
      innerNucleus.rotation.y = elapsed * 0.6;
      crownRing.rotation.z = -elapsed * 0.25;

      for (let i = 0; i < nodeRecords.length; i++) {
        const rec = nodeRecords[i];
        rec.collar.position.y = 0.22 + currentExplode * 0.18;
        rec.spire.position.y = 0.28 + rec.baseH / 2 + currentExplode * 0.45;
        rec.orb.position.y =
          0.28 + rec.baseH + 0.24 + currentExplode * 0.85 + Math.sin(elapsed * 1.6 + i) * 0.04;
        rec.orb.rotation.y = elapsed * 0.8 + i;
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    if (isSoftwareGl) {
      renderer.render(scene, camera);
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('click', handleClick);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      envTex.dispose();
      floorTex.dispose();
      shadowTex.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      sharedNodePlinthGeo.dispose();
      sharedNodeCollarGeo.dispose();
      sharedSpireGeo.dispose();
      sharedOrbGeo.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [students]);

  return (
    <div className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-slate-800 bg-slate-950 select-none`}>
      {/* Isolated WebGL mount container */}
      <div ref={mountRef} className="w-full h-full" />

      {webglError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950 text-slate-200 p-6 text-center">
          <p className="text-sm font-medium">3D WebGL viewport unavailable in this browser context.</p>
          <p className="text-xs text-slate-400 mt-1">All 2D GPA predictions and analytical charts remain fully operational.</p>
        </div>
      )}

      {/* Minimal Top-Left Context Label (solid rgba surface, no backdrop-filter over WebGL) */}
      <div
        className="absolute top-3.5 left-3.5 z-10 pointer-events-auto rounded-lg border border-slate-700/80 px-3.5 py-2.5 text-slate-100 max-w-xs"
        style={{ backgroundColor: 'rgba(11, 18, 32, 0.90)' }}
      >
        <div className="text-xs font-medium text-sky-400">3D Cohort Risk & GPA Observatory</div>
        <div className="text-sm font-semibold mt-0.5 truncate">{activeModelName}</div>
        {selectedStudent && (
          <div className="mt-2 pt-2 border-t border-slate-800 text-xs space-y-0.5">
            <div className="font-medium text-white truncate">
              {selectedStudent.full_name || selectedStudent.student_code} · {selectedStudent.department}
            </div>
            <div className="font-mono text-slate-300 tabular-nums">
              Pred GPA {Number(selectedStudent.predicted_gpa).toFixed(2)} · Attend {Number(selectedStudent.attendance).toFixed(0)}% · {selectedStudent.risk_level} Risk
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Bottom Control Dock (<= 15% viewport footprint, zero side cards) */}
      <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center w-[min(720px,94%)] pointer-events-auto">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="mb-1.5 inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1 text-xs font-medium text-slate-200 hover:text-white transition-colors"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.92)' }}
        >
          {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{dockCollapsed ? 'Show Controls (H)' : 'Hide Controls (H)'}</span>
        </button>

        {!dockCollapsed && (
          <div
            className="w-full rounded-xl border border-slate-700/90 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-slate-100 shadow-lg"
            style={{ backgroundColor: 'rgba(15, 23, 42, 0.94)' }}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(PRESETS) as CameraPreset[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPreset(key)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    preset === key
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {PRESETS[key].label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-300 whitespace-nowrap">
                <span>Explode</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={explodeFactor}
                  onChange={(e) => setExplodeFactor(Number(e.target.value))}
                  className="w-24 accent-blue-500 cursor-pointer"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  setExplodeFactor(0);
                  setPreset('overview');
                }}
                title="Reset View"
                className="p-1.5 rounded-md bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
