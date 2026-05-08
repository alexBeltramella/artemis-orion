import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Line, useGLTF, useProgress, useTexture } from "@react-three/drei";
import {
  AdditiveBlending,
  BackSide,
  Box3,
  CatmullRomCurve3,
  Color,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  SRGBColorSpace,
  Vector3,
  type Group,
  type Texture,
} from "three";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

import "./orbitSection.css";
import StarsLayer from "../estrellas/StarsLayer";

gsap.registerPlugin(ScrollTrigger);

type TransformConfig = {
  name: string;
  position: readonly [number, number, number];
  rotation: readonly [number, number, number];
  scale: readonly [number, number, number];
};

type ScrollStage = {
  id: string;
  scrollStart: number;
  scrollEnd: number;
  pathStart: number;
  pathEnd: number;
};

const MODEL_PARTS = {
  earth: {
    name: "earth",
    position: [-1.6, 4, 0],
    rotation: [0, 0, 0],
    scale: [0.58, 0.58, 0.58],
  },
  moon: {
    name: "moon",
    position: [-1.4, -1, 0],
    rotation: [0, 0, 0],
    scale: [0.58, 0.58, 0.58],
  },
  path: {
    name: "ShipPath",
    position: [-1.6, 4, 0],
    rotation: [0, 0, 0],
    scale: [0.58, 0.58, 0.58],
  },
} satisfies Record<string, TransformConfig>;

const ORION_SPACECRAFT = {
  pathStart: 0,
  orbitEnd: 0.28,
  pathEnd: 1,
  scrollDistance: 6000,
};


const ORION_SCROLL_STAGES = [
  {
    id: "earth-orbit-approach",
    scrollStart: 0,
    scrollEnd: 0.11,
    pathStart: 0,
    pathEnd: 0.15,
  },
  {
    id: "earth-orbit-card-zone",
    scrollStart: 0.11,
    scrollEnd: 0.22,
    pathStart: 0.15,
    pathEnd: 0.25,
  },
  {
    id: "trans-lunar-injection",
    scrollStart: 0.22,
    scrollEnd: 0.38,
    pathStart: 0.25,
    pathEnd: 0.46,
  },
  {
    id: "deep-space-card-zone",
    scrollStart: 0.38,
    scrollEnd: 0.5,
    pathStart: 0.46,
    pathEnd: 0.5,
  },
  {
    id: "lunar-transfer",
    scrollStart: 0.5,
    scrollEnd: 0.64,
    pathStart: 0.5,
    pathEnd: 0.72,
  },
  {
    id: "lunar-arrival-card-zone",
    scrollStart: 0.64,
    scrollEnd: 0.75,
    pathStart: 0.72,
    pathEnd: 0.78,
  },
  {
    id: "mission-finale",
    scrollStart: 0.75,
    scrollEnd: 0.9,
    pathStart: 0.78,
    pathEnd: 1,
  },
] satisfies readonly ScrollStage[];

const PATH_CURVE_ARC_DIVISIONS = 1400;
const SHIP_PATH_LINE_POINTS = 260;
const PLANET_SEGMENTS = 96;
const TEXTURE_ANISOTROPY = 8;

const ORION_MODEL = {
  name: "orionspacecraft",
  position: [0, 0, 0],
  rotation: [0.1, -Math.PI / 2, -1.5],
  scale: [0.054, 0.054, 0.054],
} satisfies TransformConfig;

const PATH_POINT_NAME = /^PathPoint_(\d+)$/;

const SHIP_PATH_LINE = {
  color: "#c8d8ff",
  opacity: 0.55,
  lineWidth: 0.7,
};

const EARTH_EFFECTS = {
  rotation: [-1.1, -0.4, 0] as const,
  cloudScale: 1.01,
  cloudOpacity: 0.70,
  cloudRotationSpeed: 0.01,
  atmosphereScale: 1.018,
  atmosphereColor: "#55bfff",
  atmosphereIntensity: 0.60,
  glowScale: 1.045,
  glowOpacity: 0.018,
  nightIntensity: 2.1,
  sunIntensity: 2,
  sunHighlight: 0.25,
  sunColor: "#ffe2a8",
};

const EARTH_TEXTURES = {
  day: "https://threejs.org/examples/textures/planets/earth_atmos_2048.jpg",
  clouds: "https://threejs.org/examples/textures/planets/earth_clouds_1024.png",
  night: "https://threejs.org/examples/textures/planets/earth_lights_2048.png",
};

