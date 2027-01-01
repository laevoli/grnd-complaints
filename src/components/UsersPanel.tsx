"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock3, KeyRound, LockKeyhole, Plus, ShieldCheck, UserCog, UserPlus, Users, X, XCircle } from "lucide-react";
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

type UserItem = {
  id: number;
  username: string;
  role: string;
  isActive: boolean;
  createdBy?: string | null;
  lastLogin?: string | null;
  createdAt: string;
};
type Registration = {
  id: number;
  username: string;
  requestedRole: string;
  createdAt: string;
  status: string;
};

const roleLabel: Record<string, string> = { owner: "Владелец", admin: "Администратор", viewer: "Просмотр" };
const roleTone: Record<string, "violet" | "blue" | "gray"> = { owner: "violet", admin: "blue", viewer: "gray" };

type TabKey = "users" | "requests";

export default function UsersPanel() {
  const [users, setUsers] = useState<UserItem[]>([]);
  const [registrations, setRegistrations] = useState<Registration[] | null>(null);
  const [tab, setTab] = useState<TabKey>("users");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("admin");
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState("");

  async function loadUsers() {
    setLoading(true);
    try {
      const [userResponse, registrationResponse] = await Promise.all([fetch("/api/users"), fetch("/api/registrations")]);
      const [userData, registrationData] = await Promise.all([userResponse.json(), registrationResponse.json()]);
      if (!userResponse.ok) throw new Error(userData.error || "Не удалось загрузить пользователей");
      setUsers(userData);
      setRegistrations(registrationResponse.ok ? registrationData : null);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([fetch("/api/users"), fetch("/api/registrations")])
      .then(async ([userResponse, registrationResponse]) => {
        const [userData, registrationData] = await Promise.all([userResponse.json(), registrationResponse.json()]);
        if (!userResponse.ok) throw new Error(userData.error || "Не удалось загрузить пользователей");
        return { userData: userData as UserItem[], registrationData: registrationResponse.ok ? registrationData as Registration[] : null };
      })
      .then(({ userData, registrationData }) => {
        if (active) {
          setUsers(userData);
          setRegistrations(registrationData);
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

  const activeCount = useMemo(() => users.filter((user) => user.isActive).length, [users]);

  async function createUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await fetch("/api/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password, role }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось создать пользователя");
      setUsername(""); setPassword(""); setRole("admin"); setModalOpen(false);
      await loadUsers();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ошибка создания");
    } finally { setSaving(false); }
  }

  async function updateUser(user: UserItem, update: { role?: string; isActive?: boolean }) {
    const response = await fetch("/api/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: user.id, ...update }) });
    if (response.ok) await loadUsers();
  }

  async function deleteUser(user: UserItem) {
    if (!window.confirm(`Удалить пользователя ${user.username}?`)) return;
    const response = await fetch(`/api/users?id=${user.id}`, { method: "DELETE" });
    if (response.ok) await loadUsers();
  }

  async function resetPassword(user: UserItem) {
    const newPassword = window.prompt(`Введите новый пароль для ${user.username} (минимум 12 символов):`);
    if (newPassword === null) return;
    if (newPassword.length < 12) {
      setError("Новый пароль должен содержать не менее 12 символов.");
      setSuccess("");
      return;
    }

    try {
      const response = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: user.id, newPassword }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось изменить пароль");
      setError("");
      setSuccess(`Пароль пользователя ${user.username} обновлён.`);
    } catch (reason) {
      setSuccess("");
      setError(reason instanceof Error ? reason.message : "Ошибка сброса пароля");
    }
  }

  async function reviewRegistration(registration: Registration, action: "approve" | "reject") {
    const response = await fetch("/api/registrations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: registration.id, action }) });
    const data = await response.json();
    if (!response.ok) setError(data.error || "Не удалось обработать заявку");
    else await loadUsers();
  }

  return (
    <div className="fade-in">
      <PageHeader icon={UserCog} eyebrow="Управление доступом" title="Пользователи" description="Аккаунты, роли и заявки на подключение" actions={<button onClick={() => setModalOpen(true)} className={buttonPrimaryClassName}><Plus size={16} />Создать пользователя</button>} />
      {error && <ErrorNotice message={error} />}
      {success && <div role="status" className="mb-4 rounded-xl border border-emerald-800/60 bg-emerald-950/25 px-4 py-3 text-sm text-emerald-200">{success}</div>}
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <div className="glass-surface rounded-2xl border border-slate-800 bg-slate-900/65 p-4"><div className="flex items-center gap-3"><span className="rounded-xl bg-violet-500/10 p-2.5 text-violet-300"><Users size={18} /></span><div><p className="text-xs text-slate-400">Всего аккаунтов</p><p className="text-xl font-bold text-white">{users.length}</p></div></div></div>
        <div className="glass-surface rounded-2xl border border-slate-800 bg-slate-900/65 p-4"><div className="flex items-center gap-3"><span className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-300"><ShieldCheck size={18} /></span><div><p className="text-xs text-slate-400">Активны</p><p className="text-xl font-bold text-white">{activeCount}</p></div></div></div>
        <div className="glass-surface rounded-2xl border border-slate-800 bg-slate-900/65 p-4"><div className="flex items-center gap-3"><span className="rounded-xl bg-amber-500/10 p-2.5 text-amber-200"><Clock3 size={18} /></span><div><p className="text-xs text-slate-400">Заявки ожидают</p><p className="text-xl font-bold text-white">{registrations === null ? "—" : registrations.length}</p></div></div></div>
      </div>
      <div className="mb-4 flex gap-2 border-b border-slate-800">
        <button onClick={() => setTab("users")} className={`relative px-4 py-3 text-sm font-medium transition ${tab === "users" ? "text-white" : "text-slate-500 hover:text-slate-300"}`}>Аккаунты <span className="ml-1 rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px]">{users.length}</span>{tab === "users" && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-violet-500" />}</button>
        <button onClick={() => setTab("requests")} className={`relative px-4 py-3 text-sm font-medium transition ${tab === "requests" ? "text-white" : "text-slate-500 hover:text-slate-300"}`}>Заявки <span className="ml-1 rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px]">{registrations === null ? "—" : registrations.length}</span>{tab === "requests" && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-violet-500" />}</button>
      </div>
      {loading ? <LoadingState /> : tab === "users" ? (
        <SectionCard title="Аккаунты системы" description="Настройка ролей и доступа к панели">
          {users.length === 0 ? <EmptyState title="Пользователей нет" description="Создайте аккаунт или одобрите заявку на доступ." icon={UserCog} /> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[760px]"><thead><tr className="border-b border-slate-800 text-left text-[11px] uppercase tracking-wider text-slate-500"><th className="px-3 py-3">Пользователь</th><th className="px-3 py-3">Роль</th><th className="px-3 py-3">Создан</th><th className="px-3 py-3">Последний вход</th><th className="px-3 py-3">Статус</th><th className="px-3 py-3 text-right">Действия</th></tr></thead><tbody>{users.map((user) => <tr key={user.id} className="border-b border-slate-800/70 last:border-0 hover:bg-slate-800/25"><td className="px-3 py-4"><div className="flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/10 text-xs font-bold text-violet-200">{user.username.slice(0,2).toUpperCase()}</div><div><p className="font-medium text-white">{user.username}</p><p className="mt-0.5 text-[11px] text-slate-500">{user.createdBy ? `Добавил ${user.createdBy}` : "Основной аккаунт"}</p></div></div></td><td className="px-3 py-4"><select disabled={user.role === "owner"} value={user.role} onChange={(e) => void updateUser(user, { role: e.target.value })} className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200">{["owner","admin","viewer"].map((item) => <option key={item} value={item}>{roleLabel[item]}</option>)}</select></td><td className="px-3 py-4 text-xs text-slate-400">{formatDateTime(user.createdAt, true)}</td><td className="px-3 py-4 text-xs text-slate-400">{formatDateTime(user.lastLogin, true)}</td><td className="px-3 py-4"><Badge tone={user.isActive ? "green" : "red"}>{user.isActive ? "Активен" : "Отключён"}</Badge></td><td className="px-3 py-4"><div className="flex justify-end gap-1"><button disabled={user.role === "owner"} onClick={() => void updateUser(user, { isActive: !user.isActive })} className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-400 hover:text-white disabled:opacity-30">{user.isActive ? "Отключить" : "Включить"}</button><button disabled={user.role === "owner"} onClick={() => void resetPassword(user)} title="Сбросить пароль" aria-label={`Сбросить пароль для ${user.username}`} className="rounded-lg p-2 text-slate-600 hover:bg-blue-950/50 hover:text-blue-300 disabled:opacity-30"><KeyRound size={14} /></button><button disabled={user.role === "owner"} onClick={() => void deleteUser(user)} className="rounded-lg p-2 text-slate-600 hover:bg-rose-950/50 hover:text-rose-300 disabled:opacity-30"><X size={14} /></button></div></td></tr>)}</tbody></table></div>
          )}
        </SectionCard>
      ) : (
        <SectionCard title="Заявки на доступ" description="Проверьте логин и запрошенную роль перед одобрением">
          {registrations === null ? <EmptyState title="Заявки не загружены" description="Не удалось получить список заявок. Проверьте соединение и повторите попытку." icon={UserPlus} /> : registrations.length === 0 ? <EmptyState title="Новых заявок нет" description="Новые запросы на регистрацию появятся здесь." icon={UserPlus} /> : (
            <div className="space-y-3">{registrations.map((registration) => <article key={registration.id} className="glass-surface flex flex-col gap-4 rounded-xl border border-slate-800 bg-slate-950/35 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-center gap-3"><div className="rounded-xl bg-amber-500/10 p-2.5 text-amber-200"><UserPlus size={18} /></div><div><p className="font-semibold text-white">{registration.username}</p><p className="mt-1 text-xs text-slate-500">Заявка от {formatDateTime(registration.createdAt, true)}</p></div></div><div className="flex flex-wrap items-center gap-2"><Badge tone={roleTone[registration.requestedRole] ?? "gray"}>{roleLabel[registration.requestedRole] ?? registration.requestedRole}</Badge><button onClick={() => void reviewRegistration(registration, "reject")} className={buttonSecondaryClassName + " !px-3 !py-2 text-xs"}><XCircle size={14} />Отклонить</button><button onClick={() => void reviewRegistration(registration, "approve")} className={buttonPrimaryClassName + " !px-3 !py-2 text-xs"}><CheckCircle2 size={14} />Одобрить</button></div></article>)}</div>
          )}
        </SectionCard>
      )}
      {modalOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}><form onSubmit={createUser} className="glass-surface w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl"><div className="mb-5 flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-widest text-violet-300">Доступ</p><h3 className="mt-1 text-xl font-bold text-white">Новый аккаунт</h3></div><button type="button" onClick={() => setModalOpen(false)} className="text-slate-500 hover:text-white"><X size={18} /></button></div><div className="space-y-4"><label className="block text-xs font-medium text-slate-400">Логин<input required minLength={3} value={username} onChange={(e) => setUsername(e.target.value)} className={`${inputClassName} mt-1.5`} placeholder="Никнейм пользователя" /></label><label className="block text-xs font-medium text-slate-400">Пароль<input required minLength={12} maxLength={128} autoComplete="new-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputClassName} mt-1.5`} placeholder="Минимум 12 символов" /></label><label className="block text-xs font-medium text-slate-400">Роль<select value={role} onChange={(e) => setRole(e.target.value)} className={`${inputClassName} mt-1.5`}><option value="viewer">Просмотр</option><option value="admin">Администратор</option></select></label></div><div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setModalOpen(false)} className={buttonSecondaryClassName}>Отмена</button><button type="submit" disabled={saving} className={buttonPrimaryClassName}><LockKeyhole size={15} />{saving ? "Создаём…" : "Создать"}</button></div></form></div>}
    </div>
  );
}
