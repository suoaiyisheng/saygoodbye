import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, Text } from '@react-three/drei';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import * as handPoseDetection from '@tensorflow-models/hand-pose-detection';
import '@tensorflow/tfjs-backend-webgl';
import '@tensorflow/tfjs-core';
import '../styles/RebootOpening.css';

const PARTICLE_COUNT = 26000;
const HINT_DELAY_MS = 1800;
const DETECTION_INTERVAL_MS = 33;
const OPEN_PALM_CONFIRM_MS = 900;
const WORMHOLE_TOTAL_MS = 2200;
const POST_SHAPE_HOLD_MS = 900;

const FINGER_DEFS = [
  { tip: 'index_finger_tip', base: 'index_finger_mcp' },
  { tip: 'middle_finger_tip', base: 'middle_finger_mcp' },
  { tip: 'ring_finger_tip', base: 'ring_finger_mcp' },
  { tip: 'pinky_finger_tip', base: 'pinky_finger_mcp' },
];

const FINGER_CHAINS = [
  ['thumb_cmc', 'thumb_mcp', 'thumb_ip', 'thumb_tip'],
  ['index_finger_mcp', 'index_finger_pip', 'index_finger_dip', 'index_finger_tip'],
  ['middle_finger_mcp', 'middle_finger_pip', 'middle_finger_dip', 'middle_finger_tip'],
  ['ring_finger_mcp', 'ring_finger_pip', 'ring_finger_dip', 'ring_finger_tip'],
  ['pinky_finger_mcp', 'pinky_finger_pip', 'pinky_finger_dip', 'pinky_finger_tip'],
];

const LANDMARK_INDEX = {
  wrist: 0,
  thumb_cmc: 1,
  thumb_mcp: 2,
  thumb_ip: 3,
  thumb_tip: 4,
  index_finger_mcp: 5,
  index_finger_pip: 6,
  index_finger_dip: 7,
  index_finger_tip: 8,
  middle_finger_mcp: 9,
  middle_finger_pip: 10,
  middle_finger_dip: 11,
  middle_finger_tip: 12,
  ring_finger_mcp: 13,
  ring_finger_pip: 14,
  ring_finger_dip: 15,
  ring_finger_tip: 16,
  pinky_finger_mcp: 17,
  pinky_finger_pip: 18,
  pinky_finger_dip: 19,
  pinky_finger_tip: 20,
};

const COLOR_POOL = ['#00d2ff', '#8A2BE2', '#ffffff'];