const SUN_POSITION = [-8, 6, -4] as const;
const SUN_DIRECTION = new Vector3(...SUN_POSITION).normalize();

function easeStageProgress(progress: number) {
  return 0.5 - Math.cos(progress * Math.PI) / 2;
}

function getStageLocalProgress(stage: ScrollStage, scrollProgress: number) {
  const stageScrollLength = stage.scrollEnd - stage.scrollStart;

  if (stageScrollLength <= 0) return 0;

  return gsap.utils.clamp(
    0,
    1,
    (scrollProgress - stage.scrollStart) / stageScrollLength
  );
}

function getStageForScrollProgress(scrollProgress: number) {
  return ORION_SCROLL_STAGES.find((stage) => (
    scrollProgress <= stage.scrollEnd
  )) ?? ORION_SCROLL_STAGES[ORION_SCROLL_STAGES.length - 1];
}

function getPathProgressFromScroll(scrollProgress: number) {
  const clampedScrollProgress = gsap.utils.clamp(0, 1, scrollProgress);
  const stage = getStageForScrollProgress(clampedScrollProgress);
  const localProgress = easeStageProgress(
    getStageLocalProgress(stage, clampedScrollProgress)
  );

  return gsap.utils.interpolate(stage.pathStart, stage.pathEnd, localProgress);
}

function getScrollProgressForPathProgress(pathProgress: number) {
  const stage = ORION_SCROLL_STAGES.find((currentStage) => (
    pathProgress >= currentStage.pathStart && pathProgress <= currentStage.pathEnd
  ));

  if (!stage) return pathProgress;

  const pathLength = stage.pathEnd - stage.pathStart;

  if (pathLength <= 0) return stage.scrollEnd;

  const localProgress = gsap.utils.clamp(
    0,
    1,
    (pathProgress - stage.pathStart) / pathLength
  );

  return gsap.utils.interpolate(stage.scrollStart, stage.scrollEnd, localProgress);
}

function getOrbitScrollDistance() {
  return ORION_SPACECRAFT.scrollDistance * getScrollProgressForPathProgress(
    ORION_SPACECRAFT.orbitEnd
  );
}

function applyTransform(object: Object3D | null | undefined, transform: TransformConfig) {
  if (!object) {
    console.warn(`No se encontro el objeto 3D: ${transform.name}`);
    return;
  }

  object.position.set(...transform.position);
  object.rotation.set(...transform.rotation);
  object.scale.set(...transform.scale);
  object.updateMatrixWorld(true);
}

function getObjectBounds(scene: Object3D, transform: TransformConfig) {
  const object = scene.getObjectByName(transform.name);

  if (!object) {
    console.warn(`No se encontro el objeto 3D: ${transform.name}`);
    return null;
  }

  applyTransform(object, transform);
  scene.updateWorldMatrix(true, true);

  const box = new Box3().setFromObject(object);
  const size = box.getSize(new Vector3());
  const radius = Math.max(size.x, size.y, size.z) / 2;

  if (!Number.isFinite(radius) || radius <= 0) return null;

  return {
    center: box.getCenter(new Vector3()),
    radius,
  };
}

function isDescendantOf(object: Object3D, ancestor: Object3D) {
  let parent = object.parent;

  while (parent) {
    if (parent === ancestor) return true;
    parent = parent.parent;
  }

  return false;
}

function applyPathTransformToPoint(point: Vector3) {
  const pathTransform = new Object3D();

  pathTransform.position.set(...MODEL_PARTS.path.position);
  pathTransform.rotation.set(...MODEL_PARTS.path.rotation);
  pathTransform.scale.set(...MODEL_PARTS.path.scale);
  pathTransform.updateMatrixWorld(true);

  return point.applyMatrix4(pathTransform.matrixWorld);
}

function getPathPointsFromEmpties(scene: Object3D) {
  const path = scene.getObjectByName(MODEL_PARTS.path.name);
  const points: Array<{ order: number; position: Vector3 }> = [];

  applyTransform(path, MODEL_PARTS.path);
  scene.updateWorldMatrix(true, true);

  scene.traverse((child) => {
    const match = child.name.match(PATH_POINT_NAME);

    if (!match) return;

    const position = child.getWorldPosition(new Vector3());

    points.push({
      order: Number(match[1] ?? 0),
      position: path && isDescendantOf(child, path)
        ? position
        : applyPathTransformToPoint(position),
    });
  });

  return points
    .sort((a, b) => a.order - b.order)
    .map((point) => point.position);
}

