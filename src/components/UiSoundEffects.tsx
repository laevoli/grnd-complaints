"use client";

import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";

type SoundKind = "hover" | "click";

function playUiSound(contextRef: { current: AudioContext | null }, kind: SoundKind) {
  try {
    if (!("AudioContext" in window)) return;
    const context = contextRef.current ?? new window.AudioContext();
    contextRef.current = context;
    if (context.state === "suspended") void context.resume().catch(() => undefined);

    const now = context.currentTime;
    const duration = kind === "hover" ? 0.045 : 0.075;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(kind === "hover" ? 680 : 440, now);
    oscillator.frequency.exponentialRampToValueAtTime(kind === "hover" ? 520 : 620, now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(kind === "hover" ? 0.008 : 0.018, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  } catch {
    // Audio is optional; a browser/device without Web Audio should keep the UI fully usable.
  }
}

function findSoundTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) return null;
  const interactive = target.closest("button:not(:disabled):not([data-sound-toggle]), a[href]");
  const element = interactive ?? target.closest(".glass-surface, [data-sound-card], article");
  if (!element || !element.closest(".site-content") || element.hasAttribute("data-ui-sounds-off")) return null;
  return element;
}

export default function UiSoundEffects() {
  const [enabled, setEnabled] = useState(true);
  const enabledRef = useRef(true);
  const audioContextRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    const onPointerOver = (event: PointerEvent) => {
      if (!enabledRef.current || event.pointerType === "touch") return;
      const target = findSoundTarget(event.target);
      if (!target || (event.relatedTarget instanceof Node && target.contains(event.relatedTarget))) return;
      playUiSound(audioContextRef, "hover");
    };
    const onClick = (event: MouseEvent) => {
      if (!enabledRef.current || !findSoundTarget(event.target)) return;
      playUiSound(audioContextRef, "click");
    };

    document.addEventListener("pointerover", onPointerOver, true);
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("pointerover", onPointerOver, true);
      document.removeEventListener("click", onClick, true);
      void audioContextRef.current?.close().catch(() => undefined);
      audioContextRef.current = null;
    };
  }, []);

  function toggleSounds() {
    const nextValue = !enabledRef.current;
    enabledRef.current = nextValue;
    setEnabled(nextValue);
  }

  return (
    <button
      type="button"
      data-sound-toggle
      data-ui-sounds-off
      onClick={toggleSounds}
      className="ui-sound-toggle site-button site-button--secondary fixed bottom-4 right-4 z-50 inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold"
      aria-pressed={enabled}
      aria-label={enabled ? "Выключить звуки интерфейса" : "Включить звуки интерфейса"}
      title={enabled ? "Звуки интерфейса включены" : "Звуки интерфейса выключены"}
    >
      {enabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
      <span>{enabled ? "Звук включён" : "Звук выключен"}</span>
    </button>
  );
}
