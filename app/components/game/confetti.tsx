import { useEffect, useRef } from "react";

const colors = ["#ff5d62", "#ffd23f", "#4be3a0", "#8edcec", "#c9b6ff", "#ffffff"];
const GRAVITY = 1500;
const LIFETIME_S = 3.4;

type Piece = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  spin: number;
  color: string;
  round: boolean;
};

function createPieces(width: number, height: number, count: number): Piece[] {
  return Array.from({ length: count }, (_, index) => {
    const fromLeft = index % 2 === 0;
    const speed = height * (0.95 + Math.random() * 0.85);
    const direction = (fromLeft ? -62 : -118) + (Math.random() - 0.5) * 38;
    const radians = (direction * Math.PI) / 180;
    return {
      x: fromLeft ? -10 : width + 10,
      y: height * 0.78,
      vx: Math.cos(radians) * speed * Math.min(1, width / height + 0.25),
      vy: Math.sin(radians) * speed,
      size: 8 + Math.random() * 9,
      angle: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 14,
      color: colors[index % colors.length]!,
      round: index % 5 === 0,
    };
  });
}

/** Two confetti cannons firing once from the bottom corners. Remount (via key) to fire again. */
export function Confetti({ count = 130, delayMs = 0 }: { count?: number; delayMs?: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    let frame = 0;
    const timer = window.setTimeout(() => {
      const scale = Math.min(2, window.devicePixelRatio || 1);
      const width = window.innerWidth;
      const height = window.innerHeight;
      canvas.width = width * scale;
      canvas.height = height * scale;
      context.scale(scale, scale);

      const pieces = createPieces(width, height, count);
      const startedAt = performance.now();
      let previous = startedAt;

      const draw = (now: number) => {
        const elapsed = (now - startedAt) / 1000;
        const delta = Math.min(0.04, (now - previous) / 1000);
        previous = now;
        context.clearRect(0, 0, width, height);
        if (elapsed > LIFETIME_S) {
          return;
        }

        context.globalAlpha = Math.min(1, (LIFETIME_S - elapsed) * 2);
        for (const piece of pieces) {
          piece.vy += GRAVITY * delta;
          piece.vx *= 1 - 0.9 * delta;
          piece.vy *= 1 - 0.5 * delta;
          piece.x += piece.vx * delta;
          piece.y += piece.vy * delta;
          piece.angle += piece.spin * delta;

          context.save();
          context.translate(piece.x, piece.y);
          context.rotate(piece.angle);
          context.scale(1, Math.cos(piece.angle * 1.7));
          context.fillStyle = piece.color;
          context.strokeStyle = "#2a1330";
          context.lineWidth = 2;
          context.beginPath();
          if (piece.round) {
            context.arc(0, 0, piece.size / 2, 0, Math.PI * 2);
          } else {
            context.rect(-piece.size / 2, -piece.size / 3, piece.size, piece.size * 0.66);
          }
          context.fill();
          context.stroke();
          context.restore();
        }
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [count, delayMs]);

  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-50 h-full w-full" aria-hidden="true" />;
}
