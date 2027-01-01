import type {
  SurfaceType,
  TrackConfig,
  TrackData,
  TrackProjection,
  TrackSample,
  Vec3,
} from './types';

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function evalClosedSpline(points: Vec3[], t: number): Vec3 {
  const n = points.length;
  const wrapped = ((t % 1) + 1) % 1;
  const f = wrapped * n;
  const i = Math.floor(f);
  const localT = f - i;

  const p0 = points[(i - 1 + n) % n];
  const p1 = points[i % n];
  const p2 = points[(i + 1) % n];
  const p3 = points[(i + 2) % n];

  return {
    x: catmullRom(p0.x, p1.x, p2.x, p3.x, localT),
    y: catmullRom(p0.y, p1.y, p2.y, p3.y, localT),
    z: catmullRom(p0.z, p1.z, p2.z, p3.z, localT),
  };
}

function normalizeXZ(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.z) || 1;
  return { x: v.x / len, y: 0, z: v.z / len };
}

export function buildTrackData(config: TrackConfig, sampleCount = 360): TrackData {
  const rawPoints: Vec3[] = [];
  for (let i = 0; i < sampleCount; i++) {
    rawPoints.push(evalClosedSpline(config.controlPoints, i / sampleCount));
  }

  const samples: TrackSample[] = [];
  let accumDist = 0;

  for (let i = 0; i < sampleCount; i++) {
    const prev = rawPoints[(i - 1 + sampleCount) % sampleCount];
    const curr = rawPoints[i];
    const next = rawPoints[(i + 1) % sampleCount];

    if (i > 0) {
      accumDist += Math.hypot(curr.x - prev.x, curr.y - prev.y, curr.z - prev.z);
    }

    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const dz = next.z - prev.z;
    const segLen = Math.hypot(dx, dy, dz) || 1;
    const tangent: Vec3 = { x: dx / segLen, y: dy / segLen, z: dz / segLen };
    const flatT = normalizeXZ(tangent);
    // Right-hand normal when looking along +tangent from above (Y up):
    // forward (0, 0, 1) -> right (-1, 0, 0) in standard Three.js XZ right-handed
    const normal: Vec3 = { x: -flatT.z, y: 0, z: flatT.x };

    const t0 = normalizeXZ({ x: curr.x - prev.x, y: 0, z: curr.z - prev.z });
    const t1 = normalizeXZ({ x: next.x - curr.x, y: 0, z: next.z - curr.z });
    const crossY = t0.x * t1.z - t0.z * t1.x;
    const ds = Math.max(0.1, Math.hypot(next.x - prev.x, next.z - prev.z) * 0.5);
    const curvature = crossY / ds;

    samples.push({
      t: i / sampleCount,
      distance: accumDist,
      pos: curr,
      tangent,
      normal,
      curvature,
      width: config.width,
      elevation: curr.y,
    });
  }

  const last = rawPoints[sampleCount - 1];
  const first = rawPoints[0];
  const closing = Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z);
  const totalLength = accumDist + closing;

  // Normalize t by true arc length for even physics progression
  for (let i = 0; i < samples.length; i++) {
    samples[i].t = samples[i].distance / totalLength;
  }

  return { config, samples, totalLength };
}

export function isInPitWindow(config: TrackConfig, t: number): boolean {
  const normT = ((t % 1) + 1) % 1;
  if (config.pitStart <= config.pitEnd) {
    return normT >= config.pitStart && normT <= config.pitEnd;
  }
  return normT >= config.pitStart || normT <= config.pitEnd;
}

