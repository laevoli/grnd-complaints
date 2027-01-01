"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, CalendarDays, CheckCircle2, Copy, Crown, Medal, ShieldAlert, Star, Trophy, Users } from "lucide-react";
import { isCompensatedAdminLevel } from "@/lib/admin-level-rules";
import { getAdminLevelPalette } from "@/lib/admin-level-palette";
import { WEEKLY_NORM, type FirstNormCompletion } from "@/lib/weekly-norm";
import {
  Badge,
  EmptyState,
  ErrorNotice,
  LoadingState,
  MetricCard,
  PageHeader,
  formatDateTime,
  SectionCard,
} from "@/components/ui";

type Period = "day" | "week" | "month" | "total";
type CountStats = { total: number; day: number; week: number; month: number };
type AdminStats = {
  id: number;
  username: string;
  level: number;
  discordTag?: string | null;
  onVacation: boolean;
  instructionPassed: boolean;
  stats: CountStats;
};
type UnassignedHandler = { username: string; stats: CountStats };
type StatsResponse = {
  error?: string;
  admins: AdminStats[];
  unassigned: CountStats & { handlers: UnassignedHandler[] };
  firstNormCompletion?: FirstNormCompletion | null;
};

const emptyUnassigned: StatsResponse["unassigned"] = {
  total: 0,
  day: 0,
  week: 0,
  month: 0,
  handlers: [],
};

const periods: { key: Period; label: string }[] = [
  { key: "day", label: "День" },
  { key: "week", label: "Неделя" },
  { key: "month", label: "Месяц" },
  { key: "total", label: "Всё время" },
];

const getCount = (item: { stats: CountStats }, period: Period) =>
  period === "total" ? item.stats.total : item.stats[period];

const getSummaryCount = (stats: CountStats, period: Period) =>
  period === "total" ? stats.total : stats[period];

function formatDiscordDisplay(discordTag?: string | null) {
  const tag = discordTag?.trim();
  if (!tag) return "";
  if (/^\d{17,20}$/.test(tag)) return `ID ${tag}`;
  return tag.startsWith("@") ? tag : `@${tag}`;
}

