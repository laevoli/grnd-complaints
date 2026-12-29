"use client";

import { useEffect, useRef } from "react";
import { Image as ImageIcon } from "lucide-react";
import { selectClassName } from "@/components/ui";

type BackgroundMode = "image" | "soft" | "none";
const STORAGE_KEY = "admintrack-background-mode";
const VALID_MODES = new Set<BackgroundMode>(["image", "soft", "none"]);

function isBackgroundMode(value: string | null): value is BackgroundMode {
  return value !== null && VALID_MODES.has(value as BackgroundMode);
}

export default function BackgroundPicker() {
  const selectRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (isBackgroundMode(saved) && selectRef.current) {
      selectRef.current.value = saved;
      document.documentElement.dataset.backgroundMode = saved;
    }
  }, []);

  function changeBackground(value: string) {
    if (!isBackgroundMode(value)) return;
    window.localStorage.setItem(STORAGE_KEY, value);
    document.documentElement.dataset.backgroundMode = value;
  }

  return (
    <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white/65 px-2.5 py-1.5 text-xs text-slate-600">
      <ImageIcon size={15} aria-hidden="true" />
      <span className="sr-only">Фоновое оформление</span>
      <select
        ref={selectRef}
        defaultValue="image"
        onChange={(event) => changeBackground(event.target.value)}
        className={`${selectClassName} w-36 border-0 !bg-transparent !px-0 !py-0 text-xs shadow-none focus:ring-0`}
        aria-label="Выбор фона"
      >
        <option value="image">Пастельная геометрия</option>
        <option value="soft">Мягкий фон</option>
        <option value="none">Без изображения</option>
      </select>
    </label>
  );
}