export function sampleAtDistance(track: TrackData, dist: number): TrackSample {
  const wrapped = ((dist % track.totalLength) + track.totalLength) % track.totalLength;
  const samples = track.samples;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].distance <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  const s0 = samples[lo];
  const s1 = samples[(lo + 1) % samples.length];
  const segEnd = lo === samples.length - 1 ? track.totalLength : s1.distance;
  const span = Math.max(0.001, segEnd - s0.distance);
  const alpha = Math.max(0, Math.min(1, (wrapped - s0.distance) / span));

  const pos: Vec3 = {
    x: s0.pos.x + (s1.pos.x - s0.pos.x) * alpha,
    y: s0.pos.y + (s1.pos.y - s0.pos.y) * alpha,
    z: s0.pos.z + (s1.pos.z - s0.pos.z) * alpha,
  };
  const tangent: Vec3 = {
    x: s0.tangent.x + (s1.tangent.x - s0.tangent.x) * alpha,
    y: s0.tangent.y + (s1.tangent.y - s0.tangent.y) * alpha,
    z: s0.tangent.z + (s1.tangent.z - s0.tangent.z) * alpha,
  };
  const normal = normalizeXZ({
    x: s0.normal.x + (s1.normal.x - s0.normal.x) * alpha,
    y: 0,
    z: s0.normal.z + (s1.normal.z - s0.normal.z) * alpha,
  });

  return {
    t: wrapped / track.totalLength,
    distance: wrapped,
    pos,
    tangent,
    normal,
    curvature: s0.curvature + (s1.curvature - s0.curvature) * alpha,
    width: s0.width,
    elevation: pos.y,
  };
}

export function classifySurface(
  config: TrackConfig,
  t: number,
  lateralOffset: number
): SurfaceType {
  const halfW = config.width * 0.5;
  const absLat = Math.abs(lateralOffset);

  if (isInPitWindow(config, t)) {
    const pitCenter = config.pitSide * (halfW + 6.5);
    if (Math.abs(lateralOffset - pitCenter) <= 4.0) {
      return 'pit';
    }
  }

  if (absLat <= halfW - 0.15) return 'asphalt';
  if (absLat <= halfW + 1.35) return 'curb';
  if (absLat <= halfW + 5.8) return 'gravel';
  return 'grass';
}

export function projectOntoTrack(
  track: TrackData,
  x: number,
  z: number,
  hintIndex?: number
): TrackProjection {
  const samples = track.samples;
  const n = samples.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIndex !== undefined && hintIndex >= 0 && hintIndex < n) {
    const window = 22;
    for (let offset = -window; offset <= window; offset++) {
      const idx = (hintIndex + offset + n) % n;
      const s = samples[idx];
      const dx = x - s.pos.x;
      const dz = z - s.pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }
  }

  // Fallback full search if far from hint or no hint
  if (bestDistSq > 900 || hintIndex === undefined) {
    for (let i = 0; i < n; i++) {
      const s = samples[i];
      const dx = x - s.pos.x;
      const dz = z - s.pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  const s = samples[bestIdx];
  const dx = x - s.pos.x;
  const dz = z - s.pos.z;
  const lateralOffset = dx * s.normal.x + dz * s.normal.z;
  const forwardDelta = dx * s.tangent.x + dz * s.tangent.z;
  const distance = ((s.distance + forwardDelta) % track.totalLength + track.totalLength) % track.totalLength;
  const t = distance / track.totalLength;

  return {
    sampleIndex: bestIdx,
    t,
    distance,
    lateralOffset,
    pos: s.pos,
    tangent: s.tangent,
    normal: s.normal,
    curvature: s.curvature,
    surface: classifySurface(track.config, t, lateralOffset),
  };
}

export function getPitBoxPosition(track: TrackData): {
  pos: Vec3;
  heading: number;
  t: number;
  lateralOffset: number;
} {
  const t = 0.965;
  const dist = t * track.totalLength;
  const s = sampleAtDistance(track, dist);
  const lateralOffset = track.config.pitSide * (track.config.width * 0.5 + 6.5);
  return {
    pos: {
      x: s.pos.x + s.normal.x * lateralOffset,
      y: s.pos.y,
      z: s.pos.z + s.normal.z * lateralOffset,
    },
    heading: Math.atan2(s.tangent.x, s.tangent.z),
    t,
    lateralOffset,
  };
}

export function getTrackBounds(track: TrackData): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
  span: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const s of track.samples) {
    if (s.pos.x < minX) minX = s.pos.x;
    if (s.pos.x > maxX) maxX = s.pos.x;
    if (s.pos.z < minZ) minZ = s.pos.z;
    if (s.pos.z > maxZ) maxZ = s.pos.z;
  }
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    centerX: (minX + maxX) * 0.5,
    centerZ: (minZ + maxZ) * 0.5,
    span: Math.max(spanX, spanZ),
  };
}
