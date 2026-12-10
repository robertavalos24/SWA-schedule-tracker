import React, { useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DayInfo } from '../../utils/scheduleInsights';

export interface OrbitPalette {
  primary: string;
  accent: string;
  gold: string;
  leave: string;
  danger: string;
  muted: string;
  globe: string;
  dark: boolean;
}

interface OrbitSceneProps {
  days: DayInfo[];
  todayIndex: number; // -1 when today is not in the shown month
  palette: OrbitPalette;
  animate: boolean;
}

const RING_R = 2.05;
const TILT = -0.42;

const angleFor = (i: number, n: number) => (i / n) * Math.PI * 2 - Math.PI / 2;

/** Low-poly airliner built from primitives (no external model needed). */
const Airplane: React.FC<{ palette: OrbitPalette }> = ({ palette }) => {
  const body = palette.primary;
  return (
    <group scale={0.19}>
      {/* fuselage along +X (direction of travel) */}
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
        <capsuleGeometry args={[0.42, 2.6, 6, 14]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.35} metalness={0.2} />
      </mesh>
      {/* belly stripe */}
      <mesh position={[0, -0.18, 0]} rotation={[0, 0, Math.PI / 2]}>
        <capsuleGeometry args={[0.36, 2.4, 6, 14]} />
        <meshStandardMaterial color={body} roughness={0.4} />
      </mesh>
      {/* cockpit window */}
      <mesh position={[1.62, 0.14, 0]}>
        <sphereGeometry args={[0.24, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#0f172a" roughness={0.1} metalness={0.6} />
      </mesh>
      {/* main wings */}
      <mesh position={[0.1, -0.08, 0]} rotation={[0, 0.32, 0]}>
        <boxGeometry args={[0.9, 0.07, 4.2]} />
        <meshStandardMaterial color={body} roughness={0.45} />
      </mesh>
      {/* engines */}
      {[-0.95, 0.95].map(z => (
        <mesh key={z} position={[0.35, -0.32, z]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.17, 0.2, 0.6, 12]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.5} roughness={0.3} />
        </mesh>
      ))}
      {/* tail fin */}
      <mesh position={[-1.55, 0.62, 0]} rotation={[0, 0, -0.45]}>
        <boxGeometry args={[0.75, 1.05, 0.08]} />
        <meshStandardMaterial color={palette.accent} roughness={0.4} />
      </mesh>
      {/* horizontal stabilizer */}
      <mesh position={[-1.6, 0.06, 0]} rotation={[0, 0.3, 0]}>
        <boxGeometry args={[0.45, 0.06, 1.5]} />
        <meshStandardMaterial color={palette.gold} roughness={0.4} />
      </mesh>
    </group>
  );
};

/** Vapor trail: fading dots placed behind the plane along the ring. */
const Trail: React.FC<{ angleRef: React.MutableRefObject<number>; color: string }> = ({ angleRef, color }) => {
  const COUNT = 26;
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    for (let i = 0; i < COUNT; i++) {
      const a = angleRef.current - (i + 1) * 0.035;
      dummy.position.set(Math.cos(a) * RING_R, 0.18 + Math.sin(i * 0.5) * 0.004, Math.sin(a) * RING_R);
      const s = 0.035 * (1 - i / COUNT);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, COUNT]}>
      <sphereGeometry args={[1, 8, 6]} />
      <meshBasicMaterial color={color} transparent opacity={0.55} />
    </instancedMesh>
  );
};

