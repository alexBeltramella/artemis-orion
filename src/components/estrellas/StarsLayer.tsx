import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

type Star = {
  x: number;
  y: number;
  size: number;
  speed: number;
  depth: number;
};

export type StarsLayerHandle = {
  setProgress: (value: number) => void;
};

const StarsLayer = forwardRef<StarsLayerHandle>((_, ref) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // 👉 velocidad dinámica
  const targetSpeedRef = useRef(0);
  const currentSpeedRef = useRef(0);
  const scrollTimeoutRef = useRef<number | null>(null);

  // (esto lo dejamos pero no lo usamos ahora)
  useImperativeHandle(ref, () => ({
    setProgress() {},
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationId = 0;
    let stars: Star[] = [];

    const setCanvasSize = () => {
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
    };

    const createStars = () => {
      stars = Array.from({ length: 420 }, () => {
        const depth = Math.random();

        return {
          x: Math.random() * canvas.width,
          y: Math.random() * canvas.height,
          size: 0.25 + depth * 1.65,
          speed: 0.18 + depth * 1.45,
          depth,
        };
      });
    };

    const resetStar = (star: Star) => {
      const depth = Math.random();

      star.x = Math.random() * canvas.width;
      star.y = canvas.height + Math.random() * (canvas.height * 0.25);
      star.size = 0.25 + depth * 1.65;
      star.speed = 0.18 + depth * 1.45;
      star.depth = depth;
    };

    setCanvasSize();
    createStars();

    // ===== SCROLL DETECTION =====
    const handleScroll = () => {
      targetSpeedRef.current = 16;

      if (scrollTimeoutRef.current) {
        window.clearTimeout(scrollTimeoutRef.current);
      }

      scrollTimeoutRef.current = window.setTimeout(() => {
        targetSpeedRef.current = 0; // frena cuando dejás de scrollear
      }, 160);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });

    // ===== UPDATE =====
    const update = () => {
      const delta = targetSpeedRef.current - currentSpeedRef.current;
      const lerp = delta < 0 ? 0.065 : 0.16;
      currentSpeedRef.current += delta * lerp;

      const velocity = currentSpeedRef.current;

      for (const star of stars) {
        star.y -= star.speed * velocity * (0.6 + star.depth * 1.8);

        if (star.y < -80) {
          resetStar(star);
        }
      }
    };

    // ===== DRAW =====
const draw = () => {
  const velocity = currentSpeedRef.current;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const star of stars) {
      const depthFactor = 0.5 + star.depth * 1.8;
      const trail = 0.45 + velocity * (0.45 + star.depth * 1.2);
      const alpha = 0.05 + star.depth * 0.32;

      const drawX = star.x;
      const drawY = star.y;

      ctx.beginPath();
      ctx.moveTo(drawX, drawY);
      ctx.lineTo(drawX, drawY - trail * star.speed * depthFactor);

      ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
      ctx.lineWidth = star.size * 1.05;
      ctx.shadowBlur = 1.5 + star.depth * 4.5;
      ctx.shadowColor = "white";
      ctx.stroke();
    }
  };
    // ===== LOOP =====
    const animate = () => {
      update();
      draw();
      animationId = requestAnimationFrame(animate);
    };

    animate();

    const handleResize = () => {
      setCanvasSize();
      createStars();
    };

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleScroll);

      if (scrollTimeoutRef.current) {
        window.clearTimeout(scrollTimeoutRef.current);
      }

      cancelAnimationFrame(animationId);
    };
  }, []);

  return <canvas ref={canvasRef} className="stars-canvas" />;
});

StarsLayer.displayName = "StarsLayer";

export default StarsLayer;
