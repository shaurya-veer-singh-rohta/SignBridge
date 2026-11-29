import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AlertCircle, CheckCircle2, Info, RotateCcw } from 'lucide-react';
import type { IslSequence } from '../types';
import { matchValidatedIslSequence } from '../utils/transcriptUtils';

interface IslAvatarCanvasProps {
  activeCaptionText: string;
  sequences: IslSequence[];
  reducedMotion: boolean;
}

interface AvatarRig {
  root: THREE.Group;
  upperBody: THREE.Group;
  headGroup: THREE.Group;
  leftShoulder: THREE.Group;
  rightShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
}

function buildNeutralHumanoidRig(): AvatarRig {
  const root = new THREE.Group();

  // Materials with deliberate roughness variation (>= 0.25) for studio legibility
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xd8b89e,
    roughness: 0.62,
    metalness: 0.02,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a5f,
    roughness: 0.82,
    metalness: 0.04,
  });
  const collarAccentMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.38,
    metalness: 0.18,
  });
  const jointTrimMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.25,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.78,
    metalness: 0.05,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.2,
    metalness: 0.1,
  });

  // Pedestal base grounded at y = 0
  const baseGeo = new THREE.CylinderGeometry(0.46, 0.52, 0.08, 32);
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.55,
    metalness: 0.15,
  });
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.y = 0.04;
  baseMesh.receiveShadow = true;
  root.add(baseMesh);

  // Subtle contact shadow disc above plinth
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const ctx = shadowCanvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.32)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  shadowTex.colorSpace = THREE.SRGBColorSpace;
  const contactDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.44, 32),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    })
  );
  contactDisc.rotation.x = -Math.PI / 2;
  contactDisc.position.y = 0.085;
  root.add(contactDisc);

  // Upper body group (breathes subtly)
  const upperBody = new THREE.Group();
  upperBody.position.y = 0.08;
  root.add(upperBody);

  // Sculpted torso using LatheGeometry for smooth neutral proportions
  const torsoProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.22, 0.02),
    new THREE.Vector2(0.24, 0.22),
    new THREE.Vector2(0.27, 0.52),
    new THREE.Vector2(0.29, 0.72),
    new THREE.Vector2(0.24, 0.84),
    new THREE.Vector2(0.11, 0.88),
    new THREE.Vector2(0.0, 0.88),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoProfile, 28);
  torsoGeo.scale(1.0, 1.0, 0.68);
  const torsoMesh = new THREE.Mesh(torsoGeo, shirtMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  upperBody.add(torsoMesh);

  // Collar ring accent (secondary detail)
  const collarMesh = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.024, 12, 28), collarAccentMat);
  collarMesh.rotation.x = Math.PI / 2;
  collarMesh.position.y = 0.87;
  upperBody.add(collarMesh);

  // Shoulder caps
  const shoulderCapGeo = new THREE.SphereGeometry(0.095, 18, 16);
  const leftCap = new THREE.Mesh(shoulderCapGeo, shirtMat);
  leftCap.position.set(-0.31, 0.78, 0);
  upperBody.add(leftCap);
  const rightCap = new THREE.Mesh(shoulderCapGeo, shirtMat);
  rightCap.position.set(0.31, 0.78, 0);
  upperBody.add(rightCap);

  // Neck
  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.084, 0.16, 18), skinMat);
  neckMesh.position.y = 0.94;
  neckMesh.castShadow = true;
  upperBody.add(neckMesh);

  // Head Group (composite: cranium + jaw contour + hair cap + ears + facial landmarks)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.04, 0);
  upperBody.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.165, 24, 20), skinMat);
  cranium.scale.set(0.92, 1.08, 0.96);
  cranium.position.y = 0.14;
  cranium.castShadow = true;
  headGroup.add(cranium);

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.172, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hairCap.scale.set(0.94, 1.05, 0.99);
  hairCap.position.set(0, 0.155, -0.01);
  headGroup.add(hairCap);

  // Subtle nose bridge & neutral eyes for natural visual orientation
  const nose = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.032, 6, 10), skinMat);
  nose.position.set(0, 0.125, 0.158);
  headGroup.add(nose);

  const eyeGeo = new THREE.SphereGeometry(0.015, 12, 12);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.052, 0.155, 0.144);
  headGroup.add(leftEye);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.052, 0.155, 0.144);
  headGroup.add(rightEye);

  const earGeo = new THREE.SphereGeometry(0.028, 12, 10);
  const leftEar = new THREE.Mesh(earGeo, skinMat);
  leftEar.scale.set(0.55, 1.15, 0.75);
  leftEar.position.set(-0.155, 0.135, -0.005);
  headGroup.add(leftEar);
  const rightEar = new THREE.Mesh(earGeo, skinMat);
  rightEar.scale.set(0.55, 1.15, 0.75);
  rightEar.position.set(0.155, 0.135, -0.005);
  headGroup.add(rightEar);

  // Helper to construct articulated arm -> elbow -> forearm -> cuff -> hand + thumb + fingers
  function buildArm(side: -1 | 1): { shoulder: THREE.Group; elbow: THREE.Group } {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.32, 0.77, 0);
    upperBody.add(shoulder);

    const upperArm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.064, 0.24, 10, 16),
      shirtMat
    );
    upperArm.position.y = -0.15;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.31, 0);
    shoulder.add(elbow);

    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.058, 14, 14), jointTrimMat);
    elbow.add(elbowJoint);

    const forearm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.05, 0.22, 10, 16),
      skinMat
    );
    forearm.position.y = -0.14;
    forearm.castShadow = true;
    elbow.add(forearm);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 16), collarAccentMat);
    cuff.position.y = -0.02;
    elbow.add(cuff);

    // Hand group (palm + thumb + 4 articulated fingers)
    const handGroup = new THREE.Group();
    handGroup.position.set(0, -0.29, 0.01);
    elbow.add(handGroup);

    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.092, 0.032), skinMat);
    palm.position.y = -0.038;
    palm.castShadow = true;
    handGroup.add(palm);

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.044, 6, 10), skinMat);
    thumb.position.set(-side * 0.05, -0.035, 0.012);
    thumb.rotation.z = side * 0.52;
    handGroup.add(thumb);

    const fingerGeo = new THREE.CapsuleGeometry(0.0095, 0.052, 6, 10);
    for (let f = 0; f < 4; f += 1) {
      const finger = new THREE.Mesh(fingerGeo, skinMat);
      const offsetX = -0.028 + f * 0.0185;
      const lengthScale = f === 1 || f === 2 ? 1.06 : 0.92;
      finger.scale.set(1, lengthScale, 1);
      finger.position.set(offsetX, -0.105, 0.004);
      finger.rotation.x = 0.14;
      handGroup.add(finger);
    }

    return { shoulder, elbow };
  }

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Neutral attentive classroom resting pose (arms bent gently forward, hands clearly visible)
  leftArm.shoulder.rotation.set(-0.28, 0.12, 0.16);
  rightArm.shoulder.rotation.set(-0.28, -0.12, -0.16);
  leftArm.elbow.rotation.set(-1.12, 0, -0.26);
  rightArm.elbow.rotation.set(-1.12, 0, 0.26);

  return {
    root,
    upperBody,
    headGroup,
    leftShoulder: leftArm.shoulder,
    rightShoulder: rightArm.shoulder,
    leftElbow: leftArm.elbow,
    rightElbow: rightArm.elbow,
  };
}