const Stars: React.FC<{ color: string }> = ({ color }) => {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pts: number[] = [];
    for (let i = 0; i < 260; i++) {
      const r = 7 + Math.random() * 6;
      const t = Math.random() * Math.PI * 2;
      const p = Math.acos(2 * Math.random() - 1);
      pts.push(r * Math.sin(p) * Math.cos(t), r * Math.cos(p), r * Math.sin(p) * Math.sin(t));
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  return (
    <points geometry={geo}>
      <pointsMaterial color={color} size={0.05} sizeAttenuation transparent opacity={0.7} />
    </points>
  );
};

const World: React.FC<OrbitSceneProps> = ({ days, todayIndex, palette, animate }) => {
  const root = useRef<THREE.Group>(null);
  const globe = useRef<THREE.Group>(null);
  const plane = useRef<THREE.Group>(null);
  const n = days.length || 30;
  const target = todayIndex >= 0 ? angleFor(todayIndex, n) : angleFor(n - 1, n);
  const angle = useRef(angleFor(0, n) - 0.6);
  const drag = useRef<{ x: number; rot: number } | null>(null);
  const spin = useRef(0);
  const [hover, setHover] = useState(false);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    // Fly from day 1 toward today, then idle in a gentle hover.
    if (animate) angle.current += (target - angle.current) * Math.min(1, dt * 1.4);
    else angle.current = target;
    const a = angle.current;
    if (plane.current) {
      const bob = animate ? Math.sin(state.clock.elapsedTime * 2.2) * 0.04 : 0;
      plane.current.position.set(Math.cos(a) * RING_R, 0.2 + bob, Math.sin(a) * RING_R);
      // heading = tangent of the ring in the direction of travel; slight bank toward the globe
      plane.current.rotation.set(-0.18, -(a + Math.PI / 2), animate ? Math.sin(state.clock.elapsedTime * 1.3) * 0.06 : 0, 'YXZ');
    }
    if (globe.current && animate) globe.current.rotation.y += dt * 0.12;
    if (root.current) {
      if (!drag.current && animate && !hover) spin.current += dt * 0.05;
      root.current.rotation.y = spin.current;
    }
  });

  const dots = useMemo(
    () =>
      days.map((d, i) => {
        const a = angleFor(i, n);
        const isToday = i === todayIndex;
        const isPast = todayIndex >= 0 ? i < todayIndex : false;
        let color = palette.muted;
        if (d.worked) color = palette.primary;
        if (d.leave) color = palette.leave;
        if (d.absence) color = palette.danger;
        if (isToday) color = palette.gold;
        const size = isToday ? 0.11 : d.worked || d.leave || d.absence ? 0.075 : 0.045;
        const h = d.worked ? Math.min(0.45, 0.06 + d.hours * 0.028) : 0;
        return { a, color, size, isToday, isPast, h, key: d.key };
      }),
    [days, n, todayIndex, palette]
  );

  return (
    <group
      ref={root}
      rotation={[0, 0, 0]}
      onPointerDown={e => { (e.target as any)?.setPointerCapture?.(e.pointerId); drag.current = { x: e.clientX, rot: spin.current }; }}
      onPointerMove={e => { if (drag.current) spin.current = drag.current.rot + (e.clientX - drag.current.x) * 0.01; }}
      onPointerUp={() => { drag.current = null; }}
      onPointerOver={() => setHover(true)}
      onPointerOut={() => { setHover(false); drag.current = null; }}
    >
      <group rotation={[TILT, 0, 0.12]}>
        {/* Globe */}
        <group ref={globe}>
          <mesh>
            <sphereGeometry args={[1.25, 48, 32]} />
            <meshStandardMaterial color={palette.globe} roughness={0.55} metalness={0.15} emissive={palette.primary} emissiveIntensity={palette.dark ? 0.18 : 0.06} />
          </mesh>
          <mesh scale={1.012}>
            <icosahedronGeometry args={[1.25, 3]} />
            <meshBasicMaterial color={palette.primary} wireframe transparent opacity={palette.dark ? 0.35 : 0.22} />
          </mesh>
          {/* tri-color equator band */}
          {[palette.primary, palette.accent, palette.gold].map((c, i) => (
            <mesh key={c + i} rotation={[Math.PI / 2, 0, 0]} position={[0, -0.12 + i * 0.12, 0]}>
              <torusGeometry args={[Math.sqrt(1.25 ** 2 - (-0.12 + i * 0.12) ** 2) + 0.01, 0.018, 8, 96]} />
              <meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.4} />
            </mesh>
          ))}
        </group>

        {/* Orbit path */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[RING_R, 0.008, 6, 160]} />
          <meshBasicMaterial color={palette.muted} transparent opacity={0.6} />
        </mesh>

        {/* Day markers: worked days rise as small pillars */}
        {dots.map(d => (
          <group key={d.key} position={[Math.cos(d.a) * RING_R, 0, Math.sin(d.a) * RING_R]}>
            <mesh>
              <sphereGeometry args={[d.size, 14, 10]} />
              <meshStandardMaterial
                color={d.color}
                emissive={d.color}
                emissiveIntensity={d.isToday ? 1.1 : d.isPast ? 0.15 : 0.45}
                transparent
                opacity={d.isPast && !d.isToday ? 0.55 : 1}
              />
            </mesh>
            {d.h > 0 && (
              <mesh position={[0, d.h / 2 + d.size * 0.6, 0]}>
                <cylinderGeometry args={[0.022, 0.022, d.h, 8]} />
                <meshStandardMaterial color={d.color} emissive={d.color} emissiveIntensity={0.35} transparent opacity={d.isPast ? 0.45 : 0.85} />
              </mesh>
            )}
            {d.isToday && (
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.2, 0.012, 8, 40]} />
                <meshBasicMaterial color={palette.gold} />
              </mesh>
            )}
          </group>
        ))}

        <group ref={plane}>
          <Airplane palette={palette} />
        </group>
        {animate && <Trail angleRef={angle} color={palette.dark ? '#e2e8f0' : '#94a3b8'} />}
      </group>
    </group>
  );
};

const OrbitScene: React.FC<OrbitSceneProps> = props => (
  <Canvas
    dpr={[1, 2]}
    camera={{ position: [0, 1.1, 5.6], fov: 42 }}
    frameloop={props.animate ? 'always' : 'demand'}
    gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
    style={{ touchAction: 'pan-y' }}
    aria-label="3D view of this month's schedule"
    role="img"
  >
    <ambientLight intensity={props.palette.dark ? 0.55 : 0.85} />
    <directionalLight position={[4, 5, 3]} intensity={1.4} />
    <pointLight position={[-4, -2, -3]} intensity={18} color={props.palette.accent} distance={12} />
    <Stars color={props.palette.dark ? '#e2e8f0' : props.palette.primary} />
    <World {...props} />
  </Canvas>
);

export default OrbitScene;
