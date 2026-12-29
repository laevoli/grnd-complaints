"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Lock, User, LogIn, AlertCircle } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Ошибка входа");
      router.push("/");
      router.refresh();
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="site-shell min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Логотип */}
        <div className="text-center mb-8">
          <div className="brand-tile inline-flex items-center justify-center w-16 h-16 rounded-2xl shadow-2xl mb-4 glow-pulse">
            <Image src="/grnd-mark.png" alt="" width={64} height={64} priority unoptimized className="brand-mark-image" />
          </div>
          <h1 className="text-3xl font-bold text-white mb-1">
            Admin<span className="text-cyan-300">Track</span>
          </h1>
          <p className="text-sm text-gray-400">Вход в панель администратора</p>
        </div>

        {/* Форма */}
        <form
          onSubmit={handleSubmit}
          className="glass-surface bg-gray-900/80 backdrop-blur border border-gray-800 rounded-2xl p-8 shadow-2xl space-y-5"
        >
          <div>
            <label htmlFor="login-username" className="text-xs text-gray-400 mb-2 block uppercase tracking-wide font-semibold">
              Логин
            </label>
            <div className="relative">
              <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
              <input
                id="login-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ваш логин"
                autoComplete="username"
                maxLength={64}
                required
                autoFocus
                className="w-full bg-gray-800/80 border border-gray-700 rounded-lg pl-10 pr-4 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-password" className="text-xs text-gray-400 mb-2 block uppercase tracking-wide font-semibold">
              Пароль
            </label>
            <div className="relative">
              <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
              <input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Пароль"
                autoComplete="current-password"
                maxLength={128}
                required
                className="w-full bg-gray-800/80 border border-gray-700 rounded-lg pl-10 pr-4 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20"
              />
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 bg-red-950/40 border border-red-800/50 rounded-lg px-3 py-2.5">
              <AlertCircle size={16} className="text-red-400 flex-shrink-0 mt-0.5" />
              <p className="text-sm text-red-300">{error}</p>
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !username || !password}
            className="site-button site-button--primary w-full flex items-center justify-center gap-2 bg-gradient-to-r from-purple-600 to-violet-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold py-2.5 rounded-lg shadow-lg shadow-purple-900/40 transition-all"
          >
            {loading ? (
              <>Входим...</>
            ) : (
              <>
                <LogIn size={16} />
                Войти
              </>
            )}
          </button>

          <p className="text-center text-sm text-gray-400 pt-2">
            Нет аккаунта?{" "}
            <a href="/register" className="text-purple-400 hover:text-purple-300 transition">
              Подать заявку
            </a>
          </p>
        </form>
      </div>
    </div>
  );
}