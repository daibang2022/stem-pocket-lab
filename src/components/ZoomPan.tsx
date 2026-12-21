import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { clamp } from '../core/mathUtils';
import { Button } from './ui';

interface View {
  scale: number;
  x: number;
  y: number;
}

interface Point {
  x: number;
  y: number;
}

const MIN_SCALE = 1;
const MAX_SCALE = 8;

/** Pan/zoom viewport: wheel or pinch to zoom, drag to pan, double-tap to toggle, buttons for touch. */
export function ZoomPan({ children, label }: { children: ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<{ start: View; dist: number | null; mid: Point | null } | null>(null);

  const clampView = useCallback((next: View): View => {
    const el = ref.current;
    if (!el) return next;
    const scale = clamp(next.scale, MIN_SCALE, MAX_SCALE);
    return {
      scale,
      x: clamp(next.x, Math.min(0, el.clientWidth * (1 - scale)), 0),
      y: clamp(next.y, Math.min(0, el.clientHeight * (1 - scale)), 0),
    };
  }, []);

  const zoomAt = useCallback(
    (factor: number, px: number, py: number) => {
      const v = viewRef.current;
      const scale = clamp(v.scale * factor, MIN_SCALE, MAX_SCALE);
      const ratio = scale / v.scale;
      setView(clampView({ scale, x: px - (px - v.x) * ratio, y: py - (py - v.y) * ratio }));
    },
    [clampView],
  );

  const local = (event: { clientX: number; clientY: number }): Point => {
    const rect = ref.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  };
  const pair = (): [Point, Point] | null => {
    const pts = [...pointers.current.values()];
    return pts.length >= 2 ? [pts[0], pts[1]] : null;
  };

  // Wheel must be non-passive to stop the page from scrolling while zooming the image.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomAt(Math.exp(-event.deltaY * 0.002), event.clientX - rect.left, event.clientY - rect.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    ref.current?.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, local(event));
    const two = pair();
    const start = viewRef.current;
    gesture.current = two
      ? { start, dist: Math.hypot(two[1].x - two[0].x, two[1].y - two[0].y), mid: { x: (two[0].x + two[1].x) / 2, y: (two[0].y + two[1].y) / 2 } }
      : { start, dist: null, mid: null };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const point = local(event);
    pointers.current.set(event.pointerId, point);
    const g = gesture.current;
    const two = pair();
    if (g?.dist && g.mid && two) {
      const now = { x: (two[0].x + two[1].x) / 2, y: (two[0].y + two[1].y) / 2 };
      const scale = clamp(g.start.scale * (Math.hypot(two[1].x - two[0].x, two[1].y - two[0].y) / g.dist), MIN_SCALE, MAX_SCALE);
      const ratio = scale / g.start.scale;
      setView(clampView({ scale, x: now.x - (g.mid.x - g.start.x) * ratio, y: now.y - (g.mid.y - g.start.y) * ratio }));
    } else if (pointers.current.size === 1) {
      const v = viewRef.current;
      setView(clampView({ ...v, x: v.x + point.x - previous.x, y: v.y + point.y - previous.y }));
    }
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size === 0) gesture.current = null;
  };

  const onDoubleClick = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const point = local(event);
    if (viewRef.current.scale > MIN_SCALE + 0.01) setView({ scale: 1, x: 0, y: 0 });
    else zoomAt(2.5, point.x, point.y);
  };

  const centerZoom = (factor: number): void => {
    const el = ref.current;
    if (el) zoomAt(factor, el.clientWidth / 2, el.clientHeight / 2);
  };

  return (
    <div
      ref={ref}
      className="zoompan"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
      aria-label={label}
    >
      <div className="zoompan__inner" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
        {children}
      </div>
      <div className="zoompan__controls" role="group" aria-label="Thu phóng" onPointerDown={(event) => event.stopPropagation()}>
        <Button size="sm" icon="zoomOut" aria-label="Thu nhỏ" onClick={() => centerZoom(1 / 1.5)} />
        <Button size="sm" className="zoompan__readout" aria-label="Đặt lại về 100%" onClick={() => setView({ scale: 1, x: 0, y: 0 })}>
          {Math.round(view.scale * 100)}%
        </Button>
        <Button size="sm" icon="zoomIn" aria-label="Phóng to" onClick={() => centerZoom(1.5)} />
      </div>
    </div>
  );
}
