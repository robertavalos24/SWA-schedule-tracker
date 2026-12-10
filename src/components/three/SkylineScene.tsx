import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MonthTotals } from '../../utils/scheduleInsights';

export interface SkylinePalette {
  work: string;
  overtime: string;
  leave: string;
  absence: string;
  ground: string;
  label: string;
  highlight: string;
  dark: boolean;
}

interface SkylineSceneProps {
  totals: MonthTotals[];
  palette: SkylinePalette;
  hovered: number | null;
  current: number | null; // month currently open in the calendar
  onHover: (m: number | null) => void;
  onSelect: (m: number) => void;
  animate: boolean;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const SPACING = 0.78;
const MAX_H = 3.1;

const useLabelTexture = (text: string, color: string) =>
  useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.font = '800 34px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 64, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
  }, [text, color]);

const Label: React.FC<{ text: string; color: string; position: [number, number, number] }> = ({ text, color, position }) => {
  const tex = useLabelTexture(text, color);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[0.66, 0.33]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} />
    </mesh>
  );
};

/** One month: stacked boxes that grow in on mount. */
const Tower: React.FC<{
  t: MonthTotals; x: number; scale: number; palette: SkylinePalette;
  hovered: boolean; current: boolean; animate: boolean;
  onHover: (m: number | null) => void; onSelect: (m: number) => void;
}> = ({ t, x, scale, palette, hovered, current, animate, onHover, onSelect }) => {
  const g = useRef<THREE.Group>(null);
  const grow = useRef(animate ? 0 : 1);
  const lift = useRef(0);
  const delay = t.month * 0.06;
  const born = useRef<number | null>(null);

  useFrame((state, delta) => {
    if (!g.current) return;
    if (born.current === null) born.current = state.clock.elapsedTime;
    const age = state.clock.elapsedTime - born.current - delay;
    if (age > 0 && grow.current < 1) grow.current = Math.min(1, grow.current + delta * 1.8);
    const eased = 1 - Math.pow(1 - grow.current, 3);
    g.current.scale.y = Math.max(0.001, eased);
    const targetLift = hovered ? 0.12 : 0;
    lift.current += (targetLift - lift.current) * Math.min(1, delta * 10);
    g.current.position.y = lift.current;
  });

  const segs = [
    { h: t.work * scale, c: palette.work },
    { h: t.overtime * scale, c: palette.overtime },
    { h: t.leave * scale, c: palette.leave },
    { h: t.absence * scale, c: palette.absence },
  ].filter(s => s.h > 0.001);

  let y = 0;
  const total = segs.reduce((s, x) => s + x.h, 0);
  return (
    <group position={[x, 0, 0]}>
      {/* base pad (also the hit target for empty months) */}
      <mesh
        position={[0, 0.02, 0]}
        onPointerOver={e => { e.stopPropagation(); onHover(t.month); }}
        onPointerOut={() => onHover(null)}
        onClick={e => { e.stopPropagation(); onSelect(t.month); }}
      >
        <boxGeometry args={[0.6, 0.04, 0.6]} />
        <meshStandardMaterial color={current ? palette.highlight : palette.ground} emissive={current ? palette.highlight : '#000'} emissiveIntensity={current ? 0.35 : 0} />
      </mesh>
      <group ref={g}>
        {segs.map((s, i) => {
          const cy = y + s.h / 2 + 0.04;
          y += s.h;
          return (
            <mesh
              key={i}
              position={[0, cy, 0]}
              onPointerOver={e => { e.stopPropagation(); onHover(t.month); }}
              onPointerOut={() => onHover(null)}
              onClick={e => { e.stopPropagation(); onSelect(t.month); }}
            >
              <boxGeometry args={[0.46, s.h, 0.46]} />
              <meshStandardMaterial
                color={s.c}
                roughness={0.35}
                metalness={0.1}
                emissive={s.c}
                emissiveIntensity={hovered ? 0.45 : palette.dark ? 0.15 : 0.16}
              />
            </mesh>
          );
        })}
        {total > 0 && hovered && (
          <mesh position={[0, total + 0.16, 0]}>
            <octahedronGeometry args={[0.08]} />
            <meshBasicMaterial color={palette.highlight} />
          </mesh>
        )}
      </group>
      <Label text={MONTHS[t.month]} color={current ? palette.highlight : palette.label} position={[0, 0.045, 0.55]} />
    </group>
  );
};

/** Keeps all 12 towers framed whatever the panel's aspect ratio, with a gentle parallax. */
const Rig: React.FC<{ animate: boolean }> = ({ animate }) => {
  useFrame(state => {
    const cam = state.camera as THREE.PerspectiveCamera;
    const aspect = state.size.width / Math.max(1, state.size.height);
    const halfTan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const dist = Math.max(5.6 / (halfTan * aspect), 2.6 / halfTan);
    const t = state.clock.elapsedTime;
    const px = animate ? state.pointer.x * 0.8 + Math.sin(t * 0.15) * 0.3 : 0;
    const py = animate ? state.pointer.y * 0.25 : 0;
    const k = animate ? 0.05 : 1;
    cam.position.x += (px - cam.position.x) * k;
    cam.position.y += (dist * 0.42 + py - cam.position.y) * k;
    cam.position.z += (dist * 0.9 - cam.position.z) * k;
    cam.lookAt(0, 1.05, 0);
  });
  return null;
};

const SkylineScene: React.FC<SkylineSceneProps> = ({ totals, palette, hovered, current, onHover, onSelect, animate }) => {
  const peak = Math.max(1, ...totals.map(t => t.work + t.overtime + t.leave + t.absence));
  const scale = MAX_H / peak;
  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [0, 4.2, 8.4], fov: 45 }}
      frameloop={animate ? 'always' : 'demand'}
      gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
      style={{ touchAction: 'pan-y', cursor: hovered !== null ? 'pointer' : 'default' }}
      aria-label="3D bar chart of hours per month"
      role="img"
    >
      <ambientLight intensity={palette.dark ? 0.6 : 0.9} />
      <directionalLight position={[5, 8, 6]} intensity={1.5} />
      <directionalLight position={[-6, 3, -4]} intensity={0.5} color={palette.highlight} />
      <Rig animate={animate} />
      <group position={[-(11 * SPACING) / 2, 0, 0]}>
        {totals.map((t, i) => (
          <Tower
            key={t.month}
            t={t}
            x={i * SPACING}
            scale={scale}
            palette={palette}
            hovered={hovered === t.month}
            current={current === t.month}
            animate={animate}
            onHover={onHover}
            onSelect={onSelect}
          />
        ))}
      </group>
      {/* ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]}>
        <planeGeometry args={[11.5, 3]} />
        <meshStandardMaterial color={palette.ground} transparent opacity={0.55} />
      </mesh>
    </Canvas>
  );
};

export default SkylineScene;
