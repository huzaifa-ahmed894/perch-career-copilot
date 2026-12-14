import { useEffect, useRef } from 'react';

/*
 * One canvas over the whole page. The bird follows scroll keyframes from the
 * top-left corner, then plays its landing frames onto the branch in the footer.
 * All numbers below are measured in the source video's pixels.
 */
const SPRITE = { ax: 460, ay: 205, w: 1001, h: 609, fly: 14 };
const BRANCH = { x: 615, y: 395, w: 665 };
const FEET = { x: 935, y: 572 }; // where the toes grip the branch
const LAND_EYES: [number, number][] = [[561,258],[571,254],[581,250],[590,249],[601,248],[610,248],[619,247],[628,246],[637,246],[645,244],[654,243],[662,242],[670,241],[678,240],[686,239],[693,238],[702,238],[712,239],[722,242],[734,246],[748,250],[763,254],[778,256],[794,258],[812,259],[830,261],[847,264],[861,271],[874,279],[882,289],[886,298],[887,305],[888,309],[888,309],[890,307],[892,303],[896,296],[902,289],[907,281],[912,274],[917,266],[922,259],[926,253],[930,248],[936,240]];

/** [section id, how far through it, x (0–1 of screen), y (0–1), size] */
const PATH: [string, number, number, number, number][] = [
  ['top', 0, 0.11, 0.18, 0.62],
  ['top', 0.6, 0.55, 0.19, 0.5],
  ['problem', 0.05, 0.9, 0.34, 0.46],
  ['problem', 0.55, 0.47, 0.83, 0.42],
  ['match', 0.05, 0.07, 0.2, 0.42],
  ['match', 0.65, 0.5, 0.14, 0.4],
  ['scam', 0.1, 0.22, 0.17, 0.44],
  ['scam', 0.75, 0.3, 0.88, 0.44],
  ['interview', 0.12, 0.09, 0.14, 0.42],
  ['interview', 0.5, 0.91, 0.14, 0.4],
  ['interview', 0.88, 0.9, 0.7, 0.48],
  ['score', 0.3, 0.8, 0.82, 0.48],
  ['score', 0.85, 0.55, 0.88, 0.46],
  ['privacy', 0.4, 0.88, 0.17, 0.46],
  ['perch', 0.05, 0.72, 0.3, 0.7],
];

const pad = (n: number) => String(n).padStart(2, '0');
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const spline = (a: number, b: number, c: number, d: number, t: number) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

interface Spark { x: number; y: number; vx: number; vy: number; life: number; size: number; color: string }

