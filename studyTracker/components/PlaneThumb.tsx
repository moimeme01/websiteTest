"use client";
import { useEffect, useRef } from "react";
import { loadFonts } from "@/lib/skin";
import { renderPlaneThumb, textScaleFor } from "@/lib/iso";
import type { WarTag } from "@/lib/war";

export default function PlaneThumb({ model, seed, alt, war, close = false }: { model: string; seed?: string; alt: string; war?: WarTag | null; close?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const wj = JSON.stringify(war ?? null);
  useEffect(() => {
    if (ref.current) renderPlaneThumb(ref.current, model, seed, textScaleFor(), JSON.parse(wj), close);
    // Letters on a chosen paint come from a web font.
    if (seed?.includes('"title":{')) {
      let on = true;
      void loadFonts().then(() => on && ref.current && renderPlaneThumb(ref.current, model, seed, textScaleFor(), JSON.parse(wj), close));
      return () => void (on = false);
    }
  }, [model, seed, wj, close]);
  return <canvas ref={ref} role="img" aria-label={alt} className="thumb" />;
}
