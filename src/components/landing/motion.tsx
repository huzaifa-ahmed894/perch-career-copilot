import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type PointerEvent } from 'react';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Writes scroll progress (0–1) to the CSS variable --p on the element.
 * `pinned`: progress through a tall section with sticky content.
 * Otherwise: progress from entering the screen to reaching its upper third.
 */
export function useScrollVar<T extends HTMLElement>(pinned = false, onChange?: (p: number) => void) {
  const ref = useRef<T>(null);
  const callback = useRef(onChange);
  callback.current = onChange;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const raw = pinned && r.height > vh * 1.2 ? -r.top / (r.height - vh) : (vh * 0.92 - r.top) / (vh * 0.72);
      const p = reducedMotion() ? 1 : Math.min(1, Math.max(0, raw));
      el.style.setProperty('--p', p.toFixed(4));
      callback.current?.(p);
    };
    const queue = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
    };
  }, [pinned]);
  return ref;
}

/** Fades and lifts its children the first time they scroll into view. */
export function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setShown(true); io.disconnect(); }
    }, { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`pl-reveal ${shown ? 'is-in' : ''} ${className}`} style={{ '--d': `${delay}ms` } as CSSProperties}>
      {children}
    </div>
  );
}

/** Heading whose words rise into place one after another. */
export function Words({ text }: { text: string }) {
  return (
    <Reveal className="pl-words">
      {text.split(' ').map((word, i) => (
        <span key={i} className="pl-word"><span style={{ '--i': i } as CSSProperties}>{word}</span>{' '}</span>
      ))}
    </Reveal>
  );
}

/** 3D tilt towards the mouse. */
export const tilt = {
  onPointerMove(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== 'mouse') return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 14}deg`);
    el.style.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 14}deg`);
  },
  onPointerLeave(e: PointerEvent<HTMLElement>) {
    e.currentTarget.style.setProperty('--rx', '0deg');
    e.currentTarget.style.setProperty('--ry', '0deg');
  },
};

/** Button that leans towards the mouse. */
export const magnet = {
  onPointerMove(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.translate = `${(e.clientX - r.left - r.width / 2) * 0.22}px ${(e.clientY - r.top - r.height / 2) * 0.35}px`;
  },
  onPointerLeave(e: PointerEvent<HTMLElement>) {
    e.currentTarget.style.translate = '0px 0px';
  },
};