function getPathPointsFromMesh(scene: Object3D) {
  const path = scene.getObjectByName(MODEL_PARTS.path.name);

  if (!path) {
    console.warn(`No se encontro el objeto 3D: ${MODEL_PARTS.path.name}`);
    return [];
  }

  applyTransform(path, MODEL_PARTS.path);
  path.updateWorldMatrix(true, true);

  const points: Vector3[] = [];

  path.traverse((child) => {
    if (!(child instanceof Mesh) || !child.geometry?.attributes?.position) return;

    const position = child.geometry.attributes.position;

    for (let i = 0; i < position.count; i++) {
      const point = new Vector3(
        position.getX(i),
        position.getY(i),
        position.getZ(i)
      );

      child.localToWorld(point);
      points.push(point);
    }
  });

  return points;
}

function getShipPathPoints(scene: Object3D) {
  const emptyPoints = getPathPointsFromEmpties(scene);

  return emptyPoints.length > 1
    ? emptyPoints
    : getPathPointsFromMesh(scene);
}

function UseBlenderCamera() {
  const { scene, cameras } = useGLTF("/models/artemis-scene.glb");
  const { set, size } = useThree();

  useEffect(() => {
    const cameraFromGLB =
      cameras[0] || scene.getObjectByName("Camera");

    if (
      cameraFromGLB instanceof OrthographicCamera ||
      cameraFromGLB instanceof PerspectiveCamera
    ) {
      if (cameraFromGLB instanceof PerspectiveCamera) {
        cameraFromGLB.aspect = size.width / size.height;
      }

      cameraFromGLB.updateMatrixWorld(true);
      cameraFromGLB.updateProjectionMatrix();
      set({ camera: cameraFromGLB });
    }
  }, [scene, cameras, set, size]);

  return null;
}

