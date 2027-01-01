import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeNextWheelAngleDeg,
  dampWheelReturnDeg,
  MAX_WHEEL_LOCK_DEG,
  wheelAngleToSteer,
} from '../game/steeringMath';

interface SteeringWheelProps {
  onSteerChange: (steer: number) => void;
  size?: number;
}

export function SteeringWheel({ onSteerChange, size = 148 }: SteeringWheelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const prevAngleRad = useRef<number>(0);
  const angleDegRef = useRef<number>(0);
  const returnRafRef = useRef<number>(0);
  const lastFrameTime = useRef<number>(0);
  const onSteerRef = useRef(onSteerChange);
  onSteerRef.current = onSteerChange;

  const [angleDeg, setAngleDeg] = useState(0);
  const [dragging, setDragging] = useState(false);

  const stopReturnAnim = useCallback(() => {
    if (returnRafRef.current) {
      cancelAnimationFrame(returnRafRef.current);
      returnRafRef.current = 0;
    }
  }, []);

  const startReturnAnim = useCallback(() => {
    stopReturnAnim();
    lastFrameTime.current = performance.now();
    const step = (now: number) => {
      const dt = (now - lastFrameTime.current) / 1000;
      lastFrameTime.current = now;
      const next = dampWheelReturnDeg(angleDegRef.current, dt);
      angleDegRef.current = next;
      setAngleDeg(next);
      onSteerRef.current(wheelAngleToSteer(next));
      if (next !== 0) {
        returnRafRef.current = requestAnimationFrame(step);
      } else {
        returnRafRef.current = 0;
      }
    };
    returnRafRef.current = requestAnimationFrame(step);
  }, [stopReturnAnim]);

  useEffect(() => {
    return () => {
      stopReturnAnim();
      onSteerRef.current(0);
    };
  }, [stopReturnAnim]);

  const getCenter = () => {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return {
      cx: rect.left + rect.width * 0.5,
      cy: rect.top + rect.height * 0.5,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== null) return;
    const center = getCenter();
    if (!center) return;
    const dx = e.clientX - center.cx;
    const dy = e.clientY - center.cy;
    const dist = Math.hypot(dx, dy);

    e.preventDefault();
    e.stopPropagation();
    stopReturnAnim();
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerId.current = e.pointerId;
    setDragging(true);

    // If user grabs safely outside center, lock angle anchor to that touch point
    // If right on center hub, wait until they slide slightly before anchoring
    prevAngleRad.current = dist >= 10 ? Math.atan2(dy, dx) : Number.NaN;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    const center = getCenter();
    if (!center) return;
    e.preventDefault();
    e.stopPropagation();

    const dx = e.clientX - center.cx;
    const dy = e.clientY - center.cy;
    if (Number.isNaN(prevAngleRad.current)) {
      if (Math.hypot(dx, dy) >= 12) {
        prevAngleRad.current = Math.atan2(dy, dx);
      }
      return;
    }

    const res = computeNextWheelAngleDeg(
      angleDegRef.current,
      prevAngleRad.current,
      dx,
      dy,
      10,
      MAX_WHEEL_LOCK_DEG
    );
    prevAngleRad.current = res.nextAngleRad;
    if (res.updated) {
      angleDegRef.current = res.angleDeg;
      setAngleDeg(res.angleDeg);
      onSteerRef.current(wheelAngleToSteer(res.angleDeg));
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    activePointerId.current = null;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Already released
    }
    startReturnAnim();
  };

  // SVG deflection arc from top-center (12 o'clock)
  const norm = angleDeg / MAX_WHEEL_LOCK_DEG; // -1..+1
  const rArc = 86;
  const sweepDeg = Math.abs(norm) * 115;
  const sweepRad = (sweepDeg * Math.PI) / 180;
  const endX = 100 + (norm >= 0 ? 1 : -1) * Math.sin(sweepRad) * rArc;
  const endY = 100 - Math.cos(sweepRad) * rArc;
  const largeArc = sweepDeg > 180 ? 1 : 0;
  const sweepFlag = norm >= 0 ? 1 : 0;
  const arcPath =
    Math.abs(norm) > 0.02
      ? `M 100 ${100 - rArc} A ${rArc} ${rArc} 0 ${largeArc} ${sweepFlag} ${endX.toFixed(1)} ${endY.toFixed(1)}`
      : '';

  return (
    <div
      ref={containerRef}
      role="slider"
      aria-label="Steering wheel"
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={Math.round(norm * 100)}
      data-testid="steering-wheel"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={handlePointerEnd}
      style={{ width: size, height: size, touchAction: 'none' }}
      className="relative select-none cursor-grab active:cursor-grabbing rounded-full"
    >
      {/* Static Outer Ring & Deflection Gauge (Bus Simulator Indonesia style) */}
      <svg viewBox="0 0 200 200" className="absolute inset-0 w-full h-full pointer-events-none">
        {/* Backing disc */}
        <circle cx="100" cy="100" r="92" fill="rgba(8, 12, 18, 0.56)" stroke="rgba(255,255,255,0.14)" strokeWidth="2" />
        {/* Center notch at 12 o'clock */}
        <line x1="100" y1="6" x2="100" y2="18" stroke="rgba(255,255,255,0.65)" strokeWidth="3" strokeLinecap="round" />
        {/* Degree tick marks */}
        {[-90, -60, -30, 30, 60, 90].map((deg) => {
          const rad = (deg * Math.PI) / 180;
          return (
            <line
              key={deg}
              x1={100 + Math.sin(rad) * 84}
              y1={100 - Math.cos(rad) * 84}
              x2={100 + Math.sin(rad) * 90}
              y2={100 - Math.cos(rad) * 90}
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          );
        })}
        {/* Live turning arc */}
        {arcPath && (
          <path
            d={arcPath}
            fill="none"
            stroke={Math.abs(norm) > 0.72 ? '#ef4444' : '#f59e0b'}
            strokeWidth="5"
            strokeLinecap="round"
          />
        )}
      </svg>

      {/* Rotatable Physical Steering Wheel */}
      <svg
        viewBox="0 0 200 200"
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{
          transform: `rotate(${angleDeg.toFixed(1)}deg)`,
          transition: dragging ? 'none' : 'transform 40ms linear',
        }}
      >
        {/* Outer shadow rim */}
        <circle cx="100" cy="100" r="70" fill="none" stroke="rgba(0,0,0,0.6)" strokeWidth="22" />

        {/* 3 Metallic/Carbon Spokes (9, 3, 6 o'clock) */}
        <path
          d="M 32 95 L 82 95 L 82 110 L 32 108 Z"
          fill="#28313e"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="1.5"
        />
        <path
          d="M 168 95 L 118 95 L 118 110 L 168 108 Z"
          fill="#28313e"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="1.5"
        />
        <path
          d="M 88 122 L 112 122 L 118 168 L 82 168 Z"
          fill="#1f2732"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="1.5"
        />
        {/* Metallic accent trim on spokes */}
        <line x1="42" y1="101" x2="74" y2="101" stroke="#64748b" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="126" y1="101" x2="158" y2="101" stroke="#64748b" strokeWidth="2.5" strokeLinecap="round" />

        {/* Leather Rim */}
        <circle
          cx="100"
          cy="100"
          r="70"
          fill="none"
          stroke="#181c23"
          strokeWidth="18"
        />
        {/* Subtle rim specular highlight */}
        <circle
          cx="100"
          cy="100"
          r="70"
          fill="none"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="2"
          strokeDasharray="160 280"
          strokeDashoffset="40"
        />

        {/* Ergonomic 9 & 3 o'clock rubber thumb grips */}
        <path
          d="M 33 78 A 70 70 0 0 0 33 122"
          fill="none"
          stroke="#334155"
          strokeWidth="20"
          strokeLinecap="round"
        />
        <path
          d="M 167 78 A 70 70 0 0 1 167 122"
          fill="none"
          stroke="#334155"
          strokeWidth="20"
          strokeLinecap="round"
        />

        {/* Signature Red Top-Center Racing Alignment Strip (always shows exact angle!) */}
        <rect x="92" y="21" width="16" height="19" rx="3" fill="#e63946" stroke="#f8fafc" strokeWidth="1.5" />

        {/* Center Horn Pad / Apex Hub */}
        <circle cx="100" cy="103" r="24" fill="#131822" stroke="rgba(255,255,255,0.22)" strokeWidth="2" />
        <path d="M 91 108 L 99 95 L 105 95 L 99 104 L 109 104 L 106 108 Z" fill="#e63946" />
        <text
          x="100"
          y="119"
          textAnchor="middle"
          fill="#cbd5e1"
          fontSize="7"
          fontWeight="700"
          fontFamily="Oxanium, sans-serif"
          letterSpacing="1.2"
        >
          APEX
        </text>
      </svg>
    </div>
  );
}
