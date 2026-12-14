import type React from "react";

interface SplitResizerProps {
  currentWidth: number;
  minWidth: number;
  maxWidth: number;
  invert?: boolean;
  title?: string;
  onResize: (nextWidth: number) => void;
}

export function SplitResizer({
  currentWidth,
  minWidth,
  maxWidth,
  invert = false,
  title,
  onResize,
}: SplitResizerProps) {
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = currentWidth;

    const onMove = (mv: PointerEvent) => {
      const dx = mv.clientX - startX;
      const raw = invert ? startW - dx : startW + dx;
      const clamped = Math.min(maxWidth, Math.max(minWidth, raw));
      onResize(clamped);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div
      className="resizer-v"
      title={title}
      onPointerDown={handlePointerDown}
    >
      <span className="resizer-grip" />
    </div>
  );
}