export function IslAvatarCanvas({
  activeCaptionText,
  sequences,
  reducedMotion,
}: IslAvatarCanvasProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const reducedMotionRef = useRef(reducedMotion);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [cameraResetTick, setCameraResetTick] = useState(0);
  const resetCameraFnRef = useRef<(() => void) | null>(null);
  const [selectedSequenceId, setSelectedSequenceId] = useState<string | null>(null);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  const matchResult = useMemo(
    () => matchValidatedIslSequence(activeCaptionText, sequences),
    [activeCaptionText, sequences]
  );

  const inspectedSequence = useMemo(() => {
    if (selectedSequenceId) {
      return sequences.find((s) => s.sequenceId === selectedSequenceId) ?? matchResult.matchedSequence;
    }
    return matchResult.matchedSequence;
  }, [matchResult.matchedSequence, selectedSequenceId, sequences]);

  // Mount Three.js renderer once; store changing props in refs so React state never tears down WebGL
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    let frameId = 0;
    let disposed = false;

    let renderer: THREE.WebGLRenderer;
    let isSoftwareGl = false;

    try {
      isSoftwareGl = (() => {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setStatus('error');
      return;
    }

    const width = Math.max(container.clientWidth, 260);
    const height = Math.max(container.clientHeight, 260);

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf1f5f9);
    scene.fog = new THREE.Fog(0xf1f5f9, 4.5, 9.5);

    // Mandatory studio environment map for clean PBR reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 20);
    const defaultCamPos = new THREE.Vector3(0, 0.88, 2.58);
    const lookTarget = new THREE.Vector3(0, 0.74, 0);
    camera.position.copy(defaultCamPos);
    camera.lookAt(lookTarget);

    // 3-point warm/cool studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x94a3b8, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.65);
    keyLight.position.set(2.2, 3.2, 2.8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbfdbfe, 0.75);
    rimLight.position.set(-2.0, 2.2, -1.8);
    scene.add(rimLight);

    // Subtle studio floor horizon
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.92, metalness: 0.0 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.002;
    floor.receiveShadow = true;
    scene.add(floor);

    const rig = buildNeutralHumanoidRig();
    scene.add(rig.root);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    resetCameraFnRef.current = () => {
      camera.position.copy(defaultCamPos);
      camera.lookAt(lookTarget);
      renderer.render(scene, camera);
    };

    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 8);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 90);
          }
        };
        frameId = window.setTimeout(poll, 8);
      } else {
        frameId = window.setTimeout(cb, 100);
      }
    }

    function applyIdlePose(t: number) {
      if (reducedMotionRef.current) {
        rig.upperBody.position.y = 0.08;
        rig.headGroup.rotation.set(0, 0, 0);
        rig.leftShoulder.rotation.set(-0.28, 0.12, 0.16);
        rig.rightShoulder.rotation.set(-0.28, -0.12, -0.16);
        return;
      }
      // Natural calm idle breathing & slight attentive posture (never fake signing!)
      const breath = Math.sin(t * 1.45);
      rig.upperBody.position.y = 0.08 + breath * 0.006;
      rig.headGroup.rotation.y = Math.sin(t * 0.55) * 0.045;
      rig.headGroup.rotation.x = Math.sin(t * 0.85) * 0.018;
      rig.leftShoulder.rotation.z = 0.16 + breath * 0.014;
      rig.rightShoulder.rotation.z = -0.16 - breath * 0.014;
    }

    let firstFrameDone = false;
    function tick() {
      if (disposed) return;
      const elapsed = clock.getElapsedTime();
      applyIdlePose(elapsed);
      renderer.render(scene, camera);
      if (!firstFrameDone) {
        firstFrameDone = true;
        setStatus('ready');
      }
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    }

    tick();

    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !container) return;
      const nextW = Math.max(container.clientWidth, 240);
      const nextH = Math.max(container.clientHeight, 240);
      camera.aspect = nextW / nextH;
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, nextH);
      renderer.render(scene, camera);
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      envTex.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    if (cameraResetTick > 0 && resetCameraFnRef.current) {
      resetCameraFnRef.current();
    }
  }, [cameraResetTick]);

  return (
    <section
      aria-label="Indian Sign Language avatar presentation panel"
      className="sb-surface border sb-border rounded-xl overflow-hidden flex flex-col"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b sb-border flex items-center justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold text-sm">
            Indian Sign Language (ISL) Presentation
          </h3>
          <p className="text-xs sb-text-muted">
            Version 1: ISL only · Prototype Neutral Avatar
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCameraResetTick((n) => n + 1)}
          aria-label="Reset avatar camera view"
          className="p-2 rounded-lg border sb-border hover:bg-slate-100 sb-text-secondary min-h-9 min-w-9 flex items-center justify-center"
          title="Reset avatar view"
        >
          <RotateCcw className="w-4 h-4" aria-hidden />
        </button>
      </div>

      {/* 3D Avatar Viewport */}
      <div className="relative h-64 sm:h-72 bg-slate-100" data-testid="isl-avatar-viewport">
        <div ref={canvasMountRef} className="w-full h-full" />

        {status === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-100 text-sm sb-text-secondary">
            Initializing 3D neutral avatar viewport...
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center bg-slate-100">
            <AlertCircle className="w-6 h-6 text-amber-700 mb-2" aria-hidden />
            <p className="text-sm font-medium">3D WebGL viewport unavailable</p>
            <p className="text-xs sb-text-muted mt-1 max-w-xs">
              Your browser could not initialize WebGL. Synchronized captions and ISL sequence
              metadata remain available below.
            </p>
          </div>
        )}

        {/* Clean non-overlapping prototype banner below canvas */}
      </div>
      <div className="px-4 py-2 bg-slate-900 text-white text-xs flex items-center justify-between gap-2">
        <span>Prototype neutral avatar — not an automated ISL translation</span>
        <span className="font-mono-tabular text-[11px] text-slate-300 shrink-0">
          {reducedMotion ? 'Motion paused' : 'Idle stance'}
        </span>
      </div>

      {/* Honest ISL Interpretation Status */}
      <div className="p-4 space-y-3">
        <div
          className="p-3 rounded-lg border sb-border text-sm"
          style={{
            backgroundColor: matchResult.hasVerifiedAnimation
              ? 'var(--sb-success-soft)'
              : 'var(--sb-surface-muted)',
          }}
        >
          <div className="flex items-start gap-2.5">
            {matchResult.hasVerifiedAnimation ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden />
            ) : (
              <Info className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" aria-hidden />
            )}
            <div className="space-y-1 min-w-0">
              <p className="font-medium text-sm">{matchResult.statusMessage}</p>
              <p className="text-xs sb-text-muted">
                {matchResult.hasVerifiedAnimation
                  ? 'Verified human-authored ISL motion asset matched to current caption.'
                  : 'SignBridge never invents synthetic gestures or substitutes ASL/BSL for ISL. Verified human-recorded ISL clips will appear here once approved.'}
              </p>
            </div>
          </div>
        </div>

        {/* Structured ISL Sequence Registry Inspector */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs sb-text-muted">
            <span className="font-medium">ISL Sequence Registry (v1 Schema)</span>
            <span className="font-mono-tabular">{sequences.length} entries</span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {sequences.map((seq) => {
              const isSelected = inspectedSequence?.sequenceId === seq.sequenceId;
              return (
                <button
                  key={seq.sequenceId}
                  type="button"
                  onClick={() => setSelectedSequenceId(seq.sequenceId)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                    isSelected
                      ? 'bg-blue-50 text-blue-800 border-blue-300'
                      : 'sb-surface sb-border sb-text-secondary hover:bg-slate-50'
                  }`}
                >
                  {seq.concept.split('/')[0].trim()}
                </button>
              );
            })}
          </div>

          {inspectedSequence && (
            <dl className="mt-2 pt-2.5 border-t sb-border grid grid-cols-1 gap-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="sb-text-muted">Sequence ID</dt>
                <dd className="font-mono-tabular font-medium">{inspectedSequence.sequenceId}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="sb-text-muted">Validated Concept</dt>
                <dd className="font-medium text-right">{inspectedSequence.concept}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="sb-text-muted">ISL Reference</dt>
                <dd className="font-mono-tabular text-right">{inspectedSequence.islContentRef}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="sb-text-muted">Validation Status</dt>
                <dd className="font-medium text-right">
                  {inspectedSequence.validationStatus === 'verified'
                    ? 'Verified ISL sequence'
                    : 'Pending certified ISL asset'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="sb-text-muted">Source</dt>
                <dd className="sb-text-secondary text-right">{inspectedSequence.source}</dd>
              </div>
            </dl>
          )}
        </div>
      </div>
    </section>
  );
}
