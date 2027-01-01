import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AlertCircle, LoaderCircle, SearchX, Sparkles } from "lucide-react";

export const inputClassName =
  "w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-sm text-slate-100 outline-none transition placeholder:text-slate-500 focus:border-cyan-400/70 focus:ring-2 focus:ring-violet-400/20";

export const selectClassName = inputClassName;

export const buttonPrimaryClassName =
  "site-button site-button--primary inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-950/30 transition disabled:cursor-not-allowed disabled:opacity-50";

export const buttonSecondaryClassName =
  "site-button site-button--secondary inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900/70 px-4 py-2.5 text-sm font-semibold text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-50";

export const iconButtonClassName =
  "inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-400 transition hover:border-violet-500/50 hover:bg-violet-500/10 hover:text-violet-200";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  icon: Icon = Sparkles,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  actions?: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="page-heading-icon" aria-hidden="true"><Icon size={21} /></span>
        <div>
          {eyebrow && (
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-violet-200/90">
              {eyebrow}
            </p>
          )}
          <h2 className="text-2xl font-bold tracking-tight text-white">{title}</h2>
          <p className="mt-1 max-w-3xl text-sm text-slate-300/75">{description}</p>
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionCard({
  title,
  description,
  action,
  children,
  className = "",
  bodyClassName = "",
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`glass-surface rounded-2xl border border-slate-800 bg-slate-900/65 shadow-xl shadow-black/10 ${className}`}>
      {(title || description || action) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/90 px-5 py-4">
          <div>
            {title && <h3 className="font-semibold text-white">{title}</h3>}
            {description && <p className="mt-1 text-xs text-slate-400">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={`p-5 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

const badgeToneClass: Record<string, string> = {
  violet: "border-violet-400/20 bg-violet-500/10 text-violet-200",
  green: "border-emerald-400/20 bg-emerald-500/10 text-emerald-300",
  amber: "border-amber-400/20 bg-amber-500/10 text-amber-200",
  red: "border-rose-400/20 bg-rose-500/10 text-rose-200",
  blue: "border-sky-400/20 bg-sky-500/10 text-sky-200",
  gray: "border-slate-700 bg-slate-800/70 text-slate-300",
};

export function Badge({
  children,
  tone = "gray",
  className = "",
}: {
  children: ReactNode;
  tone?: keyof typeof badgeToneClass;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${badgeToneClass[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
  tone = "violet",
}: {
  label: string;
  value: string | number;
  detail?: string;
  icon: LucideIcon;
  tone?: "violet" | "green" | "blue" | "amber";
}) {
  const color = {
    violet: "bg-violet-500/10 text-violet-300 ring-violet-400/10",
    green: "bg-emerald-500/10 text-emerald-300 ring-emerald-400/10",
    blue: "bg-sky-500/10 text-sky-300 ring-sky-400/10",
    amber: "bg-amber-500/10 text-amber-200 ring-amber-400/10",
  }[tone];

  return (
    <div className="glass-surface rounded-2xl border border-slate-800 bg-slate-900/65 p-4 shadow-lg shadow-black/10">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-400">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-white">{value}</p>
          {detail && <p className="mt-1 text-xs text-slate-500">{detail}</p>}
        </div>
        <div className={`flex h-10 w-10 items-center justify-center rounded-xl ring-1 ${color}`}>
          <Icon size={19} />
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon: Icon = SearchX,
}: {
  title: string;
  description: string;
  icon?: LucideIcon;
}) {
  return (
    <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-950/20 px-6 py-10 text-center">
      <Icon size={25} className="mb-3 text-slate-500" />
      <p className="font-medium text-slate-200">{title}</p>
      <p className="mt-1 max-w-md text-sm text-slate-500">{description}</p>
    </div>
  );
}

export function LoadingState({ label = "Загружаем данные…" }: { label?: string }) {
  return (
    <div className="flex min-h-48 items-center justify-center gap-3 text-sm text-slate-400">
      <LoaderCircle size={18} className="animate-spin text-violet-400" />
      {label}
    </div>
  );
}

export function ErrorNotice({ message }: { message: string }) {
  return (
    <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-900/70 bg-rose-950/40 px-4 py-3 text-sm text-rose-200">
      <AlertCircle size={17} className="mt-0.5 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function formatDateTime(value?: string | Date | null, dateOnly = false) {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(
    "ru-RU",
    dateOnly
      ? { day: "2-digit", month: "short", year: "numeric" }
      : { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" },
  );
}

export function formatMoney(amount: number) {
  return `${new Intl.NumberFormat("ru-RU").format(amount)} GC`;
}

export function initials(name: string) {
  return name
    .split(/[_.\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function TableHead({ children }: { children: ReactNode }) {
  return (
    <thead>
      <tr className="border-b border-slate-800 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        {children}
      </tr>
    </thead>
  );
}

export function TableCell({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <td className={`px-4 py-3.5 align-middle text-sm text-slate-300 ${className}`}>{children}</td>;
}
