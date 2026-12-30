"use client";
import { useEffect, useState } from "react";
import { isNight } from "@/lib/sun";

/** From sunset to sunrise where the user is. It changes by itself while the page is open. */
export function useNight() {
  const [night, setNight] = useState(false);
  const [known, setKnown] = useState(false);
  useEffect(() => {
    const look = () => setNight(isNight());
    look();
    setKnown(true);
    const id = setInterval(look, 30_000);
    return () => clearInterval(id);
  }, []);
  return { night, /** False during the first render, which knows no time zone. */ known };
}