function OrbitLoadingScreen({ ready }: { ready: boolean }) {
  const { active, progress } = useProgress();
  const [visible, setVisible] = useState(true);
  const [fallbackReady, setFallbackReady] = useState(false);
  const loaded = (ready || fallbackReady) && !active && progress >= 100;

  useEffect(() => {
    if (ready || progress < 100) return;

    const timeout = window.setTimeout(() => {
      setFallbackReady(true);
    }, 2200);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [progress, ready]);

  useEffect(() => {
    if (!loaded) {
      setVisible(true);
      return;
    }

    const timeout = window.setTimeout(() => {
      setVisible(false);
    }, 650);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [loaded]);

  if (!visible) return null;

  const percentage = Math.min(100, Math.max(0, Math.round(progress)));

  return (
    <div className={`orbit-loader${loaded ? " orbit-loader-hidden" : ""}`}>
      <div className="orbit-loader-panel">
        <p className="orbit-loader-kicker">ARTEMIS II</p>
        <h2 className="orbit-loader-title">Cargando mision</h2>
        <div className="orbit-loader-track" aria-hidden="true">
          <div
            className="orbit-loader-progress"
            style={{ width: `${percentage}%` }}
          />
        </div>
        <p className="orbit-loader-percent">{percentage}%</p>
      </div>
    </div>
  );
}

function SceneReady({ onReady }: { onReady: () => void }) {
  const notifiedRef = useRef(false);

  useFrame(() => {
    if (notifiedRef.current) return;

    notifiedRef.current = true;
    onReady();
  });

  return null;
}

function ArtemisSceneModel() {
  const { scene } = useGLTF("/models/artemis-scene.glb");
  const groupRef = useRef<Group>(null);

  useEffect(() => {
    const earth = scene.getObjectByName(MODEL_PARTS.earth.name);

    applyTransform(earth, MODEL_PARTS.earth);
    applyTransform(scene.getObjectByName(MODEL_PARTS.moon.name), MODEL_PARTS.moon);
    const path = scene.getObjectByName(MODEL_PARTS.path.name);

    applyTransform(path, MODEL_PARTS.path);

    if (earth) {
      earth.visible = false;
    }

    if (path) {
      path.visible = false;
    }
  }, [scene]);

  useEffect(() => {
    const earth = scene.getObjectByName(MODEL_PARTS.earth.name);

    scene.traverse((child) => {
      if (!(child instanceof Mesh)) return;

      child.castShadow = true;
      child.receiveShadow = true;

      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];

      materials.forEach((material) => {
        if (material instanceof MeshStandardMaterial) {
          const isEarthMaterial = earth && (child === earth || isDescendantOf(child, earth));

          material.roughness = isEarthMaterial ? 0.92 : 0.7;
          material.metalness = 0;
          material.envMapIntensity = isEarthMaterial ? 0.18 : 0.8;

          if (isEarthMaterial) {
            material.emissive = new Color("#03152c");
            material.emissiveIntensity = 0.06;
          }
        }

        const texturedMaterial = material as typeof material & {
          map?: Texture | null;
        };

        if (texturedMaterial.map) {
          texturedMaterial.map.colorSpace = SRGBColorSpace;
          texturedMaterial.map.anisotropy = 12;
          texturedMaterial.map.needsUpdate = true;
        }

        material.needsUpdate = true;
      });
    });
  }, [scene]);

  return (
    <group ref={groupRef}>
      <primitive object={scene} />
    </group>
  );
}

function EarthEnhancements() {
  const { scene } = useGLTF("/models/artemis-scene.glb");
  const cloudsRef = useRef<Mesh>(null);
  const earthBounds = useMemo(() => getObjectBounds(scene, MODEL_PARTS.earth), [scene]);
  const [dayTexture, cloudTexture, nightTexture] = useTexture([
    EARTH_TEXTURES.day,
    EARTH_TEXTURES.clouds,
    EARTH_TEXTURES.night,
  ]);
  const sunDirection = useMemo(() => SUN_DIRECTION.clone(), []);
  const earthUniforms = useMemo(() => ({
    dayMap: { value: dayTexture },
    nightMap: { value: nightTexture },
    sunDirection: { value: sunDirection },
    nightIntensity: { value: EARTH_EFFECTS.nightIntensity },
    sunIntensity: { value: EARTH_EFFECTS.sunIntensity },
    sunHighlight: { value: EARTH_EFFECTS.sunHighlight },
    sunColor: { value: new Color(EARTH_EFFECTS.sunColor) },
  }), [dayTexture, nightTexture, sunDirection]);
  const atmosphereUniforms = useMemo(() => ({
    glowColor: { value: new Color(EARTH_EFFECTS.atmosphereColor) },
    sunDirection: { value: sunDirection },
    intensity: { value: EARTH_EFFECTS.atmosphereIntensity },
  }), [sunDirection]);

  useEffect(() => {
    [dayTexture, cloudTexture, nightTexture].forEach((texture) => {
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = TEXTURE_ANISOTROPY;
      texture.needsUpdate = true;
    });
  }, [dayTexture, cloudTexture, nightTexture]);

  useFrame((_, delta) => {
    if (!cloudsRef.current) return;

    cloudsRef.current.rotation.y += delta * EARTH_EFFECTS.cloudRotationSpeed;
  });

  if (!earthBounds) return null;

  const earthRadius = earthBounds.radius;
  const cloudRadius = earthBounds.radius * EARTH_EFFECTS.cloudScale;
  const atmosphereRadius = earthBounds.radius * EARTH_EFFECTS.atmosphereScale;
  const glowRadius = earthBounds.radius * EARTH_EFFECTS.glowScale;

  return (
    <group position={earthBounds.center} rotation={EARTH_EFFECTS.rotation}>
      <mesh>
        <sphereGeometry args={[earthRadius, PLANET_SEGMENTS, PLANET_SEGMENTS]} />
        <shaderMaterial
          uniforms={earthUniforms}
          vertexShader={`
            varying vec2 vUv;
            varying vec3 vWorldNormal;

            void main() {
              vUv = uv;
              vWorldNormal = normalize(mat3(modelMatrix) * normal);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={`
            uniform sampler2D dayMap;
            uniform sampler2D nightMap;
            uniform vec3 sunDirection;
            uniform vec3 sunColor;
            uniform float nightIntensity;
            uniform float sunIntensity;
            uniform float sunHighlight;
            varying vec2 vUv;
            varying vec3 vWorldNormal;

            void main() {
              vec3 normal = normalize(vWorldNormal);
              float sunlight = dot(normal, normalize(sunDirection));
              float directLight = max(sunlight, 0.0);
              float dayMix = smoothstep(-0.08, 0.18, sunlight);
              vec3 day = texture2D(dayMap, vUv).rgb;
              vec3 night = texture2D(nightMap, vUv).rgb * nightIntensity;
              vec3 nightOcean = vec3(0.006, 0.012, 0.026) * (1.0 - dayMix);
              vec3 sunlightColor = day * (1.0 + directLight * sunIntensity);
              sunlightColor += sunColor * pow(directLight, 3.0) * sunHighlight;
              vec3 color = mix(night + nightOcean, sunlightColor, dayMix);

              gl_FragColor = vec4(color, 1.0);
            }
          `}
        />
      </mesh>

      <mesh ref={cloudsRef}>
        <sphereGeometry args={[cloudRadius, PLANET_SEGMENTS, PLANET_SEGMENTS]} />
        <meshStandardMaterial
          map={cloudTexture}
          alphaMap={cloudTexture}
          color="#ffffff"
          transparent
          opacity={EARTH_EFFECTS.cloudOpacity}
          roughness={1}
          metalness={0}
          depthWrite={false}
        />
      </mesh>

      <mesh>
        <sphereGeometry args={[atmosphereRadius, PLANET_SEGMENTS, PLANET_SEGMENTS]} />
        <shaderMaterial
          transparent
          depthWrite={false}
          side={BackSide}
          blending={AdditiveBlending}
          uniforms={atmosphereUniforms}
          vertexShader={`
            varying vec3 vViewNormal;
            varying vec3 vWorldNormal;

            void main() {
              vViewNormal = normalize(normalMatrix * normal);
              vWorldNormal = normalize(mat3(modelMatrix) * normal);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={`
            uniform vec3 glowColor;
            uniform vec3 sunDirection;
            uniform float intensity;
            varying vec3 vViewNormal;
            varying vec3 vWorldNormal;

            void main() {
              float rim = 1.0 - abs(dot(normalize(vViewNormal), vec3(0.0, 0.0, 1.0)));
              float sun = smoothstep(-0.25, 0.8, dot(normalize(vWorldNormal), normalize(sunDirection)));
              rim = pow(clamp(rim, 0.0, 1.0), 3.4);
              gl_FragColor = vec4(glowColor, rim * (0.18 + sun * 0.82) * intensity);
            }
          `}
        />
      </mesh>

      <mesh>
        <sphereGeometry args={[glowRadius, PLANET_SEGMENTS, PLANET_SEGMENTS]} />
        <meshBasicMaterial
          color={EARTH_EFFECTS.atmosphereColor}
          transparent
          opacity={EARTH_EFFECTS.glowOpacity}
          depthWrite={false}
          side={BackSide}
          blending={AdditiveBlending}
        />
      </mesh>
    </group>
  );
}

function ShipPathLine() {
  const { scene } = useGLTF("/models/artemis-scene.glb");

  const points = useMemo(() => {
    const pathPoints = getShipPathPoints(scene);

    if (pathPoints.length < 2) return [];

    const curve = new CatmullRomCurve3(pathPoints, false, "centripetal", 0.3);
    curve.arcLengthDivisions = PATH_CURVE_ARC_DIVISIONS;
    curve.updateArcLengths();

    return curve.getPoints(SHIP_PATH_LINE_POINTS);
  }, [scene]);

  if (points.length < 2) return null;

  return (
    <Line
      points={points}
      color={SHIP_PATH_LINE.color}
      transparent
      opacity={SHIP_PATH_LINE.opacity}
      lineWidth={SHIP_PATH_LINE.lineWidth}
      depthWrite={false}
    />
  );
}

function OrionSpacecraft({ sectionRef }: { sectionRef: RefObject<HTMLDivElement | null> }) {
  const { scene: artemisScene } = useGLTF("/models/artemis-scene.glb");
  const { scene: spacecraftScene } = useGLTF("/models/orionspacecraft.glb");
  const spacecraftRef = useRef<Group>(null);
  const pointRef = useRef(new Vector3());
  const nextPointRef = useRef(new Vector3());
  const progressRef = useRef({ value: ORION_SPACECRAFT.pathStart });

  const pathCurve = useMemo(() => {
    const points = getShipPathPoints(artemisScene);

    if (points.length < 2) return null;

    const curve = new CatmullRomCurve3(points, false, "centripetal", 0.3);
    curve.arcLengthDivisions = PATH_CURVE_ARC_DIVISIONS;
    curve.updateArcLengths();

    return curve;
  }, [artemisScene]);

  useEffect(() => {
    spacecraftScene.traverse((child) => {
      if (!(child instanceof Mesh)) return;

      child.castShadow = true;
      child.receiveShadow = true;
    });
  }, [spacecraftScene]);

  useLayoutEffect(() => {
    const section = sectionRef.current;

    if (!section || !pathCurve) return;

    progressRef.current.value = ORION_SPACECRAFT.pathStart;

    const orbitScrollDistance = getOrbitScrollDistance();

    const progressTrigger = ScrollTrigger.create({
      trigger: section,
      start: "top top",
      end: `+=${ORION_SPACECRAFT.scrollDistance}`,
      onUpdate: (self) => {
        progressRef.current.value = getPathProgressFromScroll(self.progress);
      },
    });

    const orbitPinTrigger = ScrollTrigger.create({
      trigger: section,
      start: "top top",
      end: `+=${orbitScrollDistance}`,
      pin: section,
      pinSpacing: false,
      anticipatePin: 1,
    });

    return () => {
      progressTrigger.kill();
      orbitPinTrigger.kill();
    };
  }, [pathCurve, sectionRef]);

  useFrame(() => {
    if (!spacecraftRef.current || !pathCurve) return;

    const progress = gsap.utils.clamp(
      Math.min(ORION_SPACECRAFT.pathStart, ORION_SPACECRAFT.pathEnd),
      Math.max(ORION_SPACECRAFT.pathStart, ORION_SPACECRAFT.pathEnd),
      progressRef.current.value
    );
    const point = pathCurve.getPointAt(progress, pointRef.current);
    const nextPoint = pathCurve.getPointAt(
      gsap.utils.clamp(
        Math.min(ORION_SPACECRAFT.pathStart, ORION_SPACECRAFT.pathEnd),
        Math.max(ORION_SPACECRAFT.pathStart, ORION_SPACECRAFT.pathEnd),
        progress + 0.002
      ),
      nextPointRef.current
    );

    spacecraftRef.current.position.copy(point);
    spacecraftRef.current.lookAt(nextPoint);
  });

  return (
    <group ref={spacecraftRef}>
      <primitive
        object={spacecraftScene}
        position={ORION_MODEL.position}
        rotation={ORION_MODEL.rotation}
        scale={ORION_MODEL.scale}
      />
    </group>
  );
}

export default function OrbitSection() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const [sceneReady, setSceneReady] = useState(false);

  return (
    <section ref={sectionRef} className="orbit" aria-labelledby="orbit-title">
      <StarsLayer />
      <OrbitLoadingScreen ready={sceneReady} />

      <div className="hero-info">
        <p className="hero-kicker">
          PROGRAMA ARTEMIS NASA · MISION <span>2026</span>
        </p>

        <h1 id="orbit-title" className="hero-title hero-title-main">
          ORION
        </h1>

        <h2 className="hero-title hero-title-secondary">ARTEMIS II</h2>

        <p className="hero-description">
          La primera misión tripulada más allá de la órbita terrestre en más de{" "}
          <span>50</span> años. Cuatro astronautas. <span>200.000</span> millas.{" "}
          <span>10</span> días que darán forma al futuro de la exploración
          humana.
        </p>

        <p className="hero-crew">
          Reid Wiseman <span>-</span> Victor Glover <span>-</span> Christina Koch{" "}
          <span>-</span> Jeremy Hansen
        </p>
      </div>

      <div className="artemis-canvas-wrap">
        <Canvas  gl={{ alpha: true, antialias: true }}>
          <ambientLight intensity={0.08} />
          <hemisphereLight args={["#8fb8ff", "#02030a", 0.12]} />
          <directionalLight
            position={SUN_POSITION}
            intensity={100}
            color="#fff4dc"
          />
          <directionalLight
            position={[-4, -2, -4]}
            intensity={0.05}
            color="#4971ff"
          />

          <Suspense fallback={null}>
            <ArtemisSceneModel />
            <EarthEnhancements />
            <ShipPathLine />
            <OrionSpacecraft sectionRef={sectionRef} />
            <UseBlenderCamera />
            <SceneReady onReady={() => setSceneReady(true)} />
          </Suspense>
        </Canvas>
      </div>
    </section>
  );
}

useGLTF.preload("/models/artemis-scene.glb");
useGLTF.preload("/models/orionspacecraft.glb");
