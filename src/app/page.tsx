"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import BackgroundPicker from "@/components/BackgroundPicker";
import StatsPanel from "@/components/StatsPanel";
import AdminsPanel from "@/components/AdminsPanel";
import BulkImportPanel from "@/components/BulkImportPanel";
import ComplaintsPanel from "@/components/ComplaintsPanel";
import AdminWarningsPanel from "@/components/AdminWarningsPanel";
import UsersPanel from "@/components/UsersPanel";
import SalaryPanel from "@/components/SalaryPanel";
import WeeklyReportPanel from "@/components/WeeklyReportPanel";
import SyncAdminsPanel from "@/components/SyncAdminsPanel";
import { AppAccessProvider, canManageAccess, canWriteAccess, type AppAccess, type AppRole } from "@/components/AppAccessContext";
import { Activity, BarChart3, ClipboardList, DollarSign, FileText, LogOut, RefreshCw, Upload, UserCheck, UserCog, Users } from "lucide-react";
import { ErrorNotice, LoadingState } from "@/components/ui";

type Tab = "stats" | "admins" | "sync" | "bulk" | "complaints" | "admin-warnings" | "salary" | "weekly-report" | "users";
type AuthResponse = {
  user: { id: number; username: string; role: AppRole } | null;
  previewMode?: boolean;
  readOnlyMode?: boolean;
  error?: string;
};

const roleLabel: Record<AppRole, string> = {
  owner: "Владелец",
  admin: "Администратор",
  viewer: "Просмотр",
};

const baseAccess: AppAccess = {
  role: null,
  username: "",
  readOnlyMode: true,
  previewMode: false,
  loading: true,
};

