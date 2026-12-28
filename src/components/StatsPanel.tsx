"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, CalendarDays, Crown, Medal, Star, Users } from "lucide-react";
import {
  Badge,
  EmptyState,
  ErrorNotice,
  LoadingState,
  MetricCard,
  PageHeader,
  SectionCard,
} from "@/components/ui";

type Period = "day" | "week" | "month" | "total";
type CountStats = { total: number; day: number; week: number; month: number };
type AdminStats = {
  id: number;
  username: string;
  level: number;
  onVacation: boolean;
  instructionPassed: boolean;
  stats: CountStats;
};
type UnassignedHandler = { username: string; stats: CountStats };
type StatsResponse = {
  admins: AdminStats[];
  unassigned: CountStats & { handlers: UnassignedHandler[] };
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

export default function StatsPanel() {
  const [admins, setAdmins] = useState<AdminStats[]>([]);
  const [unassigned, setUnassigned] = useState<StatsResponse["unassigned"]>(emptyUnassigned);
  const [period, setPeriod] = useState<Period>("week");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetch("/api/stats")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Не удалось загрузить статистику");
        return data as StatsResponse;
      })
      .then((data) => {
        if (alive) {
          setAdmins(data.admins);
          setUnassigned(data.unassigned ?? emptyUnassigned);
        }
      })
      .catch((reason: unknown) => {
        if (alive) setError(reason instanceof Error ? reason.message : "Ошибка загрузки");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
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

          <div className="mb-6 grid gap-4 lg:grid-cols-[1.15fr_1fr]">
            <SectionCard title="Лидеры периода" description="Топ администраторов из текущего списка команды">
              <div className="grid gap-3 md:grid-cols-3">
                {topThree.map((admin, index) => {
                  const placeTone = index === 0 ? "amber" : index === 1 ? "blue" : "violet";
                  const PlaceIcon = index === 0 ? Crown : Medal;
                  return (
                    <div key={admin.id} className={`glass-surface relative overflow-hidden rounded-xl border border-slate-800 bg-slate-950/50 p-4 ${index === 0 ? "md:-translate-y-1" : ""}`}>
                      <div className="flex items-center justify-between">
                        <Badge tone={placeTone}><PlaceIcon size={12} /> {index + 1} место</Badge>
                        <span className="text-xs text-slate-500">ур. {admin.level}</span>
                      </div>
                      <p className="mt-4 truncate text-base font-semibold text-white">{admin.username}</p>
                      <div className="mt-2 flex items-end justify-between">
                        <span className="text-3xl font-bold text-white">{getCount(admin, period)}</span>
                        <span className="pb-1 text-xs text-slate-500">жалоб</span>
                      </div>
                      <div className="mt-3 flex gap-1 text-amber-300">
                        {Array.from({ length: 5 }, (_, i) => <Star key={i} size={12} fill={i < admin.level ? "currentColor" : "none"} className={i < admin.level ? "" : "text-slate-700"} />)}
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
                  return (
                    <div key={admin.id}>
                      <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                        <span className="truncate text-slate-300"><span className="mr-2 text-slate-600">{String(index + 1).padStart(2, "0")}</span>{admin.username}</span>
                        <span className="font-semibold text-white">{count}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                        <div className="h-full rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-400 transition-all" style={{ width: `${percentage}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </SectionCard>
          </div>

          <SectionCard title="Полный рейтинг" description={`Жалобы по ${admins.length} карточкам администраторов`}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px]">
                <thead><tr className="border-b border-slate-800 text-left text-[11px] uppercase tracking-wider text-slate-500"><th className="px-3 py-3">Место</th><th className="px-3 py-3">Администратор</th><th className="px-3 py-3">Уровень</th><th className="px-3 py-3">Статус</th><th className="px-3 py-3 text-right">Жалобы</th></tr></thead>
                <tbody>
                  {ranked.map((admin, index) => (
                    <tr key={admin.id} className="border-b border-slate-800/70 last:border-0 hover:bg-slate-800/30">
                      <td className="px-3 py-3.5 text-sm text-slate-500">{index < 3 ? ["🥇", "🥈", "🥉"][index] : `#${index + 1}`}</td>
                      <td className="px-3 py-3.5"><span className="font-medium text-white">{admin.username}</span><div className="mt-0.5 text-[11px] text-slate-500">{admin.instructionPassed ? "Инструктаж пройден" : "Инструктаж не отмечен"}</div></td>
                      <td className="px-3 py-3.5"><span className="inline-flex items-center gap-1 text-amber-300"><Star size={13} fill="currentColor" />{admin.level}</span></td>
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
