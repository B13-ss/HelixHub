"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Network,
  RotateCw,
  Focus,
  RefreshCw,
} from "lucide-react";
import type { MutationScore, PointMutation } from "@/lib/api";
import {
  AA_NAMES,
  AA_VDW_RADIUS,
  KYTE_DOOLITTLE,
  POLARITY,
  buildSchematicFoldFromSequence,
  parsePdbBackbone,
  type ParsedStructure,
  type ResidueNode,
} from "@/lib/biophysics-engine";

export type RepresentationMode = "ribbon" | "backbone" | "spheres" | "surface";
export type ColorMode = "plddt" | "hydropathy" | "structure" | "charge" | "spectrum" | "delta_logp";
type CameraPreset = "iso" | "top" | "side" | "mutation";

// Pre-allocated math helpers at module scope (zero GC in render loop)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _color = new THREE.Color();

function createSoftContactTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0, "rgba(0, 0, 0, 0.55)");
    grad.addColorStop(0.45, "rgba(6, 182, 212, 0.08)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStageRingTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const c = size / 2;
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
    ctx.lineWidth = 1.5;
    for (const r of [80, 145, 210, 242]) {
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Fine angular calibration ticks on outer ring
    for (let i = 0; i < 72; i += 1) {
      const a = (i / 72) * Math.PI * 2;
      const inner = i % 6 === 0 ? 228 : 235;
      ctx.strokeStyle = i % 6 === 0 ? "rgba(6, 182, 212, 0.48)" : "rgba(148, 163, 184, 0.22)";
      ctx.lineWidth = i % 6 === 0 ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * inner, c + Math.sin(a) * inner);
      ctx.lineTo(c + Math.cos(a) * 244, c + Math.sin(a) * 244);
      ctx.stroke();
    }
    // Crosshair axes
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(c - 246, c);
    ctx.lineTo(c + 246, c);
    ctx.moveTo(c, c - 246);
    ctx.lineTo(c, c + 246);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function spectrumHex(t: number): string {
  // Smooth scientific N->C gradient: indigo -> cyan -> emerald -> amber -> rose
  const c = new THREE.Color();
  const hue = THREE.MathUtils.lerp(0.62, 0.03, THREE.MathUtils.clamp(t, 0, 1));
  c.setHSL(hue, 0.78, 0.56);
  return `#${c.getHexString()}`;
}

function getResidueColor(
  res: ResidueNode,
  total: number,
  colorMode: ColorMode,
  isAlphaFold: boolean,
  mutMap: Map<number, MutationScore | undefined>,
  target: THREE.Color,
) {
  if (colorMode === "delta_logp") {
    if (mutMap.has(res.resi)) {
      const score = mutMap.get(res.resi);
      if (!score) return target.set("#f43f5e");
      if (score.fitness_class === "deleterious") return target.set("#ef4444");
      if (score.fitness_class === "beneficial") return target.set("#10b981");
      return target.set("#f59e0b");
    }
    return target.set("#475569");
  }

  if (colorMode === "plddt") {
    if (!isAlphaFold && res.bfactor === 0) {
      return target.set(spectrumHex(res.index / Math.max(1, total - 1)));
    }
    const b = res.bfactor;
    if (b >= 90) return target.set("#0053D6");
    if (b >= 70) return target.set("#38BDF8");
    if (b >= 50) return target.set("#FACC15");
    return target.set("#FB923C");
  }

  if (colorMode === "hydropathy") {
    const h = KYTE_DOOLITTLE[res.resn] ?? 0; // [-4.5, 4.5]
    const norm = THREE.MathUtils.clamp((h + 4.5) / 9.0, 0, 1);
    if (norm < 0.5) {
      return target.set("#0891B2").lerp(_color.set("#CBD5E1"), norm * 2);
    }
    return target.set("#CBD5E1").lerp(_color.set("#F59E0B"), (norm - 0.5) * 2);
  }

  if (colorMode === "structure") {
    if (res.ss === "helix") return target.set("#06B6D4");
    if (res.ss === "sheet") return target.set("#10B981");
    return target.set("#64748B");
  }

  if (colorMode === "charge") {
    const pol = POLARITY[res.resn] ?? "nonpolar";
    if (pol === "acidic") return target.set("#F43F5E");
    if (pol === "basic") return target.set("#3B82F6");
    if (pol === "polar") return target.set("#14B8A6");
    return target.set("#94A3B8");
  }

  // N -> C spectrum
  return target.set(spectrumHex(res.index / Math.max(1, total - 1)));
}

function disposeGroup(group: THREE.Group) {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
    }
  });
  group.clear();
}

