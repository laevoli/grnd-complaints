"use client";

import { useEffect, useMemo, useState } from "react";
import { canWriteAccess, useAppAccess } from "@/components/AppAccessContext";
import { AlertTriangle, CalendarDays, FileWarning, Plus, Search, ShieldAlert, Trash2, UserRound } from "lucide-react";
import {
  Badge,
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  EmptyState,
  ErrorNotice,
  formatDateTime,
  inputClassName,
  LoadingState,
  PageHeader,
  SectionCard,
} from "@/components/ui";

type WarningItem = {
  id: number;
  type?: string;
  playerName: string;
  reason: string;
  complaintNumber?: string | null;
  issuedBy: string;
  createdAt: string;
};

export default function WarningsPanel({ adminMode = false }: { adminMode?: boolean }) {
  const canWrite = canWriteAccess(useAppAccess());
  const [items, setItems] = useState<WarningItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [complaintNumber, setComplaintNumber] = useState("");
  const [saving, setSaving] = useState(false);
  const endpoint = adminMode ? "/api/admin-warnings" : "/api/warnings";
  const title = adminMode ? "Предупреждения администраторов" : "Предупреждения";

  async function loadWarnings() {
    setLoading(true);
    try {
      const response = await fetch(endpoint);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось загрузить предупреждения");
      setItems(data);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch(endpoint)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Не удалось загрузить предупреждения");
        return data as WarningItem[];
      })
      .then((data) => {
        if (active) {
          setItems(data);
          setError("");
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Ошибка загрузки");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [endpoint]);

  const filtered = useMemo(() => items.filter((item) => `${item.playerName} ${item.reason} ${item.issuedBy} ${item.complaintNumber ?? ""}`.toLowerCase().includes(query.toLowerCase())), [items, query]);

  async function submitWarning(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerName: name, reason, complaintNumber: complaintNumber || null }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось сохранить предупреждение");
      setName(""); setReason(""); setComplaintNumber(""); setFormOpen(false);
      await loadWarnings();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка сохранения");
    } finally {
      setSaving(false);
    }
  }

  async function removeWarning(item: WarningItem) {
    if (!canWrite || !window.confirm(`Удалить предупреждение для ${item.playerName}?`)) return;
    try {
      const response = await fetch(`${endpoint}?id=${item.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось удалить предупреждение");
      await loadWarnings();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка удаления");
    }
  }

  return (
    <div className="fade-in">
      <PageHeader
        icon={adminMode ? ShieldAlert : AlertTriangle}
        eyebrow={adminMode ? "Контроль качества" : "Дисциплинарный журнал"}
        title={title}
        description={adminMode ? "История замечаний по работе администраторов" : "Учёт предупреждений, выданных игрокам"}
        actions={canWrite ? <button type="button" onClick={() => setFormOpen((value) => !value)} className={buttonPrimaryClassName}><Plus size={16} />{formOpen ? "Скрыть форму" : "Добавить предупреждение"}</button> : undefined}
      />
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <div className="glass-surface rounded-2xl border border-slate-800 bg-slate-900/65 p-4"><div className="flex items-center gap-3"><span className="rounded-xl bg-amber-500/10 p-2.5 text-amber-200"><AlertTriangle size={18} /></span><div><p className="text-xs text-slate-400">Всего записей</p><p className="text-xl font-bold text-white">{items.length}</p></div></div></div>
        <div className="glass-surface rounded-2xl border border-slate-800 bg-slate-900/65 p-4"><div className="flex items-center gap-3"><span className="rounded-xl bg-rose-500/10 p-2.5 text-rose-200"><ShieldAlert size={18} /></span><div><p className="text-xs text-slate-400">Связано с жалобой</p><p className="text-xl font-bold text-white">{items.filter((item) => Boolean(item.complaintNumber)).length}</p></div></div></div>
        <div className="glass-surface rounded-2xl border border-slate-800 bg-slate-900/65 p-4"><div className="flex items-center gap-3"><span className="rounded-xl bg-sky-500/10 p-2.5 text-sky-200"><UserRound size={18} /></span><div><p className="text-xs text-slate-400">Участников</p><p className="text-xl font-bold text-white">{new Set(items.map((item) => item.playerName)).size}</p></div></div></div>
      </div>
      {error && <ErrorNotice message={error} />}
      {canWrite && formOpen && (
        <SectionCard title="Новое предупреждение" description={adminMode ? "Зафиксируйте замечание по работе администратора" : "Заполните данные о нарушении"} className="mb-5">
          <form onSubmit={submitWarning} className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <label className="text-xs font-medium text-slate-400">{adminMode ? "Администратор" : "Игрок"}<input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className={`${inputClassName} mt-1.5`} placeholder="Никнейм" /></label>
            <label className="text-xs font-medium text-slate-400">Причина<input required maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} className={`${inputClassName} mt-1.5`} placeholder="Кратко опишите причину" /></label>
            <label className="text-xs font-medium text-slate-400">Номер жалобы<input maxLength={64} value={complaintNumber} onChange={(e) => setComplaintNumber(e.target.value)} className={`${inputClassName} mt-1.5`} placeholder="Необязательно" /></label>
            <div className="flex justify-end gap-2 md:col-span-2 xl:col-span-4"><button type="button" onClick={() => setFormOpen(false)} className={buttonSecondaryClassName}>Отмена</button><button type="submit" disabled={saving} className={buttonPrimaryClassName}>{saving ? "Сохраняем…" : "Сохранить"}</button></div>
          </form>
        </SectionCard>
      )}
      <SectionCard title="Журнал предупреждений" description={`${filtered.length} записей`} action={<label className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" /><input value={query} onChange={(e) => setQuery(e.target.value)} className={`${inputClassName} w-56 !py-2 pl-9`} placeholder="Поиск по журналу…" /></label>}>
        {loading ? <LoadingState /> : filtered.length === 0 ? <EmptyState title="Записей пока нет" description="Здесь будут отображаться добавленные предупреждения." icon={FileWarning} /> : (
          <div className="space-y-3">
            {filtered.map((item) => (
              <article key={item.id} className="glass-surface flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-950/35 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3"><div className="mt-0.5 rounded-xl bg-amber-500/10 p-2.5 text-amber-200"><AlertTriangle size={17} /></div><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-white">{item.playerName}</h3>{item.complaintNumber && <Badge tone="violet">ЖБ #{item.complaintNumber}</Badge>}</div><p className="mt-1 text-sm text-slate-400">{item.reason}</p><p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-600"><CalendarDays size={12} />{formatDateTime(item.createdAt)}<span className="mx-1">·</span>выдал {item.issuedBy}</p></div></div>
                {canWrite && <button type="button" title="Удалить запись" aria-label={`Удалить предупреждение для ${item.playerName}`} onClick={() => void removeWarning(item)} className="self-end rounded-lg p-2 text-slate-600 hover:bg-rose-950/50 hover:text-rose-300 sm:self-center"><Trash2 size={15} /></button>}
              </article>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