export default function RebootOpening({ onTransition }) {
  const videoRef = useRef(null);
  const detectorRef = useRef(null);
  const detectionFrameRef = useRef(null);
  const streamRef = useRef(null);
  const lastDetectRef = useRef(0);
  const openPalmStartRef = useRef(0);
  const transitionStartedRef = useRef(false);
  const handShapeRef = useRef([]);

  const [gestureActive, setGestureActive] = useState(false);
  const [transitionActive, setTransitionActive] = useState(false);
  const [transitionProgress, setTransitionProgress] = useState(0);
  const [hintVisible, setHintVisible] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const hintTimer = setTimeout(() => setHintVisible(true), HINT_DELAY_MS);
    return () => clearTimeout(hintTimer);
  }, []);

  const stopDetection = useCallback(() => {
    if (detectionFrameRef.current) {
      cancelAnimationFrame(detectionFrameRef.current);
      detectionFrameRef.current = null;
    }
    if (detectorRef.current) {
      detectorRef.current.dispose();
      detectorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const startTransition = useCallback(() => {
    if (transitionStartedRef.current) return;
    transitionStartedRef.current = true;
    setTransitionProgress(0);
    setTransitionActive(true);
    stopDetection();
  }, [stopDetection]);

  useEffect(() => {
    if (!transitionActive) return undefined;
    let frame;
    const start = performance.now();

    const tick = (now) => {
      const progress = Math.min(1, (now - start) / WORMHOLE_TOTAL_MS);
      setTransitionProgress(progress);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [transitionActive]);

  useEffect(() => {
    if (!onTransition) return undefined;
    if (transitionProgress < 1) return undefined;

    const timer = setTimeout(() => {
      onTransition();
    }, POST_SHAPE_HOLD_MS);

    return () => clearTimeout(timer);
  }, [onTransition, transitionProgress]);

  useEffect(() => {
    if (typeof window === 'undefined' || !navigator?.mediaDevices) {
      setError('当前环境无法访问摄像头。');
      return () => {};
    }

    let mounted = true;

    const runDetection = async () => {
      if (!detectorRef.current || !videoRef.current || !mounted) return;
      detectionFrameRef.current = requestAnimationFrame(runDetection);

      if (transitionStartedRef.current) return;

      const now = performance.now();
      if (now - lastDetectRef.current < DETECTION_INTERVAL_MS) {
        return;
      }
      lastDetectRef.current = now;

      const video = videoRef.current;
      if (video.readyState < 2) return;

      let hands = [];
      try {
        hands = await detectorRef.current.estimateHands(video, { flipHorizontal: true });
      } catch (detectError) {
        console.error('Hand estimation failed', detectError);
        return;
      }

      if (!hands.length) {
        setGestureActive(false);
        openPalmStartRef.current = 0;
        return;
      }

      const { keypoints = [] } = hands[0];
      const modelScore = typeof hands[0].score === 'number' ? hands[0].score : 1;
      const keypointScore = estimateKeypointConfidence(keypoints);
      const reliableHand =
        modelScore >= 0.55 &&
        keypointScore >= 0.35 &&
        isReliableHandGeometry(keypoints, video);

      if (!reliableHand) {
        setGestureActive(false);
        openPalmStartRef.current = 0;
        return;
      }

      const openPalm = isOpenPalm(keypoints, video);
      setGestureActive(openPalm);

      if (!openPalm) {
        openPalmStartRef.current = 0;
        return;
      }

      const rawShapePoints = buildHandShapePoints(keypoints, video);
      if (!rawShapePoints.length) return;

      if (!openPalmStartRef.current) {
        openPalmStartRef.current = now;
        return;
      }

      if (now - openPalmStartRef.current >= OPEN_PALM_CONFIRM_MS) {
        handShapeRef.current = normalizeShapePoints(rawShapePoints);
        startTransition();
      }
    };

    const initDetector = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
        });

        if (!mounted) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;

        video.srcObject = stream;
        await video.play();

        const detector = await handPoseDetection.createDetector(
          handPoseDetection.SupportedModels.MediaPipeHands,
          {
            runtime: 'mediapipe',
            modelType: 'full',
            maxHands: 1,
            solutionPath: 'https://cdn.jsdelivr.net/npm/@mediapipe/hands',
          },
        );

        if (!mounted) {
          detector.dispose();
          return;
        }

        detectorRef.current = detector;
        runDetection();
      } catch (initError) {
        console.error('Failed to init camera or detector', initError);
        if (initError?.name === 'NotAllowedError') {
          setError('需要摄像头权限才能继续。');
        } else {
          setError('初始化手势追踪失败，请稍后重试。');
        }
      }
    };

    initDetector();

    return () => {
      mounted = false;
      stopDetection();
    };
  }, [startTransition, stopDetection]);

  return (
    <div className="reboot-opening">
      <Canvas camera={{ position: [0, 0.4, 9.6], fov: 56 }} dpr={[1, 1.5]}>
        <color attach="background" args={['#050505']} />
        <ambientLight intensity={0.3} />

        <ParticleField
          transitionActive={transitionActive}
          transitionProgress={transitionProgress}
          handShapeRef={handShapeRef}
        />
        <CameraRig transitionProgress={transitionProgress} />

        <Text
          position={[0, 0.45, 0]}
          fontSize={0.8}
          color="#ffffff"
          anchorX="center"
          anchorY="middle"
          fillOpacity={Math.max(0, 1 - transitionProgress * 1.3) * (gestureActive ? 0.85 : 1)}
        >
          Project Reboot
        </Text>

        <Html center>
          <div
            className={`reboot-opening__hint ${hintVisible ? 'reboot-opening__hint--visible' : ''} ${
              gestureActive || transitionActive ? 'reboot-opening__hint--active' : ''
            }`}
          >
            五指完整张开，粒子将汇聚为虫洞手形
          </div>
        </Html>
      </Canvas>

      <video ref={videoRef} className="reboot-opening__video" playsInline muted autoPlay />
      {error && <div className="reboot-opening__error">{error}</div>}
    </div>
  );
}

