import React, { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DayInfo } from '../../utils/scheduleInsights';

export interface BoardPalette {
  primary: string;
  leave: string;
  danger: string;
  gold: string;
  empty: string;
  base: string;
  dark: boolean;
}

interface MonthBoardSceneProps {
  days: DayInfo[];
  firstWeekday: number; // 0 = Sunday
  todayIndex: number; // -1 when today is not in this month
  palette: BoardPalette;
  animate: boolean;
}

const GAP = 0.66;
const TILE = 0.5;
const BASE_H = 0.08;

/** A rounded-square slab of height 1, extruded upward; scaled per tile. */
const useTileGeometry = () =>
  useMemo(() => {
    const r = 0.11, w = TILE, h = TILE;
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2 + r, -h / 2);
    shape.lineTo(w / 2 - r, -h / 2);
    shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    shape.lineTo(w / 2, h / 2 - r);
    shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    shape.lineTo(-w / 2 + r, h / 2);
    shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    shape.lineTo(-w / 2, -h / 2 + r);
    shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 6 });
    g.rotateX(-Math.PI / 2); // extrude along +Y
    return g;
  }, []);

interface TileProps {
  geo: THREE.ExtrudeGeometry;
  x: number;
  z: number;
  height: number;
  color: string;
  isToday: boolean;
  isPast: boolean;
  delay: number;
  animate: boolean;
  dark: boolean;
}

const Tile: React.FC<TileProps> = ({ geo, x, z, height, color, isToday, isPast, delay, animate, dark }) => {
  const mesh = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  const grow = useRef(animate ? 0 : 1);
  const start = useRef<number | null>(null);

  useFrame((state, delta) => {
    if (!mesh.current) return;
    if (start.current === null) start.current = state.clock.elapsedTime;
    if (grow.current < 1 && state.clock.elapsedTime - start.current > delay) {
      grow.current = Math.min(1, grow.current + delta * 2.2);
    }
    const e = 1 - Math.pow(1 - grow.current, 3);
    mesh.current.scale.y = Math.max(0.001, height * e);
    if (isToday) {
      const t = state.clock.elapsedTime;
      mesh.current.position.y = animate ? 0.04 + Math.sin(t * 2.4) * 0.03 : 0.04;
      if (mat.current) mat.current.emissiveIntensity = animate ? 0.55 + Math.sin(t * 2.4) * 0.25 : 0.6;
    }
  });

  return (
    <mesh ref={mesh} geometry={geo} position={[x, 0, z]} castShadow>
      <meshStandardMaterial
        ref={mat}
        color={color}
        roughness={0.38}
        metalness={0.08}
        emissive={color}
        emissiveIntensity={isToday ? 0.6 : dark ? 0.12 : 0.03}
        transparent={isPast}
        opacity={isPast ? 0.72 : 1}
      />
    </mesh>
  );
};

const Board: React.FC<MonthBoardSceneProps> = ({ days, firstWeekday, todayIndex, palette, animate }) => {
  const group = useRef<THREE.Group>(null);
  const geo = useTileGeometry();
  const rows = Math.ceil((firstWeekday + days.length) / 7);

  useFrame((state) => {
    if (!group.current) return;
    const tx = animate ? state.pointer.y * 0.12 : 0;
    const ty = animate ? state.pointer.x * 0.22 : 0;
    group.current.rotation.x += (tx - group.current.rotation.x) * 0.06;
    group.current.rotation.y += (ty - group.current.rotation.y) * 0.06;
  });

  const tiles = days.map((d, i) => {
    const slot = firstWeekday + i;
    const col = slot % 7;
    const row = Math.floor(slot / 7);
    const x = (col - 3) * GAP;
    const z = (row - (rows - 1) / 2) * GAP;
    let color = palette.empty;
    let height = BASE_H;
    if (d.worked) { color = palette.primary; height = BASE_H + Math.min(12, d.hours || 8) * 0.032; }
    else if (d.leave) { color = palette.leave; height = BASE_H + 0.16; }
    else if (d.absence) { color = palette.danger; height = BASE_H + 0.16; }
    const isToday = i === todayIndex;
    if (isToday) color = palette.gold;
    return { key: d.key, x, z, height, color, isToday, isPast: todayIndex >= 0 && i < todayIndex, delay: (row + col) * 0.045 };
  });

  return (
    <group ref={group}>
      {/* soft base plate */}
      <mesh position={[0, -0.03, 0]} receiveShadow>
        <boxGeometry args={[7 * GAP + 0.3, 0.06, rows * GAP + 0.3]} />
        <meshStandardMaterial color={palette.base} roughness={0.9} transparent opacity={palette.dark ? 0.55 : 0.8} />
      </mesh>
      {tiles.map(t => (
        <Tile key={t.key} geo={geo} {...t} animate={animate} dark={palette.dark} />
      ))}
    </group>
  );
};

const MonthBoardScene: React.FC<MonthBoardSceneProps> = props => (
  <Canvas
    dpr={[1, 2]}
    shadows
    camera={{ position: [0, 7.4, 5.8], fov: 31 }}
    frameloop={props.animate ? 'always' : 'demand'}
    gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
    onCreated={({ camera }) => camera.lookAt(0, -0.2, 0.25)}
    style={{ touchAction: 'pan-y' }}
    aria-label="3D view of this month: taller tiles are days with more hours worked"
    role="img"
  >
    <ambientLight intensity={props.palette.dark ? 0.6 : 0.85} />
    <directionalLight position={[3, 6, 4]} intensity={1.35} castShadow shadow-mapSize={[1024, 1024]} />
    <directionalLight position={[-4, 3, -2]} intensity={0.35} />
    <Board {...props} />
  </Canvas>
);

export default MonthBoardScene;