export default function StatsPanel() {
  const [admins, setAdmins] = useState<AdminStats[]>([]);
  const [unassigned, setUnassigned] = useState<StatsResponse["unassigned"]>(emptyUnassigned);
  const [firstNormCompletion, setFirstNormCompletion] = useState<FirstNormCompletion | null>(null);
  const [period, setPeriod] = useState<Period>("week");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    let hasLoaded = false;
    const loadStats = async () => {
      try {
        const response = await fetch("/api/stats", { cache: "no-store" });
        const data = await response.json() as StatsResponse;
        if (!response.ok) throw new Error(data.error || "Не удалось загрузить статистику");
        if (alive) {
          setAdmins(data.admins);
          setUnassigned(data.unassigned ?? emptyUnassigned);
          setFirstNormCompletion(data.firstNormCompletion ?? null);
          setError("");
        }
      } catch (reason) {
        if (alive) setError(reason instanceof Error ? reason.message : "Ошибка загрузки");
      } finally {
        if (alive && !hasLoaded) setLoading(false);
        hasLoaded = true;
      }
    };

    void loadStats();
    const refreshTimer = window.setInterval(() => void loadStats(), 60_000);
    window.addEventListener("focus", loadStats);
    return () => {
      alive = false;
      window.clearInterval(refreshTimer);
      window.removeEventListener("focus", loadStats);
    };
  }, []);

  const ranked = useMemo(
    () => [...admins].sort((a, b) => getCount(b, period) - getCount(a, period) || b.level - a.level),
    [admins, period],
  );
  const registeredTotal = ranked.reduce((sum, admin) => sum + getCount(admin, period), 0);
  const unassignedCount = getSummaryCount(unassigned, period);
  const totalComplaints = registeredTotal + unassignedCount;
  const maxCount = Math.max(1, ...ranked.map((admin) => getCount(admin, period)));
  const activeAdmins = admins.filter((admin) => !admin.onVacation).length;
  const topThree = ranked.slice(0, 3);
  const quotaAdmins = useMemo(() => admins.filter((admin) => isCompensatedAdminLevel(admin.level)), [admins]);
  const debtors = useMemo(
    () => quotaAdmins.filter((admin) => admin.stats.week < WEEKLY_NORM).sort((a, b) => a.stats.week - b.stats.week),
    [quotaAdmins],
  );
  const passedNormCount = quotaAdmins.length - debtors.length;

  async function copyDebtorsToClipboard() {
    if (debtors.length === 0) return;
    const lines = debtors.map((admin, index) => {
      const tag = admin.discordTag?.trim();
      const mention = tag
        ? (/^\d{17,20}$/.test(tag) ? ` (<@${tag}>)` : ` (@${tag.replace(/^@/, "")})`)
        : "";
      const vacation = admin.onVacation ? " (в отпуске)" : "";
      return `${index + 1}. ${admin.username}${mention} — ${admin.stats.week}/${WEEKLY_NORM} ЖБ, осталось ${WEEKLY_NORM - admin.stats.week}${vacation}`;
    });

    try {
      await navigator.clipboard.writeText(`Должники по недельной норме (${WEEKLY_NORM} ЖБ):\n${lines.join("\n")}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Не удалось скопировать список. Проверьте разрешение браузера на доступ к буферу обмена.");
    }
  }

  return (
    <div className="fade-in">
      <PageHeader
        icon={Activity}
        eyebrow="Обзор команды"
        title="Статистика"
        description="Рейтинг команды и все обработанные жалобы; обработчики без карточки показаны отдельно"
        actions={
          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900/80 p-1">
            {periods.map((item) => (
              <button
                key={item.key}
                onClick={() => setPeriod(item.key)}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  period === item.key
                    ? "bg-violet-600 text-white shadow"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        }
      />

      {error && <ErrorNotice message={error} />}
      {loading ? (
        <LoadingState />
      ) : admins.length === 0 ? (
        <EmptyState title="Пока нет администраторов" description="Добавьте администраторов, чтобы вести рейтинг команды." icon={Activity} />
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard label="Всего обработано" value={totalComplaints} detail={periods.find((p) => p.key === period)?.label} icon={CalendarDays} tone="violet" />
            <MetricCard label="В списке команды" value={admins.length} detail="карточек администраторов" icon={Users} tone="blue" />
            <MetricCard label="На смене" value={activeAdmins} detail="не в отпуске" icon={Activity} tone="green" />
            <MetricCard label="Вне списка" value={unassignedCount} detail={`${unassigned.handlers.length} имён без карточки`} icon={AlertTriangle} tone="amber" />
          </div>

          <section className="weekly-norm-panel mb-6 rounded-xl border p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-violet-200 bg-violet-100 text-violet-700"><ShieldAlert size={20} /></span>
                <div>
                  <h2 className="font-semibold text-white">Недельная норма ({WEEKLY_NORM} ЖБ)</h2>
                  <p className="mt-1 text-xs text-slate-400">В норму включены только администраторы 3-го и 4-го уровней. Выполнили: {passedNormCount} из {quotaAdmins.length}.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void copyDebtorsToClipboard()}
                disabled={debtors.length === 0}
                className="site-button site-button--secondary inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                {copied ? <CheckCircle2 size={15} /> : <Copy size={15} />}
                {copied ? "Скопировано" : "Скопировать список должников"}
              </button>
            </div>
            {firstNormCompletion ? (
              <div className="first-norm-result mt-4 flex items-center gap-3 rounded-lg border px-4 py-3">
                <Trophy size={18} className="shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Первым недельную норму выполнил {firstNormCompletion.username}</p>
                  <p className="mt-0.5 text-xs">Уровень {firstNormCompletion.level} · {WEEKLY_NORM}-я ЖБ закрыта {formatDateTime(firstNormCompletion.completedAt)}</p>
                </div>
              </div>
            ) : (
              <div className="first-norm-pending mt-4 flex items-center gap-2 rounded-lg border px-4 py-3 text-sm">
                <Trophy size={16} />Пока никто из администраторов 3-го и 4-го уровней не достиг нормы за эту неделю.
              </div>
            )}
            {debtors.length === 0 ? (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                <CheckCircle2 size={16} />{quotaAdmins.length === 0 ? "Нет администраторов 3-го или 4-го уровня в составе." : "Все отслеживаемые администраторы выполнили норму."}
              </div>
            ) : (
              <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {debtors.map((admin) => {
                  const palette = getAdminLevelPalette(admin.level);
                  return (
                    <div key={admin.id} data-sound-card className="quota-admin-card flex items-center justify-between gap-3 rounded-lg border px-3.5 py-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${palette.accent}`} aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-white">{admin.username}</p>
                          <p className="mt-1 truncate text-[11px] text-slate-500">{admin.discordTag ? formatDiscordDisplay(admin.discordTag) : `Уровень ${admin.level}`}{admin.onVacation ? " · В отпуске" : ""}</p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-bold text-rose-700">{admin.stats.week}/{WEEKLY_NORM}</p>
                        <p className="text-[10px] text-slate-500">не хватает {WEEKLY_NORM - admin.stats.week}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <div className="mb-6 grid gap-4 lg:grid-cols-[1.15fr_1fr]">
            <SectionCard title="Лидеры периода" description="Топ администраторов из текущего списка команды">
              <div className="grid gap-3 md:grid-cols-3">
                {topThree.map((admin, index) => {
                  const placeTone = index === 0 ? "amber" : index === 1 ? "blue" : "violet";
                  const PlaceIcon = index === 0 ? Crown : Medal;
                  const levelPalette = getAdminLevelPalette(admin.level);
                  return (
                    <div key={admin.id} className={`glass-surface relative overflow-hidden rounded-xl border border-slate-800 bg-slate-950/50 p-4 ${index === 0 ? "md:-translate-y-1" : ""}`}>
                      <div className="flex items-center justify-between">
                        <Badge tone={placeTone}><PlaceIcon size={12} /> {index + 1} место</Badge>
                        <span className={`level-pill border px-2 py-1 text-[10px] font-semibold ${levelPalette.badge}`}>ур. {admin.level}</span>
                      </div>
                      <p className="mt-4 truncate text-base font-semibold text-white">{admin.username}</p>
                      <div className="mt-2 flex items-end justify-between">
                        <span className="text-3xl font-bold text-white">{getCount(admin, period)}</span>
                        <span className="pb-1 text-xs text-slate-500">жалоб</span>
                      </div>
                      <div className={`mt-3 flex gap-1 ${levelPalette.star}`}>
                        {Array.from({ length: admin.level === 6 ? 6 : 5 }, (_, i) => <Star key={i} size={12} fill={i < admin.level ? "currentColor" : "none"} className={i < admin.level ? "" : "text-slate-300"} />)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </SectionCard>

            <SectionCard title="Активность команды" description="Сравнение администраторов за выбранный период">
              <div className="space-y-4">
                {ranked.slice(0, 6).map((admin, index) => {
                  const count = getCount(admin, period);
                  const percentage = Math.max(count > 0 ? 5 : 0, (count / maxCount) * 100);
                  const palette = getAdminLevelPalette(admin.level);
                  return (
                    <div key={admin.id}>
                      <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                        <span className="flex min-w-0 items-center gap-2 truncate text-slate-700"><span className="text-slate-500">{String(index + 1).padStart(2, "0")}</span><span className={`h-2 w-2 shrink-0 rounded-full ${palette.accent}`} aria-hidden="true" />{admin.username}</span>
                        <span className="font-semibold text-white">{count}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                        <div className={`h-full rounded-full ${palette.accent} transition-all`} style={{ width: `${percentage}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </SectionCard>
          </div>

          <SectionCard title="Полный рейтинг" description={`Жалобы по ${admins.length} карточкам администраторов`}>
            <div className="space-y-2 md:hidden">
              {ranked.map((admin, index) => (
                <article key={admin.id} className="rounded-xl border border-slate-800/70 bg-slate-950/20 px-3 py-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="w-7 shrink-0 pt-0.5 text-xs text-slate-500">{index < 3 ? ["🥇", "🥈", "🥉"][index] : `#${index + 1}`}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-white">{admin.username}</p>
                          <p className="mt-0.5 truncate text-[10px] text-slate-500">{admin.instructionPassed ? "Инструктаж пройден" : "Инструктаж не отмечен"}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-sm font-bold text-white">{getCount(admin, period)}</p>
                          <p className="text-[10px] text-slate-500">жалоб</p>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className={`level-pill border px-2 py-1 text-[10px] font-semibold ${getAdminLevelPalette(admin.level).badge}`}><Star size={11} fill="currentColor" aria-hidden="true" />Уровень {admin.level}</span>
                        <Badge className="whitespace-nowrap" tone={admin.onVacation ? "amber" : "green"}>{admin.onVacation ? "В отпуске" : "На смене"}</Badge>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[680px]">
                <thead><tr className="border-b border-slate-800 text-left text-[11px] uppercase tracking-wider text-slate-500"><th className="px-3 py-3">Место</th><th className="px-3 py-3">Администратор</th><th className="px-3 py-3">Уровень</th><th className="px-3 py-3">Статус</th><th className="px-3 py-3 text-right">Жалобы</th></tr></thead>
                <tbody>
                  {ranked.map((admin, index) => (
                    <tr key={admin.id} className="border-b border-slate-800/70 last:border-0 hover:bg-slate-800/30">
                      <td className="px-3 py-3.5 text-sm text-slate-500">{index < 3 ? ["🥇", "🥈", "🥉"][index] : `#${index + 1}`}</td>
                      <td className="px-3 py-3.5"><span className="font-medium text-white">{admin.username}</span><div className="mt-0.5 text-[11px] text-slate-500">{admin.instructionPassed ? "Инструктаж пройден" : "Инструктаж не отмечен"}</div></td>
                      <td className="px-3 py-3.5"><span className={`level-pill border px-2 py-1 text-xs font-semibold ${getAdminLevelPalette(admin.level).badge}`}><Star size={12} fill="currentColor" />{admin.level}</span></td>
                      <td className="px-3 py-3.5"><Badge tone={admin.onVacation ? "amber" : "green"}>{admin.onVacation ? "В отпуске" : "На смене"}</Badge></td>
                      <td className="px-3 py-3.5 text-right text-base font-semibold text-white">{getCount(admin, period)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          {unassignedCount > 0 && (
            <SectionCard
              title="Обработчики без карточки"
              description={`${unassignedCount.toLocaleString("ru-RU")} жалоб за период от ${unassigned.handlers.length} имён, которых нет в текущем списке администраторов`}
              className="mt-6"
            >
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {unassigned.handlers.slice(0, 6).map((handler) => (
                  <div key={handler.username} className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/35 px-3.5 py-3">
                    <span className="truncate text-sm text-slate-300">{handler.username}</span>
                    <span className="shrink-0 text-sm font-semibold text-white">{getCount(handler, period)}</span>
                  </div>
                ))}
              </div>
              {unassigned.handlers.length > 6 && <p className="mt-3 text-xs text-slate-500">И ещё {unassigned.handlers.length - 6} имён. Проверьте написание никнеймов или добавьте отсутствующие карточки.</p>}
            </SectionCard>
          )}
        </>
      )}
    </div>
  );
}