function ParticleField({ transitionActive, transitionProgress, handShapeRef }) {
  const pointsRef = useRef();

  const { geometry, velocities, anchors, driftSeeds, shapeSeeds } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const colors = new Float32Array(PARTICLE_COUNT * 3);
    const vels = new Float32Array(PARTICLE_COUNT * 3);
    const homes = new Float32Array(PARTICLE_COUNT * 3);
    const localDriftSeeds = new Float32Array(PARTICLE_COUNT);
    const localShapeSeeds = new Float32Array(PARTICLE_COUNT);
    const colorInstances = COLOR_POOL.map((hex) => new THREE.Color(hex));

    for (let index = 0; index < PARTICLE_COUNT; index += 1) {
      const i3 = index * 3;

      positions[i3] = THREE.MathUtils.randFloatSpread(22);
      positions[i3 + 1] = THREE.MathUtils.randFloatSpread(12.5);
      positions[i3 + 2] = THREE.MathUtils.randFloatSpread(7);

      homes[i3] = positions[i3];
      homes[i3 + 1] = positions[i3 + 1];
      homes[i3 + 2] = positions[i3 + 2];

      const color = colorInstances[index % colorInstances.length].clone();
      color.offsetHSL(THREE.MathUtils.randFloatSpread(0.02), THREE.MathUtils.randFloatSpread(0.12), 0);
      colors[i3] = color.r;
      colors[i3 + 1] = color.g;
      colors[i3 + 2] = color.b;

      vels[i3] = THREE.MathUtils.randFloatSpread(0.004);
      vels[i3 + 1] = THREE.MathUtils.randFloatSpread(0.004);
      vels[i3 + 2] = THREE.MathUtils.randFloatSpread(0.004);

      localDriftSeeds[index] = Math.random();
      localShapeSeeds[index] = Math.random();
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    return {
      geometry: geo,
      velocities: vels,
      anchors: homes,
      driftSeeds: localDriftSeeds,
      shapeSeeds: localShapeSeeds,
    };
  }, []);

  useFrame((state, delta) => {
    if (!pointsRef.current) return;

    const positionsAttr = pointsRef.current.geometry.attributes.position;
    const positions = positionsAttr.array;
    const handShape = handShapeRef.current;
    const hasShape = handShape.length > 0;

    const scaledDelta = Math.min(delta * 60, 3);
    const collapsePhase = smoothStep(0, 0.48, transitionProgress);
    const shapePhase = smoothStep(0.35, 1, transitionProgress);

    for (let index = 0; index < PARTICLE_COUNT; index += 1) {
      const i3 = index * 3;
      let velocityX = velocities[i3];
      let velocityY = velocities[i3 + 1];
      let velocityZ = velocities[i3 + 2];

      const positionX = positions[i3];
      const positionY = positions[i3 + 1];
      const positionZ = positions[i3 + 2];

      const anchorX = anchors[i3];
      const anchorY = anchors[i3 + 1];
      const anchorZ = anchors[i3 + 2];

      const flowPhase = state.clock.elapsedTime * 0.24 + driftSeeds[index] * Math.PI * 2;
      velocityX += Math.cos(flowPhase + positionY * 0.08) * 0.00016;
      velocityY += Math.sin(flowPhase * 1.25 + positionX * 0.06) * 0.00016;
      velocityZ += Math.sin(flowPhase * 0.92 + positionZ * 0.09) * 0.0001;

      const anchorPull = transitionActive
        ? THREE.MathUtils.lerp(0.0003, 0.00008, collapsePhase)
        : 0.0003;
      velocityX += (anchorX - positionX) * anchorPull;
      velocityY += (anchorY - positionY) * anchorPull;
      velocityZ += (anchorZ - positionZ) * anchorPull;

      const noise = THREE.MathUtils.lerp(0.00028, 0.00005, shapePhase);
      velocityX += (Math.random() - 0.5) * noise;
      velocityY += (Math.random() - 0.5) * noise;
      velocityZ += (Math.random() - 0.5) * noise;

      if (transitionActive) {
        const centerDeltaX = -positionX;
        const centerDeltaY = -positionY;
        const centerDeltaZ = -positionZ;
        const centerDistance = Math.hypot(centerDeltaX, centerDeltaY, centerDeltaZ) + 0.0001;
        const inverseCenterDistance = 1 / centerDistance;

        const centerPull = THREE.MathUtils.lerp(0.0006, 0.085, collapsePhase) * (1 - shapePhase * 0.4);
        const spiralForce = THREE.MathUtils.lerp(0.0004, 0.032, collapsePhase);
        const tunnelForce = THREE.MathUtils.lerp(0.0002, 0.02, collapsePhase);

        velocityX += centerDeltaX * centerPull;
        velocityY += centerDeltaY * centerPull;
        velocityZ += centerDeltaZ * centerPull;

        velocityX += (-positionY * inverseCenterDistance) * spiralForce;
        velocityY += (positionX * inverseCenterDistance) * spiralForce;
        velocityZ += (-positionZ * inverseCenterDistance) * tunnelForce;

        if (hasShape && shapePhase > 0.01) {
          const targetIndex = Math.floor(shapeSeeds[index] * handShape.length);
          const targetPoint = handShape[targetIndex];
          if (targetPoint) {
            const shapeDeltaX = targetPoint.x - positionX;
            const shapeDeltaY = targetPoint.y - positionY;
            const shapeDeltaZ = targetPoint.z - positionZ;
            const shapePull = THREE.MathUtils.lerp(0.001, 0.058, shapePhase);

            velocityX += shapeDeltaX * shapePull;
            velocityY += shapeDeltaY * shapePull;
            velocityZ += shapeDeltaZ * shapePull;
          }
        }
      }

      const damping = transitionActive
        ? THREE.MathUtils.lerp(0.986, 0.9, collapsePhase)
        : 0.986;

      velocityX *= damping;
      velocityY *= damping;
      velocityZ *= damping;

      velocities[i3] = velocityX;
      velocities[i3 + 1] = velocityY;
      velocities[i3 + 2] = velocityZ;

      positions[i3] = positionX + velocityX * scaledDelta;
      positions[i3 + 1] = positionY + velocityY * scaledDelta;
      positions[i3 + 2] = positionZ + velocityZ * scaledDelta;

      if (!transitionActive) {
        if (positions[i3] > 12.5) positions[i3] = -12.5;
        if (positions[i3] < -12.5) positions[i3] = 12.5;
        if (positions[i3 + 1] > 7.4) positions[i3 + 1] = -7.4;
        if (positions[i3 + 1] < -7.4) positions[i3 + 1] = 7.4;
        if (positions[i3 + 2] > 4.6) positions[i3 + 2] = -4.6;
        if (positions[i3 + 2] < -4.6) positions[i3 + 2] = 4.6;
      }
    }

    positionsAttr.needsUpdate = true;

    const rotationWeight = 1 - collapsePhase * 0.8;
    pointsRef.current.rotation.y += 0.0009 * scaledDelta * rotationWeight;
  });

  const collapsePhase = smoothStep(0, 0.48, transitionProgress);
  const shapePhase = smoothStep(0.35, 1, transitionProgress);
  const pointSize = transitionActive
    ? THREE.MathUtils.lerp(0.04, 0.082, collapsePhase) - 0.02 * shapePhase
    : 0.04;

  return (
    <points ref={pointsRef} geometry={geometry}>
      <pointsMaterial
        size={pointSize}
        sizeAttenuation
        transparent
        depthWrite={false}
        vertexColors
        blending={THREE.AdditiveBlending}
        opacity={THREE.MathUtils.lerp(0.9, 1, collapsePhase)}
      />
    </points>
  );
}

