"use client";

import { useEffect, useMemo, useState } from "react";
import { canWriteAccess, useAppAccess } from "@/components/AppAccessContext";
import { ChevronLeft, ChevronRight, FileText, Search, Trash2 } from "lucide-react";
import {
  Badge,
  buttonSecondaryClassName,
  EmptyState,
  ErrorNotice,
  formatDateTime,
  inputClassName,
  LoadingState,
  PageHeader,
  SectionCard,
} from "@/components/ui";

type Complaint = {
  id: number;
  language: string;
  server: string;
  complaintNumber: string;
  reportedBy: string;
  reportedAgainst: string;
  processedBy: string;
  submittedAt: string;
  closedAt: string;
};

function formatDuration(submittedAt: string, closedAt: string) {
  const difference = Date.parse(closedAt) - Date.parse(submittedAt);
  if (!Number.isFinite(difference) || difference < 0) return "—";

  const totalSeconds = Math.floor(difference / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}ч ${minutes}м`;
  if (minutes > 0) return `${minutes}м ${seconds}с`;
  return `${seconds}с`;
}

export default function ComplaintsPanel() {
  const canWrite = canWriteAccess(useAppAccess());
  const [items, setItems] = useState<Complaint[]>([]);
  const [query, setQuery] = useState("");
  const [server, setServer] = useState("all");
  const [processor, setProcessor] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadComplaints() {
    setLoading(true);
    try {
      const response = await fetch("/api/complaints");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось загрузить жалобы");
      setItems(data);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/complaints")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Не удалось загрузить жалобы");
        return data as Complaint[];
      })
      .then((data) => {
        if (active) {
          setItems(data);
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
  }, []);

  const servers = useMemo(() => Array.from(new Set(items.map((item) => item.server))).sort(), [items]);
  const processors = useMemo(() => Array.from(new Set(items.map((item) => item.processedBy))).sort(), [items]);
  const filtered = useMemo(() => items.filter((item) => {
    const searchable = `${item.complaintNumber} ${item.reportedBy} ${item.reportedAgainst} ${item.processedBy}`.toLowerCase();
    return searchable.includes(query.toLowerCase())
      && (server === "all" || item.server === server)
      && (processor === "all" || item.processedBy === processor);
  }), [items, query, server, processor]);
  const pageSize = 25;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visiblePage = Math.min(currentPage, pageCount);
  const pageRows = filtered.slice((visiblePage - 1) * pageSize, visiblePage * pageSize);
  const pageStart = filtered.length ? (visiblePage - 1) * pageSize + 1 : 0;
  const pageEnd = Math.min(visiblePage * pageSize, filtered.length);
  const hasFilters = Boolean(query.trim()) || server !== "all" || processor !== "all";

  async function removeComplaint(item: Complaint) {
    if (!canWrite || !window.confirm(`Удалить жалобу №${item.complaintNumber}?`)) return;
    try {
      const response = await fetch("/api/complaints", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: item.id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось удалить жалобу");
      await loadComplaints();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ошибка удаления");
    }
  }

  return (
    <div className="fade-in">
      <PageHeader icon={FileText} eyebrow="Журнал обращений" title="Список жалоб" description="Все импортированные жалобы и история обработки" actions={<Badge tone="violet"><FileText size={12} />{items.length} записей</Badge>} />
      {error && <ErrorNotice message={error} />}
      <SectionCard
        title="Журнал жалоб"
        description="Поиск по номеру, участнику или администратору"
        action={<Badge tone="blue">Найдено: {filtered.length}</Badge>}
      >
        <div className="filter-toolbar mb-5 grid gap-3 rounded-xl border p-4 sm:grid-cols-2 xl:grid-cols-[minmax(260px,1.6fr)_minmax(150px,.7fr)_minmax(180px,1fr)_auto]">
          <label className="block min-w-0 text-xs font-medium text-slate-600">
            Поиск
            <span className="relative mt-1.5 block">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                value={query}
                onChange={(event) => { setQuery(event.target.value); setCurrentPage(1); }}
                className={`${inputClassName} w-full pl-9`}
                placeholder="Номер, участник или администратор"
                aria-label="Поиск по журналу жалоб"
              />
            </span>
          </label>
          <label className="block min-w-0 text-xs font-medium text-slate-600">
            Сервер
            <select value={server} onChange={(event) => { setServer(event.target.value); setCurrentPage(1); }} className={`${inputClassName} mt-1.5 w-full`}>
              <option value="all">Все серверы</option>
              {servers.map((value) => <option key={value} value={value}>Сервер {value}</option>)}
            </select>
          </label>
          <label className="block min-w-0 text-xs font-medium text-slate-600">
            Обработал
            <select value={processor} onChange={(event) => { setProcessor(event.target.value); setCurrentPage(1); }} className={`${inputClassName} mt-1.5 w-full`} aria-label="Фильтр по обработавшему">
              <option value="all">Все администраторы</option>
              {processors.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <button
            type="button"
            disabled={!hasFilters}
            onClick={() => { setQuery(""); setServer("all"); setProcessor("all"); setCurrentPage(1); }}
            className={`${buttonSecondaryClassName} self-end whitespace-nowrap px-3 py-2 text-xs disabled:opacity-50`}
          >Сбросить</button>
        </div>
        {loading ? <LoadingState /> : filtered.length === 0 ? <EmptyState title="Жалобы не найдены" description={items.length ? "Измените параметры поиска." : "Загрузите первую жалобу, чтобы она появилась в журнале."} icon={FileText} /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1020px]">
              <thead><tr className="border-b border-slate-800 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500"><th className="px-3 py-3">Жалоба</th><th className="px-3 py-3">Участники</th><th className="px-3 py-3">Обработал</th><th className="px-3 py-3">Подана</th><th className="px-3 py-3">Закрыта</th><th className="px-3 py-3">Время</th><th className="px-3 py-3">Сервер</th>{canWrite && <th className="px-3 py-3"><span className="sr-only">Действия</span></th>}</tr></thead>
              <tbody>
                {pageRows.map((item) => (
                  <tr key={item.id} className="border-b border-slate-800/70 last:border-0 hover:bg-slate-800/25">
                    <td className="px-3 py-4"><span className="font-semibold text-white">#{item.complaintNumber}</span><div className="mt-1 text-[11px] text-slate-500">{item.language.toUpperCase()}</div></td>
                    <td className="px-3 py-4"><p className="text-sm text-slate-200">{item.reportedBy}</p><p className="mt-1 text-xs text-slate-500">на {item.reportedAgainst}</p></td>
                    <td className="px-3 py-4"><span className="rounded-lg bg-violet-500/10 px-2.5 py-1.5 text-xs font-medium text-violet-200">{item.processedBy}</span></td>
                    <td className="px-3 py-4 text-xs text-slate-400">{formatDateTime(item.submittedAt)}</td>
                    <td className="px-3 py-4 text-xs text-slate-400">{formatDateTime(item.closedAt)}</td>
                    <td className="px-3 py-4"><Badge tone="blue">{formatDuration(item.submittedAt, item.closedAt)}</Badge></td>
                    <td className="px-3 py-4"><Badge tone="gray">#{item.server}</Badge></td>
                    {canWrite && <td className="px-3 py-4 text-right"><button type="button" title="Удалить запись" aria-label={`Удалить жалобу №${item.complaintNumber}`} onClick={() => void removeComplaint(item)} className="rounded-lg p-2 text-slate-600 transition hover:bg-rose-950/50 hover:text-rose-300"><Trash2 size={15} /></button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4 text-xs text-slate-500">
          <span>Показаны {pageStart}–{pageEnd} из {filtered.length} · всего {items.length}</span>
          <div className="flex items-center gap-2">
            <span>Страница {visiblePage} из {pageCount}</span>
            <button aria-label="Предыдущая страница" disabled={visiblePage <= 1} onClick={() => setCurrentPage(Math.max(1, visiblePage - 1))} className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:bg-slate-800 disabled:opacity-40"><ChevronLeft size={15} /></button>
            <button aria-label="Следующая страница" disabled={visiblePage >= pageCount} onClick={() => setCurrentPage(Math.min(pageCount, visiblePage + 1))} className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:bg-slate-800 disabled:opacity-40"><ChevronRight size={15} /></button>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
