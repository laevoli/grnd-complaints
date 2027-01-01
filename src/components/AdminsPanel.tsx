"use client";

import { useEffect, useMemo, useState } from "react";
import { canWriteAccess, useAppAccess } from "@/components/AppAccessContext";
import { safeHttpsUrl } from "@/lib/input-validation";
import { getAdminLevelPalette } from "@/lib/admin-level-palette";
import { BookOpenCheck, CalendarDays, Check, Pencil, Plane, Plus, Search, ShieldCheck, Star, Trash2, Users, X } from "lucide-react";
import {
  Badge,
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  EmptyState,
  ErrorNotice,
  formatDateTime,
  initials,
  inputClassName,
  LoadingState,
  PageHeader,
  SectionCard,
} from "@/components/ui";

type Admin = {
  id: number;
  username: string;
  level: number;
  photoUrl?: string | null;
  discordTag?: string | null;
  onVacation: boolean;
  vacationStart?: string | null;
  vacationEnd?: string | null;
  instructionPassed: boolean;
};

type AdminForm = Omit<Admin, "id">;
const blankForm: AdminForm = { username: "", level: 1, photoUrl: "", discordTag: "", onVacation: false, vacationStart: "", vacationEnd: "", instructionPassed: false };

function formatDiscordLabel(discordTag?: string | null) {
  const tag = discordTag?.trim();
  if (!tag) return "";
  if (/^\d{17,20}$/.test(tag)) return `ID ${tag}`;
  return tag.startsWith("@") ? tag : `@${tag}`;
}

function safePhotoUrl(value?: string | null) {
  const validated = safeHttpsUrl(value, 2048);
  return validated || null;
}