function CameraRig({ transitionProgress }) {
  const { camera } = useThree();
  const lookAt = useMemo(() => new THREE.Vector3(0, 0, 0), []);
  const temp = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, delta) => {
    const collapsePhase = smoothStep(0, 0.55, transitionProgress);
    const settlePhase = smoothStep(0.55, 1, transitionProgress);

    let targetZ = THREE.MathUtils.lerp(9.6, 5.4, collapsePhase);
    targetZ = THREE.MathUtils.lerp(targetZ, 6.25, settlePhase);

    let targetY = THREE.MathUtils.lerp(0.4, 0.06, collapsePhase);
    targetY = THREE.MathUtils.lerp(targetY, 0.16, settlePhase);

    temp.set(0, targetY, targetZ);
    camera.position.lerp(temp, 1 - Math.pow(0.001, delta * 60));
    camera.lookAt(lookAt);
  });

  return null;
}

function getLandmark(keypoints, name) {
  return keypoints.find((point) => point?.name === name) ?? keypoints[LANDMARK_INDEX[name]];
}

function distance3(pointA, pointB) {
  if (!pointA || !pointB) return 0;
  return Math.hypot(pointA.x - pointB.x, pointA.y - pointB.y, (pointA.z ?? 0) - (pointB.z ?? 0));
}

