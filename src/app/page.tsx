"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import StatsPanel from "@/components/StatsPanel";
import AdminsPanel from "@/components/AdminsPanel";
import BulkImportPanel from "@/components/BulkImportPanel";
import ComplaintsPanel from "@/components/ComplaintsPanel";
import WarningsPanel from "@/components/WarningsPanel";
import AdminWarningsPanel from "@/components/AdminWarningsPanel";
import UsersPanel from "@/components/UsersPanel";
import SalaryPanel from "@/components/SalaryPanel";
import SyncAdminsPanel from "@/components/SyncAdminsPanel";
import { BarChart3, Users, Upload, FileText, ShieldAlert, UserCheck, UserCog, LogOut, DollarSign, RefreshCw } from "lucide-react";

type Tab = "stats" | "admins" | "sync" | "bulk" | "complaints" | "warnings" | "admin-warnings" | "salary" | "users";

export default function HomePage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>("stats");
  const [isOwner, setIsOwner] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data) => {
        if (data.user?.role === "owner") setIsOwner(true);
        if (data.previewMode === true) setPreviewMode(true);
      })
      .catch(() => {});
  }, []);

  const allTabs: { key: Tab; label: string; icon: React.ReactNode; ownerOnly?: boolean }[] = [
    { key: "stats", label: "Статистика", icon: <BarChart3 size={18} /> },
    { key: "admins", label: "Администраторы", icon: <Users size={18} /> },
    { key: "sync", label: "Обновить состав", icon: <RefreshCw size={18} />, ownerOnly: true },
    { key: "bulk", label: "Загрузить ЖБ", icon: <Upload size={18} /> },
    { key: "complaints", label: "Список ЖБ", icon: <FileText size={18} /> },
    { key: "warnings", label: "Предупреждения", icon: <ShieldAlert size={18} /> },
    { key: "admin-warnings", label: "Предупреждения админов", icon: <UserCheck size={18} /> },
    { key: "salary", label: "Зарплата", icon: <DollarSign size={18} /> },
    { key: "users", label: "Пользователи", icon: <UserCog size={18} />, ownerOnly: true },
  ];

  const tabs = allTabs.filter((t) => !t.ownerOnly || isOwner);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  return (
    <div className="site-shell min-h-screen">
      <header className="site-header border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="brand-tile w-10 h-10 rounded-xl flex items-center justify-center glow-pulse">
              <Image src="/grnd-mark.png" alt="" width={40} height={40} priority unoptimized className="brand-mark-image" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white tracking-tight">
                Admin<span className="text-cyan-300">Track</span>
              </h1>
              <p className="text-xs text-gray-400">Система учёта жалоб</p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-gray-400 hover:text-red-400 hover:bg-red-900/20 transition-all duration-200"
          >
            <LogOut size={16} />
            Выйти
          </button>
        </div>
      </header>

      <nav className="site-nav border-b sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex gap-1 py-2 overflow-x-auto">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setActiveTab(t.key)}
                className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-all duration-200 whitespace-nowrap ${
                  activeTab === t.key
                    ? "bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-500 text-white shadow-lg shadow-violet-950/40"
                    : "text-slate-400 hover:text-white hover:bg-white/5"
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 py-6">
        {previewMode && <div role="status" className="mb-5 rounded-xl border border-amber-700/50 bg-amber-950/25 px-4 py-3 text-sm text-amber-200">Просмотр снимка CSV · режим только для чтения. Данные из выгрузок не импортированы в PostgreSQL.</div>}
        {activeTab === "stats" && <StatsPanel />}
        {activeTab === "admins" && <AdminsPanel />}
        {activeTab === "sync" && isOwner && <SyncAdminsPanel />}
        {activeTab === "bulk" && <BulkImportPanel />}
        {activeTab === "complaints" && <ComplaintsPanel />}
        {activeTab === "warnings" && <WarningsPanel />}
        {activeTab === "admin-warnings" && <AdminWarningsPanel />}
        {activeTab === "salary" && <SalaryPanel />}
        {activeTab === "users" && isOwner && <UsersPanel />}
      </main>
    </div>
  );
}