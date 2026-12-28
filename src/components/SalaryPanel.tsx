"use client";

import { useEffect, useMemo, useState } from "react";
import { Award, CalendarDays, Check, ChevronLeft, ChevronRight, CircleDollarSign, Coins, Download, Star, TrendingUp, Wallet, X } from "lucide-react";
import {
  Badge,
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  EmptyState,
  ErrorNotice,
  formatMoney,
  LoadingState,
  MetricCard,
  PageHeader,
  SectionCard,
} from "@/components/ui";

type SalaryRow = {
  admin: string;
  complaints: number;
  base: number;
  bonuses: { id: number; type: string; amount: number }[];
  bonusTotal: number;
  total: number;
};
type SalaryResponse = { weekKey: string; monday: string; sunday: string; data: SalaryRow[]; bonusDataAvailable?: boolean };
type BonusType = "norm_first" | "most_active";
type PendingBonus = { admin: string; type: BonusType };

function toLocalKey(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function mondayKey(date = new Date()) {
  const monday = new Date(date);
  const offset = (monday.getDay() + 6) % 7;
  monday.setDate(monday.getDate() - offset);
  monday.setHours(0, 0, 0, 0);
  return toLocalKey(monday);
}

export default function SalaryPanel() {
  const [week, setWeek] = useState(mondayKey());
  const [salary, setSalary] = useState<SalaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isOwner, setIsOwner] = useState(false);
  const [pendingBonus, setPendingBonus] = useState<PendingBonus | null>(null);
  const [savingBonus, setSavingBonus] = useState(false);

  async function loadSalary(selectedWeek: string) {
    setLoading(true);
    try {
      const response = await fetch(`/api/salary?week=${selectedWeek}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось загрузить расчёт");
      setSalary(data);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then((response) => response.json())
      .then((data) => {
        if (active) setIsOwner(data.user?.role === "owner");
      })
      .catch(() => {
        if (active) setIsOwner(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/salary?week=${week}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Не удалось загрузить расчёт");
        return data as SalaryResponse;
      })
      .then((data) => {
        if (active) {
          setSalary(data);
          setError("");
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Ошибка загрузки");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [week]);

  const totals = useMemo(() => (salary?.data ?? []).reduce((acc, item) => ({ complaints: acc.complaints + item.complaints, base: acc.base + item.base, bonuses: acc.bonuses + item.bonusTotal, total: acc.total + item.total }), { complaints: 0, base: 0, bonuses: 0, total: 0 }), [salary]);
  const assignedBonuses = useMemo(
    () => (salary?.data ?? []).flatMap((row) => row.bonuses.map((bonus) => ({ ...bonus, admin: row.admin }))),
    [salary],
  );

  function moveWeek(direction: number) {
    const date = new Date(`${week}T12:00:00`);
    date.setDate(date.getDate() + direction * 7);
    setWeek(mondayKey(date));
  }

  async function awardBonus(target: PendingBonus) {
    setSavingBonus(true);
    try {
      const response = await fetch("/api/bonuses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminName: target.admin, type: target.type, weekStart: salary?.weekKey ?? week }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось назначить бонус");
      setPendingBonus(null);
      await loadSalary(week);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ошибка назначения бонуса");
    } finally {
      setSavingBonus(false);
    }
  }

  async function removeBonus(id: number) {
    if (!window.confirm("Снять этот бонус?")) return;
    try {
      const response = await fetch("/api/bonuses", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось снять бонус");
      await loadSalary(week);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ошибка удаления бонуса");
    }
  }

  const weekLabel = salary ? `${new Date(salary.monday).toLocaleDateString("ru-RU", { day: "numeric", month: "short" })} — ${new Date(salary.sunday).toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" })}` : week;
  const bonusBeingReplaced = pendingBonus
    ? assignedBonuses.find((bonus) => bonus.type === pendingBonus.type)
    : undefined;

  return (
    <div className="fade-in">
      {pendingBonus && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="glass-surface w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-white">Подтвердите назначение бонуса</h2>
            <p className="mt-3 text-sm text-slate-300">
              Выдать {pendingBonus.type === "norm_first" ? "бонус за первую выполненную норму" : "бонус самому активному"} — {formatMoney(pendingBonus.type === "norm_first" ? 100 : 150)} — администратору:
            </p>
            <p className="mt-1 text-lg font-semibold text-violet-200">{pendingBonus.admin}</p>
            {bonusBeingReplaced && (
              <p className="mt-3 rounded-xl border border-amber-700/50 bg-amber-950/25 px-3 py-2 text-xs text-amber-200">
                Текущий получатель этого бонуса — {bonusBeingReplaced.admin}; после подтверждения он будет заменён.
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setPendingBonus(null)} disabled={savingBonus} className={buttonSecondaryClassName}><X size={15} />Отмена</button>
              <button type="button" onClick={() => void awardBonus(pendingBonus)} disabled={savingBonus} className={buttonPrimaryClassName}><Check size={15} />{savingBonus ? "Сохраняем…" : "Да, выдать"}</button>
            </div>
          </div>
        </div>
      )}
      <PageHeader
        icon={Wallet}
        eyebrow="Расчёт выплат"
        title="Зарплата"
        description="Начисления по закрытым жалобам и недельным бонусам"
        actions={<div className="flex items-center gap-2">
          <button title="Предыдущая неделя" className={buttonSecondaryClassName + " !px-2.5"} onClick={() => moveWeek(-1)}><ChevronLeft size={16} /></button>
          <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2.5 text-xs font-medium text-slate-200"><CalendarDays size={14} className="text-violet-300" /><span>{weekLabel}</span></div>
          <button title="Следующая неделя" className={buttonSecondaryClassName + " !px-2.5"} onClick={() => moveWeek(1)}><ChevronRight size={16} /></button>
        </div>}
      />
      {error && <ErrorNotice message={error} />}
      {loading ? <LoadingState label="Считаем выплаты…" /> : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard label="К выплате" value={formatMoney(totals.total)} detail="Итого за неделю" icon={Wallet} tone="violet" />
            <MetricCard label="Базовая часть" value={formatMoney(totals.base)} detail={`${totals.complaints} закрытых жалоб × 5 ₽`} icon={Coins} tone="blue" />
            <MetricCard label="Бонусы" value={formatMoney(totals.bonuses)} detail="Недельные начисления" icon={Award} tone="amber" />
            <MetricCard label="Администраторы" value={salary?.data.length ?? 0} detail="с начислениями за период" icon={TrendingUp} tone="green" />
          </div>
          {salary?.bonusDataAvailable === false && <div className="mb-5 rounded-xl border border-amber-700/50 bg-amber-950/25 px-4 py-3 text-sm text-amber-200">Файл с бонусами не был передан: здесь показана только базовая часть выплат по жалобам.</div>}
          {isOwner && salary?.bonusDataAvailable !== false && (
            <div className="mb-5 grid gap-3 md:grid-cols-2">
              {([
                { type: "norm_first", label: "Первым выполнил норму", amount: 100, icon: Award },
                { type: "most_active", label: "Самый активный", amount: 150, icon: Star },
              ] as const).map(({ type, label, amount, icon: Icon }) => {
                const holder = assignedBonuses.find((bonus) => bonus.type === type);
                return (
                  <div key={type} className="rounded-xl border border-slate-800 bg-slate-900/65 p-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white"><Icon size={16} className="text-amber-300" />{label}<span className="ml-auto text-xs text-amber-200">+{formatMoney(amount)}</span></div>
                    {holder ? (
                      <div className="mt-3 flex items-center justify-between gap-3"><span className="truncate text-sm text-slate-300">{holder.admin}</span><button type="button" onClick={() => void removeBonus(holder.id)} className="rounded-lg border border-rose-900/60 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-950/50">Снять бонус</button></div>
                    ) : <p className="mt-3 text-xs text-slate-500">За эту неделю не назначен.</p>}
                  </div>
                );
              })}
            </div>
          )}
          <SectionCard title="Расчёт по администраторам" description="Базовая ставка — 5 ₽ за закрытую жалобу" action={<Badge tone="violet"><CircleDollarSign size={13} />Итого {formatMoney(totals.total)}</Badge>}>
            {!salary?.data.length ? <EmptyState title="Нет начислений за эту неделю" description="После закрытия жалоб начисления появятся в этом списке." icon={Wallet} /> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[840px]">
                  <thead><tr className="border-b border-slate-800 text-left text-[11px] uppercase tracking-wider text-slate-500"><th className="px-3 py-3">Администратор</th><th className="px-3 py-3 text-right">Жалобы</th><th className="px-3 py-3 text-right">База</th><th className="px-3 py-3">Бонусы</th><th className="px-3 py-3 text-right">К выплате</th>{isOwner && salary?.bonusDataAvailable !== false && <th className="px-3 py-3 text-right">Назначить бонус</th>}</tr></thead>
                  <tbody>
                    {salary.data.map((row) => (
                      <tr key={row.admin} className="border-b border-slate-800/70 last:border-0 hover:bg-slate-800/25">
                        <td className="px-3 py-4 font-medium text-white">{row.admin}</td>
                        <td className="px-3 py-4 text-right text-slate-300">{row.complaints}</td>
                        <td className="px-3 py-4 text-right text-slate-300">{formatMoney(row.base)}</td>
                        <td className="px-3 py-4">{row.bonuses.length ? <div className="flex flex-wrap gap-1.5">{row.bonuses.map((bonus) => <Badge key={bonus.id} tone="amber">{bonus.type === "norm_first" ? "Норма" : "Активность"} +{formatMoney(bonus.amount)}</Badge>)}</div> : <span className="text-xs text-slate-600">—</span>}</td>
                        <td className="px-3 py-4 text-right text-base font-bold text-emerald-300">{formatMoney(row.total)}</td>
                        {isOwner && salary?.bonusDataAvailable !== false && <td className="px-3 py-4"><div className="flex justify-end gap-1"><button title="Бонус за первую норму" onClick={() => setPendingBonus({ admin: row.admin, type: "norm_first" })} className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-[10px] font-semibold text-slate-400 hover:border-amber-500/40 hover:text-amber-200">Норма +100</button><button title="Бонус за активность" onClick={() => setPendingBonus({ admin: row.admin, type: "most_active" })} className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-[10px] font-semibold text-slate-400 hover:border-violet-500/40 hover:text-violet-200">Топ +150</button></div></td>}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr className="border-t border-slate-700"><td className="px-3 py-4 font-semibold text-white">Итого</td><td className="px-3 py-4 text-right font-semibold text-white">{totals.complaints}</td><td className="px-3 py-4 text-right font-semibold text-white">{formatMoney(totals.base)}</td><td className="px-3 py-4 text-xs text-slate-500">включены в итог</td><td className="px-3 py-4 text-right text-lg font-bold text-emerald-300">{formatMoney(totals.total)}</td>{isOwner && salary?.bonusDataAvailable !== false && <td />}</tr></tfoot>
                </table>
              </div>
            )}
          </SectionCard>
          <p className="mt-4 flex items-center gap-2 text-xs text-slate-500"><Download size={13} />Расчёт основан на данных журнала жалоб; суммы указаны в рублях.</p>
        </>
      )}
    </div>
  );
}