function isOpenPalm(keypoints, video) {
  const wrist = getLandmark(keypoints, 'wrist');
  if (!wrist) return false;

  const fingersExtended = FINGER_DEFS.every(({ tip, base }) => {
    const tipPoint = getLandmark(keypoints, tip);
    const basePoint = getLandmark(keypoints, base);
    if (!tipPoint || !basePoint) return false;
    return distance3(tipPoint, wrist) > distance3(basePoint, wrist) * 1.25;
  });

  if (!fingersExtended) return false;

  const thumbTip = getLandmark(keypoints, 'thumb_tip');
  const thumbMcp = getLandmark(keypoints, 'thumb_mcp');
  const indexBase = getLandmark(keypoints, 'index_finger_mcp');
  const pinkyBase = getLandmark(keypoints, 'pinky_finger_mcp');

  const handWidth = indexBase && pinkyBase ? distance3(indexBase, pinkyBase) : 1;
  const thumbSpread = thumbTip && indexBase ? distance3(thumbTip, indexBase) : 0;
  const thumbReach = thumbTip && wrist ? distance3(thumbTip, wrist) : 0;
  const thumbBaseReach = thumbMcp && wrist ? distance3(thumbMcp, wrist) : 1;

  if (!(thumbSpread > handWidth * 0.35 && thumbReach > thumbBaseReach * 1.1)) {
    return false;
  }

  const indexTip = getLandmark(keypoints, 'index_finger_tip');
  const middleTip = getLandmark(keypoints, 'middle_finger_tip');
  const ringTip = getLandmark(keypoints, 'ring_finger_tip');
  const pinkyTip = getLandmark(keypoints, 'pinky_finger_tip');
  const indexMcp = getLandmark(keypoints, 'index_finger_mcp');
  const middleMcp = getLandmark(keypoints, 'middle_finger_mcp');
  const ringMcp = getLandmark(keypoints, 'ring_finger_mcp');
  const pinkyMcp = getLandmark(keypoints, 'pinky_finger_mcp');
  const tipSpread = indexTip && pinkyTip ? distance3(indexTip, pinkyTip) : 0;

  if (tipSpread <= handWidth * 0.92) return false;

  const normalizedIndexTip = normalizeLandmarkPoint(indexTip, video);
  const normalizedMiddleTip = normalizeLandmarkPoint(middleTip, video);
  const normalizedRingTip = normalizeLandmarkPoint(ringTip, video);
  const normalizedPinkyTip = normalizeLandmarkPoint(pinkyTip, video);
  const normalizedIndexMcp = normalizeLandmarkPoint(indexMcp, video);
  const normalizedMiddleMcp = normalizeLandmarkPoint(middleMcp, video);
  const normalizedRingMcp = normalizeLandmarkPoint(ringMcp, video);
  const normalizedPinkyMcp = normalizeLandmarkPoint(pinkyMcp, video);

  if (
    !normalizedIndexTip ||
    !normalizedMiddleTip ||
    !normalizedRingTip ||
    !normalizedPinkyTip ||
    !normalizedIndexMcp ||
    !normalizedMiddleMcp ||
    !normalizedRingMcp ||
    !normalizedPinkyMcp
  ) {
    return false;
  }

  const fingersAboveMcp =
    normalizedIndexTip.y < normalizedIndexMcp.y - 0.01 &&
    normalizedMiddleTip.y < normalizedMiddleMcp.y - 0.01 &&
    normalizedRingTip.y < normalizedRingMcp.y - 0.01 &&
    normalizedPinkyTip.y < normalizedPinkyMcp.y - 0.01;

  if (!fingersAboveMcp) return false;

  const gap1 = Math.hypot(normalizedIndexTip.x - normalizedMiddleTip.x, normalizedIndexTip.y - normalizedMiddleTip.y);
  const gap2 = Math.hypot(normalizedMiddleTip.x - normalizedRingTip.x, normalizedMiddleTip.y - normalizedRingTip.y);
  const gap3 = Math.hypot(normalizedRingTip.x - normalizedPinkyTip.x, normalizedRingTip.y - normalizedPinkyTip.y);
  const normalizedHandWidth = Math.hypot(
    normalizedIndexMcp.x - normalizedPinkyMcp.x,
    normalizedIndexMcp.y - normalizedPinkyMcp.y,
  );

  return gap1 > normalizedHandWidth * 0.11 && gap2 > normalizedHandWidth * 0.11 && gap3 > normalizedHandWidth * 0.11;
}