export function ProteinViewer3D({
  pdbData,
  sequence,
  mutations = [],
  mutationScores = null,
  selectedPosition = null,
  onSelectResidue,
  label,
  height = 540,
  mode = "workspace",
}: {
  pdbData: string | null;
  sequence?: string;
  mutations?: PointMutation[];
  mutationScores?: MutationScore[] | null;
  selectedPosition?: number | null;
  onSelectResidue?: (position: number, res: ResidueNode) => void;
  label?: string;
  height?: number;
  mode?: "workspace" | "hero";
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [representation, setRepresentation] = useState<RepresentationMode>("ribbon");
  const [colorMode, setColorMode] = useState<ColorMode>(mode === "hero" ? "spectrum" : "hydropathy");
  const [showContacts, setShowContacts] = useState(mode === "workspace");
  const [autoRotate, setAutoRotate] = useState(mode === "hero");
  const [dockOpen, setDockOpen] = useState(mode === "workspace");
  const [hoveredResidue, setHoveredResidue] = useState<{
    res: ResidueNode;
    x: number;
    y: number;
  } | null>(null);

  const structure = useMemo<ParsedStructure>(() => {
    if (pdbData) {
      return parsePdbBackbone(pdbData, label ?? "Empirical PDB");
    }
    const fallbackSeq =
      sequence && sequence.trim().length >= 3
        ? sequence
        : "MQIFVKTLTGKTITLEVEPSDTIENVKAKIQDKEGIPPDQQRLIFAGKQLEDGRTLSDYNIQKESTLHLVLRLRGG";
    return buildSchematicFoldFromSequence(fallbackSeq, label ?? "Sequence Preview");
  }, [pdbData, sequence, label]);

  // Switch default color mode gracefully when an AlphaFold PDB arrives
  useEffect(() => {
    if (structure.isAlphaFold) {
      setColorMode("plddt");
    }
  }, [structure.isAlphaFold]);

  // Mutable refs for Three.js imperative engine (never tears down WebGL context)
  const apiRef = useRef<{
    rebuild: () => void;
    setPreset: (preset: CameraPreset) => void;
    setAutoRotate: (enabled: boolean) => void;
    exportPng: () => void;
    requestRender: () => void;
  } | null>(null);

  const stateRef = useRef({
    structure,
    representation,
    colorMode,
    showContacts,
    mutations,
    mutationScores,
    selectedPosition,
    autoRotate,
    onSelectResidue,
  });

  stateRef.current = {
    structure,
    representation,
    colorMode,
    showContacts,
    mutations,
    mutationScores,
    selectedPosition,
    autoRotate,
    onSelectResidue,
  };

  // Keyboard shortcut: H to toggle dock in workspace mode
  useEffect(() => {
    if (mode !== "workspace") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key.toLowerCase() === "h") {
        setDockOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode]);

  // Initialize Three.js WebGL scene ONCE
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      if (!gl) return true;
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = Math.max(300, mount.clientWidth);
    const viewHeight = Math.max(240, mount.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: "high-performance",
      alpha: false,
    });
    renderer.setSize(width, viewHeight);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.innerHTML = "";
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#060A12");
    scene.fog = new THREE.FogExp2("#060A12", 0.0085);

    // Studio IBL reflections via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(38, width / viewHeight, 0.2, 600);
    camera.position.set(28, 16, 36);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 6;
    controls.maxDistance = 180;
    controls.autoRotate = !isSoftwareGl && stateRef.current.autoRotate;
    controls.autoRotateSpeed = 0.9;

    // 3-point warm/cool scientific studio lighting
    const hemiLight = new THREE.HemisphereLight(0x9ec5fe, 0x0b1120, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.1);
    keyLight.position.set(32, 42, 26);
    keyLight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -35;
      keyLight.shadow.camera.right = 35;
      keyLight.shadow.camera.top = 35;
      keyLight.shadow.camera.bottom = -35;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
    rimLight.position.set(-28, 18, -32);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0x818cf8, 0.45);
    fillLight.position.set(-18, -20, 22);
    scene.add(fillLight);

    // Stage floor: calibrated polar ring + soft contact shadow
    const stageGroup = new THREE.Group();
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const shadowTex = createSoftContactTexture();
    shadowTex.anisotropy = maxAniso;
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 46),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.72,
      }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -16;
    stageGroup.add(shadowPlane);

    const ringTex = createStageRingTexture();
    ringTex.anisotropy = maxAniso;
    const ringPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(48, 48),
      new THREE.MeshBasicMaterial({
        map: ringTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.65,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    ringPlane.rotation.x = -Math.PI / 2;
    ringPlane.position.y = -15.96;
    stageGroup.add(ringPlane);
    scene.add(stageGroup);

    const moleculeGroup = new THREE.Group();
    scene.add(moleculeGroup);

    // Proxy hit-testing InstancedMesh on layer 1 for zero-lag raycasting
    let proxyMesh: THREE.InstancedMesh | null = null;
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();

    // Camera transition state
    let transitionActive = false;
    const targetCamPos = new THREE.Vector3();
    const targetLookAt = new THREE.Vector3();
    let boundingRadius = 18;
    let frameId = 0;
    let lastTime = performance.now();
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let pulseRings: THREE.Mesh[] = [];

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame(() => {
        if (disposed) return;
        const now = performance.now();
        const delta = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        renderDirty = false;

        if (transitionActive) {
          const dampK = 6.0;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamPos.x, dampK, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamPos.y, dampK, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamPos.z, dampK, delta);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, targetLookAt.x, dampK, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, targetLookAt.y, dampK, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, targetLookAt.z, dampK, delta);
          if (
            camera.position.distanceTo(targetCamPos) < 0.08 &&
            controls.target.distanceTo(targetLookAt) < 0.08
          ) {
            transitionActive = false;
          }
        }

        // Subtle orbital rotation for mutation precision rings when animating
        if (controls.autoRotate && !isSoftwareGl) {
          for (const ring of pulseRings) {
            ring.rotation.z += delta * 0.9;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (!disposed && (renderDirty || transitionActive || (controls.autoRotate && !isSoftwareGl))) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    function setPreset(preset: CameraPreset) {
      const { structure: st, mutations: muts, selectedPosition: selPos } = stateRef.current;
      const dist = Math.max(16, boundingRadius * 2.55);
      if (preset === "iso") {
        targetLookAt.set(0, 0, 0);
        targetCamPos.set(dist * 0.65, dist * 0.36, dist * 0.72);
      } else if (preset === "top") {
        targetLookAt.set(0, 0, 0);
        targetCamPos.set(0.01, dist * 1.05, 0.01);
      } else if (preset === "side") {
        targetLookAt.set(0, 0, 0);
        targetCamPos.set(dist * 1.05, 0, 0.01);
      } else if (preset === "mutation") {
        const focusPos = muts[0]?.position ?? selPos ?? st.residues[0]?.resi;
        const targetRes = st.residues.find((r) => r.resi === focusPos);
        if (targetRes) {
          targetLookAt.set(targetRes.x, targetRes.y, targetRes.z);
          targetCamPos.set(targetRes.x + 11, targetRes.y + 7, targetRes.z + 13);
        } else {
          targetLookAt.set(0, 0, 0);
          targetCamPos.set(dist * 0.65, dist * 0.36, dist * 0.72);
        }
      }
      transitionActive = true;
      requestRender();
    }

    function rebuild() {
      disposeGroup(moleculeGroup);
      pulseRings = [];
      proxyMesh = null;

      const {
        structure: st,
        representation: rep,
        colorMode: cMode,
        showContacts: contactsOn,
        mutations: muts,
        mutationScores: scores,
        selectedPosition: selPos,
      } = stateRef.current;

      const resList = st.residues;
      if (resList.length === 0) {
        requestRender();
        return;
      }

      const mutMap = new Map<number, MutationScore | undefined>();
      for (const m of muts) {
        const lbl = `${m.wildtype}${m.position}${m.mutant}`;
        const sc = scores?.find((s) => s.label === lbl);
        mutMap.set(m.position, sc);
      }

      // Compute bounding radius for floor placement & camera framing
      let maxR = 4;
      let minY = 0;
      for (const r of resList) {
        const d = Math.hypot(r.x, r.y, r.z);
        if (d > maxR) maxR = d;
        if (r.y < minY) minY = r.y;
      }
      boundingRadius = maxR;
      const floorY = minY - 4.2;
      shadowPlane.position.y = floorY;
      ringPlane.position.y = floorY + 0.04;
      const stageScale = THREE.MathUtils.clamp((maxR * 2.4) / 46, 0.55, 2.4);
      shadowPlane.scale.setScalar(stageScale);
      ringPlane.scale.setScalar(stageScale);

      // 1. Raycast Proxy InstancedMesh (layer 1, invisible)
      const proxyGeo = new THREE.SphereGeometry(1.15, 8, 8);
      const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
      proxyMesh = new THREE.InstancedMesh(proxyGeo, proxyMat, resList.length);
      proxyMesh.layers.set(1);
      for (let i = 0; i < resList.length; i += 1) {
        const r = resList[i];
        _mat4.makeTranslation(r.x, r.y, r.z);
        proxyMesh.setMatrixAt(i, _mat4);
      }
      proxyMesh.instanceMatrix.needsUpdate = true;
      proxyMesh.computeBoundingSphere();
      moleculeGroup.add(proxyMesh);

      // 2. Main Representation Geometry
      if ((rep === "ribbon" || rep === "surface") && resList.length >= 2) {
        const points = resList.map((r) => new THREE.Vector3(r.x, r.y, r.z));
        const curve = new THREE.CatmullRomCurve3(points, false, "centripetal", 0.5);
        const tubularSegments = Math.min(900, Math.max(80, resList.length * 6));
        const radialSegments = rep === "surface" ? 10 : 12;
        const tubeRadius = rep === "surface" ? 0.42 : 0.62;
        const tubeGeo = new THREE.TubeGeometry(curve, tubularSegments, tubeRadius, radialSegments, false);

        // Smooth per-vertex coloring along curve
        const posAttr = tubeGeo.attributes.position;
        const colors = new Float32Array(posAttr.count * 3);
        const ringVerts = radialSegments + 1;
        const c1 = new THREE.Color();
        const c2 = new THREE.Color();
        const blended = new THREE.Color();

        for (let seg = 0; seg <= tubularSegments; seg += 1) {
          const u = seg / tubularSegments;
          const fIdx = u * (resList.length - 1);
          const i0 = Math.floor(fIdx);
          const i1 = Math.min(resList.length - 1, i0 + 1);
          const frac = fIdx - i0;
          getResidueColor(resList[i0], resList.length, cMode, st.isAlphaFold, mutMap, c1);
          getResidueColor(resList[i1], resList.length, cMode, st.isAlphaFold, mutMap, c2);
          blended.copy(c1).lerp(c2, frac);
          for (let rv = 0; rv < ringVerts; rv += 1) {
            const vIdx = seg * ringVerts + rv;
            colors[vIdx * 3] = blended.r;
            colors[vIdx * 3 + 1] = blended.g;
            colors[vIdx * 3 + 2] = blended.b;
          }
        }
        tubeGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

        const tubeMat = new THREE.MeshPhysicalMaterial({
          vertexColors: true,
          roughness: 0.28,
          metalness: 0.14,
          clearcoat: 0.62,
          clearcoatRoughness: 0.2,
        });
        const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
        tubeMesh.castShadow = !isSoftwareGl;
        tubeMesh.receiveShadow = !isSoftwareGl;
        moleculeGroup.add(tubeMesh);

        // Subtle secondary-structure nodal rings along alpha-helices/sheets (ribbon mode)
        if (rep === "ribbon" && resList.length <= 220) {
          const nodeGeo = new THREE.SphereGeometry(0.46, 10, 10);
          const nodeMat = new THREE.MeshPhysicalMaterial({
            roughness: 0.26,
            metalness: 0.22,
            clearcoat: 0.4,
          });
          const nodeMesh = new THREE.InstancedMesh(nodeGeo, nodeMat, resList.length);
          for (let i = 0; i < resList.length; i += 1) {
            const r = resList[i];
            const s = r.ss === "helix" ? 1.15 : r.ss === "sheet" ? 1.05 : 0.82;
            _scale.setScalar(s);
            _quat.identity();
            _vA.set(r.x, r.y, r.z);
            _mat4.compose(_vA, _quat, _scale);
            nodeMesh.setMatrixAt(i, _mat4);
            getResidueColor(r, resList.length, cMode, st.isAlphaFold, mutMap, c1);
            nodeMesh.setColorAt(i, c1);
          }
          nodeMesh.instanceMatrix.needsUpdate = true;
          if (nodeMesh.instanceColor) nodeMesh.instanceColor.needsUpdate = true;
          nodeMesh.computeBoundingSphere();
          moleculeGroup.add(nodeMesh);
        }

        // Translucent outer glass envelope for surface mode
        if (rep === "surface") {
          const envGeo = new THREE.TubeGeometry(curve, Math.min(400, tubularSegments), 2.55, 14, false);
          const envColors = new Float32Array(envGeo.attributes.position.count * 3);
          const envPosCount = envGeo.attributes.position.count;
          const envSegs = Math.min(400, tubularSegments);
          const envRing = 15;
          for (let seg = 0; seg <= envSegs; seg += 1) {
            const u = seg / envSegs;
            const i0 = Math.min(resList.length - 1, Math.round(u * (resList.length - 1)));
            getResidueColor(resList[i0], resList.length, cMode, st.isAlphaFold, mutMap, c1);
            for (let rv = 0; rv < envRing; rv += 1) {
              const vIdx = seg * envRing + rv;
              if (vIdx >= envPosCount) break;
              envColors[vIdx * 3] = c1.r;
              envColors[vIdx * 3 + 1] = c1.g;
              envColors[vIdx * 3 + 2] = c1.b;
            }
          }
          envGeo.setAttribute("color", new THREE.BufferAttribute(envColors, 3));
          const envMat = new THREE.MeshPhysicalMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.24,
            roughness: 0.14,
            metalness: 0.05,
            clearcoat: 1.0,
            depthWrite: false,
          });
          const envMesh = new THREE.Mesh(envGeo, envMat);
          envMesh.renderOrder = 2;
          moleculeGroup.add(envMesh);
        }
      }

      if (rep === "backbone" || rep === "spheres") {
        const isSpheres = rep === "spheres";
        const atomGeo = new THREE.SphereGeometry(isSpheres ? 1.0 : 0.72, isSpheres ? 18 : 14, isSpheres ? 16 : 12);
        const atomMat = new THREE.MeshPhysicalMaterial({
          roughness: isSpheres ? 0.32 : 0.22,
          metalness: isSpheres ? 0.08 : 0.35,
          clearcoat: 0.5,
          clearcoatRoughness: 0.25,
        });
        const atomMesh = new THREE.InstancedMesh(atomGeo, atomMat, resList.length);
        atomMesh.castShadow = !isSoftwareGl;
        const cTmp = new THREE.Color();

        for (let i = 0; i < resList.length; i += 1) {
          const r = resList[i];
          const vdw = isSpheres ? (AA_VDW_RADIUS[r.resn] ?? 1.9) * 0.96 : 1.0;
          _vA.set(r.x, r.y, r.z);
          _quat.identity();
          _scale.setScalar(vdw);
          _mat4.compose(_vA, _quat, _scale);
          atomMesh.setMatrixAt(i, _mat4);
          getResidueColor(r, resList.length, cMode, st.isAlphaFold, mutMap, cTmp);
          atomMesh.setColorAt(i, cTmp);
        }
        atomMesh.instanceMatrix.needsUpdate = true;
        if (atomMesh.instanceColor) atomMesh.instanceColor.needsUpdate = true;
        atomMesh.computeBoundingSphere();
        moleculeGroup.add(atomMesh);

        // Peptide bond cylinders in backbone mode
        if (!isSpheres && resList.length > 1) {
          const bondGeo = new THREE.CylinderGeometry(0.24, 0.24, 1.0, 10);
          const bondMat = new THREE.MeshStandardMaterial({
            color: 0x64748b,
            roughness: 0.48,
            metalness: 0.55,
          });
          const bondPairs: [ResidueNode, ResidueNode][] = [];
          for (let i = 0; i < resList.length - 1; i += 1) {
            if (resList[i].chain === resList[i + 1].chain) {
              const dist = Math.hypot(
                resList[i + 1].x - resList[i].x,
                resList[i + 1].y - resList[i].y,
                resList[i + 1].z - resList[i].z,
              );
              if (dist < 6.5) bondPairs.push([resList[i], resList[i + 1]]);
            }
          }
          if (bondPairs.length > 0) {
            const bondMesh = new THREE.InstancedMesh(bondGeo, bondMat, bondPairs.length);
            for (let i = 0; i < bondPairs.length; i += 1) {
              const [a, b] = bondPairs[i];
              _vA.set(a.x, a.y, a.z);
              _vB.set(b.x, b.y, b.z);
              _vMid.addVectors(_vA, _vB).multiplyScalar(0.5);
              _dir.subVectors(_vB, _vA);
              const len = _dir.length();
              _dir.normalize();
              _quat.setFromUnitVectors(_up, _dir);
              _scale.set(1, len, 1);
              _mat4.compose(_vMid, _quat, _scale);
              bondMesh.setMatrixAt(i, _mat4);
            }
            bondMesh.instanceMatrix.needsUpdate = true;
            bondMesh.computeBoundingSphere();
            moleculeGroup.add(bondMesh);
          }
        }
      }

      // 3. Composite Multi-Part Mutation & Selection Beacons
      const highlightPositions = new Set<number>(muts.map((m) => m.position));
      if (selPos != null) highlightPositions.add(selPos);

      for (const pos of highlightPositions) {
        const res = resList.find((r) => r.resi === pos);
        if (!res) continue;
        const isMut = mutMap.has(pos);
        const mScore = mutMap.get(pos);
        let accentHex = "#06b6d4"; // selected residue cyan
        if (isMut) {
          if (mScore?.fitness_class === "beneficial") accentHex = "#10b981";
          else if (mScore?.fitness_class === "neutral") accentHex = "#f59e0b";
          else accentHex = "#f43f5e";
        }

        const beacon = new THREE.Group();
        beacon.position.set(res.x, res.y, res.z);

        // Inner crystalline core
        const core = new THREE.Mesh(
          new THREE.IcosahedronGeometry(isMut ? 1.38 : 1.12, 2),
          new THREE.MeshPhysicalMaterial({
            color: accentHex,
            emissive: accentHex,
            emissiveIntensity: 0.42,
            roughness: 0.18,
            metalness: 0.35,
            clearcoat: 1.0,
          }),
        );
        beacon.add(core);

        // Precision orbital ring
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(isMut ? 2.25 : 1.8, 0.09, 10, 40),
          new THREE.MeshBasicMaterial({
            color: accentHex,
            transparent: true,
            opacity: isMut ? 0.92 : 0.65,
          }),
        );
        ring.rotation.x = Math.PI / 3;
        beacon.add(ring);
        pulseRings.push(ring);

        // Outer subtle halo ring
        if (isMut) {
          const halo = new THREE.Mesh(
            new THREE.TorusGeometry(2.9, 0.04, 8, 48),
            new THREE.MeshBasicMaterial({
              color: accentHex,
              transparent: true,
              opacity: 0.34,
            }),
          );
          halo.rotation.y = Math.PI / 4;
          beacon.add(halo);
        }

        moleculeGroup.add(beacon);
      }

      // 4. Spatial Contact Network (Cα–Cα <= 8.0 Å around mutations, or global sparse contacts)
      if (contactsOn && resList.length >= 6) {
        const contactVerts: number[] = [];
        const focusSet = highlightPositions.size > 0 ? highlightPositions : null;
        for (let i = 0; i < resList.length; i += 1) {
          const a = resList[i];
          if (focusSet && !focusSet.has(a.resi)) continue;
          for (let j = 0; j < resList.length; j += 1) {
            if (Math.abs(i - j) < 4) continue;
            const b = resList[j];
            const dist = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
            if (dist <= 8.2) {
              contactVerts.push(a.x, a.y, a.z, b.x, b.y, b.z);
            }
          }
        }
        if (contactVerts.length > 0) {
          const cGeo = new THREE.BufferGeometry();
          cGeo.setAttribute("position", new THREE.Float32BufferAttribute(contactVerts, 3));
          const cMat = new THREE.LineBasicMaterial({
            color: focusSet ? 0xfb7185 : 0x38bdf8,
            transparent: true,
            opacity: focusSet ? 0.55 : 0.16,
          });
          const lines = new THREE.LineSegments(cGeo, cMat);
          moleculeGroup.add(lines);
        }
      }

      requestRender();
    }

    // Raycasting hover & click
    let lastHoverTs = 0;
    function updatePointer(ev: PointerEvent) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      return rect;
    }

    let pointerDownPos = { x: 0, y: 0 };
    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverTs < 35 || !proxyMesh) return;
      lastHoverTs = now;
      const rect = updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObject(proxyMesh, false);
      if (hits.length > 0 && hits[0].instanceId !== undefined) {
        const res = stateRef.current.structure.residues[hits[0].instanceId];
        if (res) {
          renderer.domElement.style.cursor = "pointer";
          setHoveredResidue({
            res,
            x: ev.clientX - rect.left,
            y: ev.clientY - rect.top,
          });
          return;
        }
      }
      renderer.domElement.style.cursor = "grab";
      setHoveredResidue(null);
    };

    const onPointerLeave = () => setHoveredResidue(null);

    const onPointerUp = (ev: PointerEvent) => {
      if (!proxyMesh || !stateRef.current.onSelectResidue) return;
      const moved = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (moved > 5) return; // ignore orbit drags
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObject(proxyMesh, false);
      if (hits.length > 0 && hits[0].instanceId !== undefined) {
        const res = stateRef.current.structure.residues[hits[0].instanceId];
        if (res) stateRef.current.onSelectResidue(res.resi, res);
      }
    };

    renderer.domElement.style.cursor = "grab";
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerleave", onPointerLeave);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    controls.addEventListener("start", () => {
      transitionActive = false;
    });
    controls.addEventListener("change", requestRender);

    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !mount) return;
      const w = Math.max(240, mount.clientWidth);
      const h = Math.max(200, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(mount);

    apiRef.current = {
      rebuild,
      setPreset,
      setAutoRotate: (enabled: boolean) => {
        controls.autoRotate = !isSoftwareGl && enabled;
        requestRender();
      },
      exportPng: () => {
        renderer.render(scene, camera);
        const dataUrl = renderer.domElement.toDataURL("image/png");
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `helixhub-${(stateRef.current.structure.label || "structure").replace(/[^a-z0-9_-]/gi, "_")}.png`;
        a.click();
      },
      requestRender,
    };

    rebuild();
    setPreset("iso");
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      disposeGroup(moleculeGroup);
      disposeGroup(stageGroup);
      shadowTex.dispose();
      ringTex.dispose();
      envTex.dispose();
      renderer.dispose();
      apiRef.current = null;
    };
  }, []);

  // Re-sync geometry and materials whenever props or view controls change
  useEffect(() => {
    apiRef.current?.rebuild();
  }, [structure, representation, colorMode, showContacts, mutations, mutationScores, selectedPosition]);

  // Reframe camera when a new empirical structure loads
  useEffect(() => {
    if (pdbData) {
      apiRef.current?.setPreset("iso");
    }
  }, [pdbData]);

  useEffect(() => {
    apiRef.current?.setAutoRotate(autoRotate);
  }, [autoRotate]);

  const colorModes: { id: ColorMode; label: string }[] =
    mode === "hero"
      ? [
          { id: "spectrum", label: "N→C" },
          { id: "hydropathy", label: "Hydro" },
          { id: "structure", label: "SS" },
        ]
      : [
          { id: "hydropathy", label: "Hydro" },
          { id: "plddt", label: "pLDDT" },
          { id: "structure", label: "SS" },
          { id: "charge", label: "Charge" },
          { id: "spectrum", label: "N→C" },
          ...(mutationScores?.length ? [{ id: "delta_logp" as ColorMode, label: "ΔlogP" }] : []),
        ];

  return (
    <div className="pv-root" style={{ height }}>
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="pv-canvas" />

      {/* Minimal top-left scientific spec readout (zero pills, zero backdrop-blur) */}
      <div className="pv-hud-top">
        <div className="pv-spec-title">{structure.label}</div>
        <div className="pv-spec-meta">
          <span>
            {structure.source === "empirical_pdb"
              ? structure.isAlphaFold
                ? "AlphaFold DB v4"
                : "Empirical PDB"
              : "Schematic Fold Preview"}
          </span>
          <span aria-hidden="true">·</span>
          <span className="mono-num">{structure.residues.length} residues</span>
          <span aria-hidden="true">·</span>
          <span className="mono-num">{structure.chains.length} chain{structure.chains.length !== 1 ? "s" : ""}</span>
          {mutations.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span style={{ color: "#fb7185" }} className="mono-num">
                {mutations.length} staged
              </span>
            </>
          )}
        </div>
      </div>

      {/* Interactive residue tooltip (non-blocking, follows pointer) */}
      {hoveredResidue && (
        <div
          className="pv-tooltip"
          style={{
            left: Math.min(hoveredResidue.x + 14, (mountRef.current?.clientWidth ?? 500) - 210),
            top: Math.max(12, hoveredResidue.y - 68),
          }}
        >
          <div className="pv-tooltip-head">
            <strong className="mono-num">
              {hoveredResidue.res.resn}
              {hoveredResidue.res.resi}
            </strong>
            <span>{AA_NAMES[hoveredResidue.res.resn] ?? "Unknown"}</span>
          </div>
          <div className="pv-tooltip-grid mono-num">
            <span>Chain {hoveredResidue.res.chain}</span>
            <span>{hoveredResidue.res.ss}</span>
            <span>KD {(KYTE_DOOLITTLE[hoveredResidue.res.resn] ?? 0).toFixed(1)}</span>
            {structure.source === "empirical_pdb" && (
              <span>
                {structure.isAlphaFold ? "pLDDT" : "B"} {hoveredResidue.res.bfactor.toFixed(1)}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Color legend line (quiet bottom-left when dock collapsed or top-right) */}
      <div className="pv-hud-corner">
        {colorMode === "hydropathy" && "Hydrophilic (cyan) → Hydrophobic (amber)"}
        {colorMode === "plddt" &&
          (structure.isAlphaFold
            ? "pLDDT: ≥90 very high · 70–90 confident · <50 low"
            : "No AlphaFold pLDDT — showing N→C index")}
        {colorMode === "structure" && "α-Helix (cyan) · β-Sheet (emerald) · Coil (slate)"}
        {colorMode === "charge" && "Acidic (rose) · Basic (blue) · Polar (teal)"}
        {colorMode === "spectrum" && "N-terminus (indigo) → C-terminus (coral)"}
        {colorMode === "delta_logp" && "Beneficial (emerald) · Neutral (amber) · Deleterious (rose)"}
      </div>

      {/* Collapsible Unified Bottom Control Dock */}
      <div className={`pv-dock-wrap ${dockOpen ? "open" : "closed"}`}>
        <button
          type="button"
          className="pv-dock-toggle"
          onClick={() => setDockOpen((prev) => !prev)}
          aria-expanded={dockOpen}
          title="Toggle 3D controls (H)"
        >
          {dockOpen ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          <span>{dockOpen ? "Hide Controls" : "Controls"}</span>
        </button>

        {dockOpen && (
          <div className="pv-dock">
            <div className="pv-dock-group" role="group" aria-label="Representation">
              {(["ribbon", "backbone", "spheres", "surface"] as RepresentationMode[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`pv-seg-btn ${representation === r ? "active" : ""}`}
                  onClick={() => setRepresentation(r)}
                >
                  {r}
                </button>
              ))}
            </div>

            <div className="pv-dock-sep" />

            <div className="pv-dock-group" role="group" aria-label="Color scheme">
              {colorModes.map((cm) => (
                <button
                  key={cm.id}
                  type="button"
                  className={`pv-seg-btn ${colorMode === cm.id ? "active" : ""}`}
                  onClick={() => setColorMode(cm.id)}
                >
                  {cm.label}
                </button>
              ))}
            </div>

            <div className="pv-dock-sep" />

            <div className="pv-dock-group" role="group" aria-label="Viewport actions">
              {mode === "workspace" && (
                <button
                  type="button"
                  className={`pv-icon-btn ${showContacts ? "active" : ""}`}
                  onClick={() => setShowContacts((v) => !v)}
                  title="Toggle Cα spatial contacts (≤ 8.2 Å)"
                >
                  <Network size={14} />
                </button>
              )}
              <button
                type="button"
                className={`pv-icon-btn ${autoRotate ? "active" : ""}`}
                onClick={() => setAutoRotate((v) => !v)}
                title="Toggle turntable rotation"
              >
                <RotateCw size={14} />
              </button>
              {mode === "workspace" && (
                <button
                  type="button"
                  className="pv-icon-btn"
                  onClick={() => apiRef.current?.setPreset("mutation")}
                  title="Focus staged mutation / selected residue"
                >
                  <Focus size={14} />
                </button>
              )}
              <button
                type="button"
                className="pv-icon-btn"
                onClick={() => apiRef.current?.setPreset("top")}
                title="Top orthographic angle"
              >
                <Crosshair size={14} />
              </button>
              <button
                type="button"
                className="pv-icon-btn"
                onClick={() => apiRef.current?.setPreset("iso")}
                title="Reset camera"
              >
                <RefreshCw size={14} />
              </button>
              {mode === "workspace" && (
                <button
                  type="button"
                  className="pv-icon-btn"
                  onClick={() => apiRef.current?.exportPng()}
                  title="Export PNG snapshot"
                >
                  <Camera size={14} />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
