export type AdminLevelPalette = {
  accent: string;
  badge: string;
  avatar: string;
  border: string;
  star: string;
};

const PALETTES: Record<number, AdminLevelPalette> = {
  1: {
    accent: "bg-stone-300",
    badge: "border-stone-300 bg-stone-100 text-stone-700",
    avatar: "bg-gradient-to-br from-stone-100 to-stone-200 text-stone-700",
    border: "border-stone-300",
    star: "text-stone-500",
  },
  2: {
    accent: "bg-sky-300",
    badge: "border-sky-300 bg-sky-100 text-sky-800",
    avatar: "bg-gradient-to-br from-sky-100 to-sky-200 text-sky-800",
    border: "border-sky-300",
    star: "text-sky-600",
  },
  3: {
    accent: "bg-emerald-300",
    badge: "border-emerald-300 bg-emerald-100 text-emerald-800",
    avatar: "bg-gradient-to-br from-emerald-100 to-emerald-200 text-emerald-800",
    border: "border-emerald-300",
    star: "text-emerald-700",
  },
  4: {
    accent: "bg-violet-300",
    badge: "border-violet-300 bg-violet-100 text-violet-800",
    avatar: "bg-gradient-to-br from-violet-100 to-violet-200 text-violet-800",
    border: "border-violet-300",
    star: "text-violet-700",
  },
  5: {
    accent: "bg-amber-300",
    badge: "border-amber-300 bg-amber-100 text-amber-800",
    avatar: "bg-gradient-to-br from-amber-100 to-amber-200 text-amber-800",
    border: "border-amber-300",
    star: "text-amber-700",
  },
  6: {
    accent: "bg-rose-300",
    badge: "border-rose-300 bg-rose-100 text-rose-800",
    avatar: "bg-gradient-to-br from-rose-100 to-rose-200 text-rose-800",
    border: "border-rose-300",
    star: "text-rose-700",
  },
};

const FALLBACK_PALETTE: AdminLevelPalette = {
  accent: "bg-slate-300",
  badge: "border-slate-300 bg-slate-100 text-slate-700",
  avatar: "bg-gradient-to-br from-slate-100 to-slate-200 text-slate-700",
  border: "border-slate-300",
  star: "text-slate-600",
};

export function getAdminLevelPalette(level: number): AdminLevelPalette {
  return PALETTES[level] ?? FALLBACK_PALETTE;
}