function estimateKeypointConfidence(keypoints) {
  if (!Array.isArray(keypoints) || !keypoints.length) return 0;
  let scoreTotal = 0;
  let scoreCount = 0;

  for (const keypoint of keypoints) {
    if (typeof keypoint?.score === 'number') {
      scoreTotal += keypoint.score;
      scoreCount += 1;
    }
  }

  if (!scoreCount) return 1;
  return scoreTotal / scoreCount;
}

function isReliableHandGeometry(keypoints, video) {
  const wrist = normalizeLandmarkPoint(getLandmark(keypoints, 'wrist'), video);
  const indexMcp = normalizeLandmarkPoint(getLandmark(keypoints, 'index_finger_mcp'), video);
  const pinkyMcp = normalizeLandmarkPoint(getLandmark(keypoints, 'pinky_finger_mcp'), video);
  const middleTip = normalizeLandmarkPoint(getLandmark(keypoints, 'middle_finger_tip'), video);

  if (!wrist || !indexMcp || !pinkyMcp || !middleTip) return false;

  const handWidth = Math.hypot(indexMcp.x - pinkyMcp.x, indexMcp.y - pinkyMcp.y);
  const handHeight = Math.hypot(middleTip.x - wrist.x, middleTip.y - wrist.y);

  if (handWidth < 0.06 || handHeight < 0.08) {
    return false;
  }

  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;

  for (const keypoint of keypoints) {
    const normalized = normalizeLandmarkPoint(keypoint, video);
    if (!normalized) continue;
    minX = Math.min(minX, normalized.x);
    maxX = Math.max(maxX, normalized.x);
    minY = Math.min(minY, normalized.y);
    maxY = Math.max(maxY, normalized.y);
  }

  const boxArea = Math.max(0, maxX - minX) * Math.max(0, maxY - minY);
  return boxArea > 0.018;
}

function normalizeLandmarkPoint(landmark, video) {
  if (!landmark || !video?.videoWidth || !video?.videoHeight) return null;
  const isNormalized = landmark.x >= 0 && landmark.x <= 1 && landmark.y >= 0 && landmark.y <= 1;
  if (isNormalized) {
    return { x: landmark.x, y: landmark.y, z: landmark.z ?? 0 };
  }
  return {
    x: landmark.x / video.videoWidth,
    y: landmark.y / video.videoHeight,
    z: landmark.z ?? 0,
  };
}

function buildHandShapePoints(keypoints, video) {
  const points = [];

  FINGER_CHAINS.forEach((chain, fingerIndex) => {
    const chainPoints = chain
      .map((name) => projectToScene(getLandmark(keypoints, name), video))
      .filter(Boolean);

    for (let index = 0; index < chainPoints.length - 1; index += 1) {
      const start = chainPoints[index];
      const end = chainPoints[index + 1];
      const radius = fingerIndex === 0 ? 0.11 : 0.1 - fingerIndex * 0.007;
      addTubePoints(points, start, end, 12, radius, fingerIndex * 12 + index);
    }
  });

  const wrist = projectToScene(getLandmark(keypoints, 'wrist'), video);
  const thumbCmc = projectToScene(getLandmark(keypoints, 'thumb_cmc'), video);
  const indexBase = projectToScene(getLandmark(keypoints, 'index_finger_mcp'), video);
  const middleBase = projectToScene(getLandmark(keypoints, 'middle_finger_mcp'), video);
  const ringBase = projectToScene(getLandmark(keypoints, 'ring_finger_mcp'), video);
  const pinkyBase = projectToScene(getLandmark(keypoints, 'pinky_finger_mcp'), video);

  if (wrist && thumbCmc && indexBase) {
    fillTriangle(points, wrist, thumbCmc, indexBase, 110, 1);
  }
  if (wrist && indexBase && pinkyBase) {
    fillTriangle(points, wrist, indexBase, pinkyBase, 180, 2);
  }
  if (indexBase && middleBase && ringBase) {
    fillTriangle(points, indexBase, middleBase, ringBase, 85, 3);
  }
  if (indexBase && ringBase && pinkyBase) {
    fillTriangle(points, indexBase, ringBase, pinkyBase, 85, 4);
  }

  if (wrist && indexBase) addTubePoints(points, wrist, indexBase, 10, 0.1, 20);
  if (wrist && pinkyBase) addTubePoints(points, wrist, pinkyBase, 10, 0.1, 21);
  if (thumbCmc && pinkyBase) addTubePoints(points, thumbCmc, pinkyBase, 12, 0.09, 22);

  return points;
}

