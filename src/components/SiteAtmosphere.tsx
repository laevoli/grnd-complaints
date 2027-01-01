"use client";

import { useEffect } from "react";
import FluxLines from "@/components/FluxLines";

const SITE_FLUX_COLORS = ["#a89bb6", "#9db0a5", "#9aabb7", "#c0aa96"];

export default function SiteAtmosphere() {
  useEffect(() => {
    const root = document.documentElement;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches) return undefined;

    let frame = 0;
    let nextX = 0;
    let nextY = 0;

    const applyParallax = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      nextX = event.clientX / Math.max(window.innerWidth, 1) - 0.5;
      nextY = event.clientY / Math.max(window.innerHeight, 1) - 0.5;
      if (frame) return;

      frame = window.requestAnimationFrame(() => {
        const x = nextX * 24;
        const y = nextY * 18;
        root.style.setProperty("--pointer-x", `${((nextX + 0.5) * 100).toFixed(1)}%`);
        root.style.setProperty("--pointer-y", `${((nextY + 0.5) * 100).toFixed(1)}%`);
        root.style.setProperty("--parallax-x-back", `${(-x * 0.38).toFixed(1)}px`);
        root.style.setProperty("--parallax-y-back", `${(-y * 0.34).toFixed(1)}px`);
        root.style.setProperty("--parallax-x-front", `${(x * 0.16).toFixed(1)}px`);
        root.style.setProperty("--parallax-y-front", `${(y * 0.13).toFixed(1)}px`);
        root.style.setProperty("--parallax-x-mid", `${(x * 0.2).toFixed(1)}px`);
        frame = 0;
      });
    };

    const resetParallax = () => {
      root.style.setProperty("--pointer-x", "50%");
      root.style.setProperty("--pointer-y", "34%");
      root.style.setProperty("--parallax-x-back", "0px");
      root.style.setProperty("--parallax-y-back", "0px");
      root.style.setProperty("--parallax-x-front", "0px");
      root.style.setProperty("--parallax-y-front", "0px");
      root.style.setProperty("--parallax-x-mid", "0px");
    };

    window.addEventListener("pointermove", applyParallax, { passive: true });
    window.addEventListener("blur", resetParallax);

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", applyParallax);
      window.removeEventListener("blur", resetParallax);
      resetParallax();
    };
  }, []);

  return (
    <div className="site-atmosphere" aria-hidden="true">
      <div className="site-atmosphere__art" />
      <FluxLines
        className="site-atmosphere__flux"
        aria-hidden="true"
        colors={SITE_FLUX_COLORS}
        speed={0.09}
        scale={2.15}
        turbulence={0.42}
        fluidity={0.16}
        rimWidth={0.15}
        sharpness={2.1}
        shimmer={0.42}
        glow={0.95}
        lineWidth={0.62}
        flowDirection="down"
        opacity={0.48}
        mouseInteraction
        mouseStrength={0.44}
        mouseRadius={0.32}
        mouseDampening={0.24}
        clickSwirl
        intro
        lightMode
        transparent
        dpr={0.78}
      />
      <div className="site-atmosphere__aurora" />
      <div className="site-atmosphere__spotlight" />
      <div className="site-atmosphere__grid" />
      <div className="site-atmosphere__sheen" />
    </div>
  );
}
