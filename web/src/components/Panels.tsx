/** Resizable, collapsible side panels: a width + collapsed flag remembered per browser, and a drag handle. */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

export interface PanelState { width: number; collapsed: boolean }

function read(key: string, fallback: PanelState): PanelState {
  try {
    const v = JSON.parse(localStorage.getItem(`ifr-panel:${key}`) ?? 'null') as Partial<PanelState> | null;
    if (v && typeof v.width === 'number') return { width: v.width, collapsed: !!v.collapsed };
  } catch { /* storage unavailable or malformed */ }
  return fallback;
}

/** Width in px, clamped to [min, max]; persisted in localStorage under `ifr-panel:<key>`. */
export function usePanel(key: string, initial: number, min: number, max: number) {
  const [state, setState] = useState<PanelState>(() => {
    const s = read(key, { width: initial, collapsed: false });
    return { ...s, width: Math.min(max, Math.max(min, s.width)) };
  });
  useEffect(() => {
    try { localStorage.setItem(`ifr-panel:${key}`, JSON.stringify(state)); } catch { /* storage unavailable */ }
  }, [key, state]);
  const setWidth = useCallback((w: number) => setState((s) => ({ ...s, width: Math.round(Math.min(max, Math.max(min, w))) })), [min, max]);
  const toggle = useCallback(() => setState((s) => ({ ...s, collapsed: !s.collapsed })), []);
  const setCollapsed = useCallback((collapsed: boolean) => setState((s) => ({ ...s, collapsed })), []);
  const reset = useCallback(() => setState({ width: initial, collapsed: false }), [initial]);
  return { ...state, min, max, setWidth, toggle, setCollapsed, reset };
}

type Panel = ReturnType<typeof usePanel>;

/**
 * Vertical drag handle between two columns. `side` is where the panel it sizes sits: dragging towards the
 * panel shrinks it. Double-click restores the default width; arrow keys resize by 16 px.
 */
export function Splitter({ panel, side, label }: { panel: Panel; side: 'left' | 'right'; label: string }) {
  const start = useRef<{ x: number; w: number } | null>(null);
  const sign = side === 'left' ? 1 : -1;
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (panel.collapsed) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, w: panel.width };
    document.body.classList.add('resizing');
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    panel.setWidth(start.current.w + sign * (e.clientX - start.current.x));
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    start.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
    document.body.classList.remove('resizing');
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      if (panel.collapsed) panel.setCollapsed(false);
      else panel.setWidth(panel.width + (e.key === 'ArrowRight' ? 16 : -16) * sign);
    } else if (e.key === 'Enter') { e.preventDefault(); panel.toggle(); }
  };
  return (
    <div className={`splitter${panel.collapsed ? ' off' : ''}`} role="separator" aria-orientation="vertical" aria-label={label} tabIndex={0}
      aria-valuemin={panel.min} aria-valuemax={panel.max} aria-valuenow={panel.collapsed ? 0 : panel.width}
      title={panel.collapsed ? undefined : `${label}: trage pentru redimensionare, dublu-click pentru lățimea implicită`}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={panel.reset} onKeyDown={onKey} />
  );
}
