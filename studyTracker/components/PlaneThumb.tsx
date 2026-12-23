"use client";
import { useEffect, useRef } from "react";
import { renderPlaneThumb, textScaleFor } from "@/lib/iso";
import type { WarTag } from "@/lib/war";

export default function PlaneThumb({ model, seed, alt, war }: { model: string; seed?: string; alt: string; war?: WarTag | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const wj = JSON.stringify(war ?? null);
  useEffect(() => {
    if (ref.current) renderPlaneThumb(ref.current, model, seed, textScaleFor(), JSON.parse(wj));
  }, [model, seed, wj]);
  return <canvas ref={ref} role="img" aria-label={alt} className="thumb" />;
}