function normalizeShapePoints(points) {
  if (!points.length) return [];

  let centerX = 0;
  let centerY = 0;
  let centerZ = 0;
  for (const point of points) {
    centerX += point.x;
    centerY += point.y;
    centerZ += point.z;
  }

  centerX /= points.length;
  centerY /= points.length;
  centerZ /= points.length;

  let maxRadius = 0;
  for (const point of points) {
    const dx = point.x - centerX;
    const dy = point.y - centerY;
    const dz = point.z - centerZ;
    maxRadius = Math.max(maxRadius, Math.hypot(dx, dy, dz));
  }

  const scale = maxRadius > 0 ? 2.2 / maxRadius : 1;

  return points.map((point) => ({
    x: (point.x - centerX) * scale,
    y: (point.y - centerY) * scale,
    z: (point.z - centerZ) * scale * 0.85,
  }));
}

function addTubePoints(points, start, end, steps, radius, seed) {
  const tangentX = end.x - start.x;
  const tangentY = end.y - start.y;
  const tangentLength = Math.hypot(tangentX, tangentY) || 1;
  const normalX = -tangentY / tangentLength;
  const normalY = tangentX / tangentLength;

  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const center = lerpPoint(start, end, t);

    for (let ring = 0; ring < 6; ring += 1) {
      const angle = (ring / 6) * Math.PI * 2 + step * 0.17 + seed * 0.29;
      const radial = radius * (0.82 + 0.2 * hash01(seed * 4.1 + ring * 1.7 + step * 0.9));
      const offsetX = normalX * Math.cos(angle) * radial;
      const offsetY = normalY * Math.cos(angle) * radial;
      const offsetZ = Math.sin(angle) * radial * 0.65;

      points.push({
        x: center.x + offsetX,
        y: center.y + offsetY,
        z: center.z + offsetZ,
      });
    }
  }
}

function fillTriangle(points, pointA, pointB, pointC, amount, seed) {
  for (let index = 0; index < amount; index += 1) {
    const randA = hash01(index * 0.73 + seed * 1.17);
    const randB = hash01(index * 1.31 + seed * 2.29);
    const sqrtA = Math.sqrt(randA);
    const weightA = 1 - sqrtA;
    const weightB = sqrtA * (1 - randB);
    const weightC = sqrtA * randB;

    points.push({
      x: pointA.x * weightA + pointB.x * weightB + pointC.x * weightC,
      y: pointA.y * weightA + pointB.y * weightB + pointC.y * weightC,
      z: pointA.z * weightA + pointB.z * weightB + pointC.z * weightC,
    });
  }
}

function hash01(value) {
  const sinValue = Math.sin(value * 12.9898) * 43758.5453;
  return sinValue - Math.floor(sinValue);
}

function lerpPoint(start, end, t) {
  return {
    x: THREE.MathUtils.lerp(start.x, end.x, t),
    y: THREE.MathUtils.lerp(start.y, end.y, t),
    z: THREE.MathUtils.lerp(start.z, end.z, t),
  };
}

function smoothStep(edge0, edge1, value) {
  if (edge0 === edge1) return value < edge0 ? 0 : 1;
  const normalized = THREE.MathUtils.clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return normalized * normalized * (3 - 2 * normalized);
}

function projectToScene(landmark, video) {
  if (!landmark || !video || !video.videoWidth || !video.videoHeight) return null;

  const isNormalized = landmark.x >= 0 && landmark.x <= 1 && landmark.y >= 0 && landmark.y <= 1;
  const xNorm = isNormalized ? landmark.x : landmark.x / video.videoWidth;
  const yNorm = isNormalized ? landmark.y : landmark.y / video.videoHeight;

  const x = (xNorm - 0.5) * 6.4;
  const y = (0.5 - yNorm) * 4.6;
  const z = THREE.MathUtils.clamp((landmark.z ?? 0) * 4, -1.4, 1.4);

  return { x, y, z };
}