export default function HomePage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>("stats");
  const [access, setAccess] = useState<AppAccess>(baseAccess);
  const [authError, setAuthError] = useState("");
  const [logoutLoading, setLogoutLoading] = useState(false);

  const loadAccess = useCallback(async () => {
    try {
      const response = await fetch("/api/auth/me", { cache: "no-store" });
      const data = await response.json() as AuthResponse;
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      if (!response.ok) throw new Error(data.error || "Не удалось проверить права доступа");
      if (!data.user) throw new Error("Сервер не вернул активную учётную запись");
      if (data.user.role !== "owner" && data.user.role !== "admin" && data.user.role !== "viewer") {
        throw new Error("Для аккаунта не назначена поддерживаемая роль. Обратитесь к владельцу системы.");
      }
      setAccess({
        role: data.user.role,
        username: data.user.username,
        readOnlyMode: data.readOnlyMode === true || data.previewMode === true,
        previewMode: data.previewMode === true,
        loading: false,
      });
    } catch (cause) {
      setAuthError(cause instanceof Error ? cause.message : "Не удалось загрузить сессию");
      setAccess((previous) => ({ ...previous, loading: false }));
    }
  }, [router]);

  useEffect(() => {
    let active = true;
    const start = () => {
      if (active) void loadAccess();
    };
    const timer = window.setTimeout(start, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadAccess]);

  const canWrite = canWriteAccess(access);
  const canManage = canManageAccess(access);
  const tabs = useMemo(() => {
    const allTabs: { key: Tab; label: string; icon: React.ReactNode; ownerOnly?: boolean; operatorOnly?: boolean; writeOnly?: boolean }[] = [
      { key: "stats", label: "Статистика", icon: <BarChart3 size={18} /> },
      { key: "admins", label: "Администраторы", icon: <Users size={18} /> },
      { key: "sync", label: "Обновить состав", icon: <RefreshCw size={18} />, ownerOnly: true },
      { key: "bulk", label: "Загрузить ЖБ", icon: <Upload size={18} />, writeOnly: true },
      { key: "complaints", label: "Список ЖБ", icon: <FileText size={18} /> },
      { key: "admin-warnings", label: "Предупреждения админов", icon: <UserCheck size={18} /> },
      { key: "salary", label: "Зарплата", icon: <DollarSign size={18} />, operatorOnly: true },
      { key: "weekly-report", label: "Текстовый отчёт", icon: <ClipboardList size={18} />, operatorOnly: true },
      { key: "users", label: "Пользователи", icon: <UserCog size={18} />, ownerOnly: true },
    ];
    return allTabs.filter((tab) =>
      (!tab.ownerOnly || canManage)
      && (!tab.operatorOnly || access.role === "owner" || access.role === "admin")
      && (!tab.writeOnly || canWrite),
    );
  }, [access.role, canManage, canWrite]);

  const visibleActiveTab = tabs.some((tab) => tab.key === activeTab) ? activeTab : "stats";

  async function handleLogout() {
    setLogoutLoading(true);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Не удалось завершить сессию");
      router.replace("/login");
      router.refresh();
    } catch (cause) {
      setAuthError(cause instanceof Error ? cause.message : "Не удалось выйти из аккаунта");
      setLogoutLoading(false);
    }
  }

  if (access.loading) {
    return <div className="site-shell flex min-h-screen items-center justify-center px-4"><LoadingState label="Проверяем сессию и права доступа…" /></div>;
  }

  if (!access.role) {
    return (
      <div className="site-shell flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-xl glass-surface rounded-2xl border border-slate-800 p-6">
          <h1 className="text-lg font-semibold text-white">Не удалось открыть AdminTrack</h1>
          {authError && <div className="mt-4"><ErrorNotice message={authError} /></div>}
          <p className="text-sm text-slate-400">Проверьте локальный сервер, PostgreSQL и настройки в `.env.local`.</p>
          <button onClick={() => { setAuthError(""); setAccess((previous) => ({ ...previous, loading: true })); void loadAccess(); }} className="site-button site-button--primary mt-5 rounded-xl px-4 py-2.5 text-sm font-semibold text-white">Повторить проверку</button>
        </div>
      </div>
    );
  }

  return (
    <AppAccessProvider value={access}>
      <div className="site-shell min-h-screen">
        <header className="site-header border-b border-white/10">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4">
            <div className="flex items-center gap-3">
              <div className="brand-tile glow-pulse flex h-10 w-10 items-center justify-center rounded-xl">
                <Image src="/grnd-mark.png" alt="" width={40} height={40} priority unoptimized className="brand-mark-image" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-white">Admin<span className="text-cyan-300">Track</span></h1>
                <p className="text-xs text-gray-400">Система учёта жалоб</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <BackgroundPicker />
              <div className="rounded-xl border border-slate-700/70 bg-slate-950/40 px-3 py-2 text-right">
                <p className="max-w-48 truncate text-xs font-semibold text-slate-200">{access.username}</p>
                <p className="text-[10px] text-slate-500">{roleLabel[access.role]}{access.readOnlyMode ? " · только чтение" : ""}</p>
              </div>
              {!access.previewMode && (
                <button
                  onClick={() => void handleLogout()}
                  disabled={logoutLoading}
                  className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-gray-400 transition-all duration-200 hover:bg-red-900/20 hover:text-red-300 disabled:opacity-50"
                >
                  <LogOut size={16} />{logoutLoading ? "Выходим…" : "Выйти"}
                </button>
              )}
            </div>
          </div>
        </header>

        <nav className="site-nav sticky top-0 z-30 border-b" aria-label="Разделы приложения">
          <div className="mx-auto max-w-7xl px-4">
            <div className="flex gap-1 overflow-x-auto py-2">
              {tabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  aria-current={visibleActiveTab === tab.key ? "page" : undefined}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all duration-200 ${
                    visibleActiveTab === tab.key
                      ? "bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-500 text-white shadow-lg shadow-violet-950/40"
                      : "text-slate-400 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  {tab.icon}{tab.label}
                </button>
              ))}
            </div>
          </div>
        </nav>

        <main className="mx-auto max-w-7xl px-4 py-6">
          {authError && <ErrorNotice message={authError} />}
          {access.previewMode && <div role="status" className="mb-5 rounded-xl border border-amber-700/50 bg-amber-950/25 px-4 py-3 text-sm text-amber-200">Просмотр снимка CSV · только чтение. Данные выгрузки не импортированы в PostgreSQL.</div>}
          {!access.previewMode && access.readOnlyMode && <div role="status" className="mb-5 rounded-xl border border-sky-700/50 bg-sky-950/25 px-4 py-3 text-sm text-sky-200"><Activity className="mr-2 inline" size={15} />Режим только для чтения: сохранение, удаление и импорт отключены.</div>}
          {visibleActiveTab === "stats" && <StatsPanel />}
          {visibleActiveTab === "admins" && <AdminsPanel />}
          {visibleActiveTab === "sync" && canManage && <SyncAdminsPanel />}
          {visibleActiveTab === "bulk" && canWrite && <BulkImportPanel />}
          {visibleActiveTab === "complaints" && <ComplaintsPanel />}
          {visibleActiveTab === "admin-warnings" && <AdminWarningsPanel />}
          {visibleActiveTab === "salary" && <SalaryPanel />}
          {visibleActiveTab === "weekly-report" && (access.role === "owner" || access.role === "admin") && <WeeklyReportPanel />}
          {visibleActiveTab === "users" && canManage && <UsersPanel />}
        </main>
      </div>
    </AppAccessProvider>
  );
}