function AdminAvatar({ admin }: { admin: Admin }) {
  const photoUrl = safePhotoUrl(admin.photoUrl);
  const palette = getAdminLevelPalette(admin.level);
  return photoUrl
    ? <div role="img" aria-label={`Фото ${admin.username}`} className={`h-12 w-12 shrink-0 rounded-lg border-2 ${palette.border} bg-cover bg-center`} style={{ backgroundImage: `url(${JSON.stringify(photoUrl)})` }} />
    : <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${palette.avatar}`}>{initials(admin.username)}</div>;
}

export default function AdminsPanel() {
  const canWrite = canWriteAccess(useAppAccess());
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Admin | null>(null);
  const [form, setForm] = useState<AdminForm>(blankForm);
  const [saving, setSaving] = useState(false);

  async function loadAdmins() {
    setLoading(true);
    try {
      const response = await fetch("/api/admins");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось загрузить администраторов");
      setAdmins(data);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/admins")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Не удалось загрузить администраторов");
        return data as Admin[];
      })
      .then((data) => {
        if (active) {
          setAdmins(data);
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

  const filteredAdmins = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return admins;
    return admins.filter((admin) =>
      admin.username.toLowerCase().includes(normalizedQuery)
      || (admin.discordTag ?? "").toLowerCase().includes(normalizedQuery),
    );
  }, [admins, query]);

  function openCreate() {
    setEditing(null);
    setForm(blankForm);
    setModalOpen(true);
  }

  function openEdit(admin: Admin) {
    setEditing(admin);
    setForm({
      username: admin.username,
      level: admin.level,
      photoUrl: admin.photoUrl ?? "",
      discordTag: admin.discordTag ?? "",
      onVacation: admin.onVacation,
      vacationStart: admin.vacationStart ?? "",
      vacationEnd: admin.vacationEnd ?? "",
      instructionPassed: admin.instructionPassed,
    });
    setModalOpen(true);
  }

  async function saveAdmin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await fetch(editing ? `/api/admins/${editing.id}` : "/api/admins", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось сохранить администратора");
      setModalOpen(false);
      await loadAdmins();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ошибка сохранения");
    } finally {
      setSaving(false);
    }
  }

  async function updateAdmin(admin: Admin, patch: Partial<Admin>) {
    try {
      const response = await fetch(`/api/admins/${admin.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...admin, ...patch }),
      });
      if (!response.ok) throw new Error("Не удалось обновить карточку");
      await loadAdmins();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ошибка обновления");
    }
  }

  async function removeAdmin(admin: Admin) {
    if (!window.confirm(`Удалить администратора ${admin.username}? Исторические жалобы останутся в базе.`)) return;
    try {
      const response = await fetch(`/api/admins/${admin.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось удалить администратора");
      await loadAdmins();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ошибка удаления");
    }
  }

  return (
    <div className="fade-in">
      <PageHeader
        icon={Users}
        eyebrow="Состав команды"
        title="Администраторы"
        description="Уровни, статусы и данные сотрудников"
        actions={canWrite ? <button onClick={openCreate} className={buttonPrimaryClassName}><Plus size={16} />Добавить администратора</button> : undefined}
      />
      {error && <ErrorNotice message={error} />}
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <div className="glass-surface rounded-2xl border border-slate-800 bg-slate-900/65 p-4"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-300"><Users size={19} /></span><div><p className="text-xs text-slate-400">Всего в составе</p><p className="text-xl font-bold text-white">{admins.length}</p></div></div></div>
        <div className="glass-surface rounded-2xl border border-slate-800 bg-slate-900/65 p-4"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-300"><ShieldCheck size={19} /></span><div><p className="text-xs text-slate-400">Инструктаж пройден</p><p className="text-xl font-bold text-white">{admins.filter((a) => a.instructionPassed).length}</p></div></div></div>
        <div className="glass-surface rounded-2xl border border-slate-800 bg-slate-900/65 p-4"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-200"><Plane size={19} /></span><div><p className="text-xs text-slate-400">В отпуске</p><p className="text-xl font-bold text-white">{admins.filter((a) => a.onVacation).length}</p></div></div></div>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <label className="relative block w-full sm:max-w-md">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className={`${inputClassName} w-full pl-9`}
            placeholder="Поиск по никнейму или Discord…"
            aria-label="Поиск администратора"
          />
        </label>
        <span className="text-xs text-slate-500">Найдено: {filteredAdmins.length} из {admins.length}</span>
      </div>

      {loading ? <LoadingState /> : admins.length === 0 ? (
        <EmptyState title="Список пока пуст" description="Добавьте первого администратора, чтобы начать вести статистику." icon={Users} />
      ) : filteredAdmins.length === 0 ? (
        <EmptyState title="Администраторы не найдены" description="Измените запрос или очистите поле поиска." icon={Search} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredAdmins.map((admin) => {
            const palette = getAdminLevelPalette(admin.level);
            return (
            <SectionCard key={admin.id} className="relative overflow-hidden" bodyClassName="p-4">
              <div className={`absolute inset-x-0 top-0 h-1 ${palette.accent}`} />
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <AdminAvatar admin={admin} />
                  <div className="min-w-0">
                    <h3 className="truncate font-semibold text-white">{admin.username}</h3>
                    <p className="mt-1"><span className={`level-pill border px-2 py-0.5 text-[10px] font-semibold ${palette.badge}`}>Уровень {admin.level}</span></p>
                    {admin.discordTag?.trim() && <p className="mt-1 truncate text-[11px] text-indigo-300">Discord: {formatDiscordLabel(admin.discordTag)}</p>}
                  </div>
                </div>
                {canWrite && <div className="flex gap-1">
                  <button type="button" title="Редактировать" aria-label={`Редактировать ${admin.username}`} className="h-8 w-8 rounded-lg text-slate-500 hover:bg-slate-800 hover:text-white" onClick={() => openEdit(admin)}><Pencil size={15} className="mx-auto" /></button>
                  <button type="button" title="Удалить" aria-label={`Удалить ${admin.username}`} className="h-8 w-8 rounded-lg text-slate-500 hover:bg-rose-950/60 hover:text-rose-300" onClick={() => void removeAdmin(admin)}><Trash2 size={15} className="mx-auto" /></button>
                </div>}
              </div>
              <div className={`mt-3 flex items-center gap-1 ${palette.star}`}>{Array.from({ length: admin.level === 6 ? 6 : 5 }, (_, i) => <Star key={i} size={13} fill={i < admin.level ? "currentColor" : "none"} className={i < admin.level ? "" : "text-slate-300"} />)}<span className="ml-1 text-[11px] text-slate-500">{admin.level}/{admin.level === 6 ? 6 : 5}</span></div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Badge tone={admin.onVacation ? "amber" : "green"}>{admin.onVacation ? <><Plane size={12} />Отпуск</> : "На смене"}</Badge>
                <Badge tone={admin.instructionPassed ? "blue" : "gray"}>{admin.instructionPassed ? <><Check size={12} />Инструктаж пройден</> : <><BookOpenCheck size={12} />Инструктаж</>}</Badge>
              </div>
              {admin.onVacation && <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500"><CalendarDays size={13} />{formatDateTime(admin.vacationStart, true)} — {formatDateTime(admin.vacationEnd, true)}</div>}
              {canWrite && <div className="mt-4 flex gap-2 border-t border-slate-800 pt-3">
                <button type="button" className={buttonSecondaryClassName + " flex-1 !px-2 !py-2 text-xs"} onClick={() => void updateAdmin(admin, { onVacation: !admin.onVacation })}><Plane size={14} />{admin.onVacation ? "Снять отпуск" : "В отпуск"}</button>
                <button type="button" className={buttonSecondaryClassName + " flex-1 !px-2 !py-2 text-xs"} onClick={() => void updateAdmin(admin, { instructionPassed: !admin.instructionPassed })}><BookOpenCheck size={14} />Инструктаж</button>
              </div>}
            </SectionCard>
            );
          })}
        </div>
      )}

      {canWrite && modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}>
          <form onSubmit={saveAdmin} className="glass-surface w-full max-w-xl rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-widest text-violet-300">Команда</p><h3 className="mt-1 text-xl font-bold text-white">{editing ? "Редактировать администратора" : "Новый администратор"}</h3></div><button type="button" onClick={() => setModalOpen(false)} className="text-slate-500 hover:text-white"><X size={19} /></button></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-400">Никнейм<input required maxLength={64} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className={`${inputClassName} mt-1.5`} placeholder="Derek_Gold" /></label>
              <label className="text-xs font-medium text-slate-400">Уровень<select value={form.level} onChange={(e) => setForm({ ...form, level: Number(e.target.value) })} className={`${inputClassName} mt-1.5`}>{[1,2,3,4,5,6].map((level) => <option key={level} value={level}>Уровень {level}</option>)}</select></label>
              <label className="text-xs font-medium text-slate-400">Discord Tag / ID<input maxLength={64} value={form.discordTag ?? ""} onChange={(e) => setForm({ ...form, discordTag: e.target.value })} className={`${inputClassName} mt-1.5`} placeholder="@tag или Discord ID" /></label>
              <label className="text-xs font-medium text-slate-400 sm:col-span-2">Фото URL<input type="url" maxLength={2048} value={form.photoUrl ?? ""} onChange={(e) => setForm({ ...form, photoUrl: e.target.value })} className={`${inputClassName} mt-1.5`} placeholder="https://..." /></label>
              <label className="text-xs font-medium text-slate-400">Начало отпуска<input type="date" value={form.vacationStart ?? ""} onChange={(e) => setForm({ ...form, vacationStart: e.target.value })} className={`${inputClassName} mt-1.5`} /></label>
              <label className="text-xs font-medium text-slate-400">Конец отпуска<input type="date" value={form.vacationEnd ?? ""} onChange={(e) => setForm({ ...form, vacationEnd: e.target.value })} className={`${inputClassName} mt-1.5`} /></label>
            </div>
            <div className="mt-5 flex flex-wrap gap-4 text-sm text-slate-300"><label className="flex items-center gap-2"><input type="checkbox" checked={form.onVacation} onChange={(e) => setForm({ ...form, onVacation: e.target.checked })} className="accent-violet-500" />В отпуске</label><label className="flex items-center gap-2"><input type="checkbox" checked={form.instructionPassed} onChange={(e) => setForm({ ...form, instructionPassed: e.target.checked })} className="accent-violet-500" />Инструктаж пройден</label></div>
            <div className="mt-6 flex justify-end gap-2"><button type="button" className={buttonSecondaryClassName} onClick={() => setModalOpen(false)}>Отмена</button><button type="submit" className={buttonPrimaryClassName} disabled={saving}>{saving ? "Сохраняем…" : "Сохранить"}</button></div>
          </form>
        </div>
      )}
    </div>
  );
}