export function BirdFlight() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fine = window.matchMedia('(pointer: fine)').matches;

    const load = (name: string) => {
      const img = new Image();
      img.src = `/bird/${name}.webp`;
      return img;
    };
    const fly = Array.from({ length: SPRITE.fly }, (_, i) => load(`fly-${pad(i)}`));
    const land = LAND_EYES.map((_, i) => load(`land-${pad(i)}`));

    let W = 0;
    let H = 0;
    let keys: { s: number; x: number; y: number; z: number }[] = [];
    let landStart = 0;
    let maxScroll = 0;

    const measure = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = document.documentElement.clientWidth;
      H = window.innerHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      maxScroll = Math.max(1, document.documentElement.scrollHeight - H);
      landStart = maxScroll - H * 0.85;
      let last = -1;
      keys = PATH.flatMap(([id, at, x, y, z]) => {
        const el = document.getElementById(id);
        if (!el) return [];
        const top = el.getBoundingClientRect().top + window.scrollY;
        const s = Math.max(last + 1, Math.min(top + el.offsetHeight * at - (at ? H * 0.5 : 0), landStart - 1));
        last = s;
        return [{ s, x, y, z }];
      });
    };

    const pointer = { x: -999, y: -999 };
    const sparks: Spark[] = [];
    const spark = (x: number, y: number, color: string, size: number, spread = 1) => {
      if (sparks.length > 140) sparks.shift();
      sparks.push({ x, y, vx: (Math.random() - 0.5) * spread, vy: Math.random() * spread * 0.6, life: 1, size, color });
    };
    const onMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      if (fine && !reduced) spark(e.clientX, e.clientY, Math.random() > 0.5 ? '#FF7A1F' : '#3D63FF', 3 + Math.random() * 3, 0.8);
    };

    let bx = -200;
    let by = 40;
    let bz = 0.7;
    let face = 1;
    let tilt = 0;
    let phase = 0;
    let hop = 0;
    let over = false;
    let prevScroll = window.scrollY;
    let prevTime = performance.now();
    let raf = 0;

    const draw = (img: HTMLImageElement, x: number, y: number, k: number, flip: number, angle: number) => {
      if (!img.complete || !img.naturalWidth) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(flip, 1);
      ctx.drawImage(img, -SPRITE.ax * k, -SPRITE.ay * k, SPRITE.w * k, SPRITE.h * k);
      ctx.restore();
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.max(0, Math.min(0.05, (now - prevTime) / 1000));
      prevTime = now;
      const sy = window.scrollY;
      const speed = Math.abs(sy - prevScroll) / Math.max(dt, 0.001);
      prevScroll = sy;
      ctx.clearRect(0, 0, W, H);

      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        p.life -= dt * 1.5;
        if (p.life <= 0) { sparks.splice(i, 1); continue; }
        p.x += p.vx;
        p.y += p.vy;
        ctx.globalAlpha = p.life * 0.8;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      const branch = document.getElementById('perch-branch')?.getBoundingClientRect();
      if (!branch || !keys.length) return;
      const k = branch.width / BRANCH.w; // screen px per video px
      const spriteK = k / 0.8; // sprites were exported at 80%
      // The sprite is drawn 1.25× the branch's scale, so measure from the feet:
      // that keeps the toes on the branch whatever the bird's size.
      const eyeOnPerch = (i: number) => ({
        x: branch.left + (FEET.x - BRANCH.x + (LAND_EYES[i][0] - FEET.x) * 1.25) * k,
        y: branch.top + (FEET.y - BRANCH.y + (LAND_EYES[i][1] - FEET.y) * 1.25) * k,
      });

      const q = reduced ? 1 : clamp((sy - landStart) / (maxScroll - landStart));

      // Position along the flight path for the current scroll
      let i = 0;
      while (i < keys.length - 2 && sy > keys[i + 1].s) i++;
      const a = keys[i];
      const b = keys[Math.min(i + 1, keys.length - 1)];
      const before = keys[Math.max(i - 1, 0)];
      const after = keys[Math.min(i + 2, keys.length - 1)];
      const t = clamp((sy - a.s) / Math.max(1, b.s - a.s));
      let tx = spline(before.x, a.x, b.x, after.x, t) * W;
      let ty = spline(before.y, a.y, b.y, after.y, t) * H + Math.sin(now / 420) * 9;
      let tz = a.z + (b.z - a.z) * t;

      if (q > 0) {
        // Glide from the path onto the first landing frame, growing to full size
        const e = clamp(q / 0.3);
        const ease = e * e * (3 - 2 * e);
        const start = eyeOnPerch(0);
        tx += (start.x - tx) * ease;
        ty += (start.y - ty) * ease;
        tz += (1 - tz) * ease;
      }

      const follow = reduced ? 1 : 1 - Math.pow(0.002, dt);
      const dx = (tx - bx) * follow;
      bx += dx;
      by += (ty - by) * follow;
      bz += (tz - bz) * follow;

      if (q >= 0.3) {
        // Landing: scroll scrubs the video frames; position is locked to the branch
        const n = Math.round(clamp((q - 0.3) / 0.7) * (land.length - 1));
        const p = eyeOnPerch(n);
        bx = p.x; by = p.y; bz = 1; face = 1; tilt = 0;
        const perched = n === land.length - 1;
        const hovered = perched && Math.hypot(pointer.x - p.x + 30 * k, pointer.y - p.y - 90 * k) < 170 * k;
        if (hovered && !over && !reduced && hop <= 0) {
          hop = 1;
          for (let s = 0; s < 18; s++) spark(p.x, p.y, s % 2 ? '#FF7A1F' : '#3D63FF', 6, 5);
        }
        over = hovered;
        hop = Math.max(0, hop - dt * 1.6);
        // A bounce on the spot: crouch, stretch, settle. Scaling around the toes
        // keeps the feet gripping the branch.
        const bounce = perched ? -Math.sin((1 - hop) * Math.PI * 3) * 0.08 * hop : 0;
        const toeX = branch.left + (FEET.x - BRANCH.x) * k;
        const toeY = branch.top + (FEET.y - BRANCH.y) * k;
        ctx.save();
        ctx.translate(toeX, toeY);
        ctx.scale(1 - bounce * 0.5, 1 + bounce);
        ctx.translate(-toeX, -toeY);
        draw(land[n], p.x, p.y, spriteK, 1, 0);
        ctx.restore();
        return;
      }

      if (Math.abs(dx) > 0.6) face += ((dx > 0 || q > 0 ? 1 : -1) - face) * Math.min(1, dt * 9);
      tilt += (clamp(dx * 0.012, -0.22, 0.22) - tilt) * Math.min(1, dt * 6);
      phase = (phase + dt * (17 + Math.min(speed / 90, 16))) % SPRITE.fly;
      if (!reduced && speed > 120 && Math.random() < 0.5) {
        spark(bx - 90 * face * bz * k, by + 60 * bz * k, Math.random() > 0.5 ? '#FF7A1F' : '#3D63FF', 4, 1.2);
      }
      const flip = Math.abs(face) < 0.12 ? 0.12 * Math.sign(face || 1) : face;
      // Flight frames are a little smaller in the source than the perched ones
      draw(fly[Math.floor(phase)], bx, by, spriteK * bz * (W < 700 && !q ? 0.85 : 1.1), flip, tilt);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    window.addEventListener('resize', measure);
    window.addEventListener('pointermove', onMove, { passive: true });
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  return <canvas ref={canvasRef} className="pl-bird" aria-hidden="true" />;
}
