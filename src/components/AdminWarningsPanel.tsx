"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import {
  Badge,
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  EmptyState,
  ErrorNotice,
  formatDateTime,
  inputClassName,
  LoadingState,
  MetricCard,
  PageHeader,
  SectionCard,
  selectClassName,
} from "@/components/ui";

type AdminWarning = {
  id: number;
  playerName: string;
  reason: string;
  complaintNumber: string | null;
  issuedBy: string;
  createdAt: string;
};

type AdminOption = {
  id: number;
  username: string;
  level: number;
};

type WarningGroup = {
  playerName: string;
  items: AdminWarning[];
};

const WARNINGS_ENDPOINT = "/api/admin-warnings";
const ADMINS_ENDPOINT = "/api/admins";

async function readResponse<T>(response: Response, fallback: string): Promise<T> {
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const apiError =
      typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : fallback;
    throw new Error(apiError);
  }
  return payload as T;
}

async function fetchPanelData() {
  const [warningsResponse, adminsResponse] = await Promise.all([
    fetch(WARNINGS_ENDPOINT),
    fetch(ADMINS_ENDPOINT),
  ]);
  const [warningData, adminData] = await Promise.all([
    readResponse<AdminWarning[]>(warningsResponse, "Не удалось загрузить предупреждения"),
    readResponse<AdminOption[]>(adminsResponse, "Не удалось загрузить список администраторов"),
  ]);

  if (!Array.isArray(warningData) || !Array.isArray(adminData)) {
    throw new Error("Сервер вернул данные в неожиданном формате");
  }
  return { warnings: warningData, admins: adminData };
}

function errorMessage(cause: unknown, fallback: string) {
  return cause instanceof Error ? cause.message : fallback;
}

function warningCountLabel(count: number) {
  const lastTwoDigits = count % 100;
  const lastDigit = count % 10;
  if (lastTwoDigits >= 11 && lastTwoDigits <= 14) return "предупреждений";
  if (lastDigit === 1) return "предупреждение";
  if (lastDigit >= 2 && lastDigit <= 4) return "предупреждения";
  return "предупреждений";
}

function adminCountLabel(count: number) {
  const lastTwoDigits = count % 100;
  const lastDigit = count % 10;
  if (lastTwoDigits >= 11 && lastTwoDigits <= 14) return "администраторов";
  if (lastDigit === 1) return "администратор";
  if (lastDigit >= 2 && lastDigit <= 4) return "администратора";
  return "администраторов";
}

function warningCountTone(count: number): "blue" | "amber" | "red" {
  if (count >= 4) return "red";
  if (count >= 3) return "amber";
  return "blue";
}

export default function AdminWarningsPanel() {
  const [warnings, setWarnings] = useState<AdminWarning[]>([]);
  const [admins, setAdmins] = useState<AdminOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [expandedPlayers, setExpandedPlayers] = useState<Set<string>>(new Set());

  const [playerName, setPlayerName] = useState("");
  const [reason, setReason] = useState("");
  const [complaintNumber, setComplaintNumber] = useState("");
  const [issuedBy, setIssuedBy] = useState("");
  const [customIssuer, setCustomIssuer] = useState("");
  const [useCustomIssuer, setUseCustomIssuer] = useState(false);

  const loadData = useCallback(async () => {
    setRefreshing(true);
    setError("");

    try {
      const data = await fetchPanelData();
      setWarnings(data.warnings);
      setAdmins(data.admins);
    } catch (cause) {
      setError(errorMessage(cause, "Не удалось загрузить данные"));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const loadInitialData = async () => {
      try {
        const data = await fetchPanelData();
        if (active) {
          setWarnings(data.warnings);
          setAdmins(data.admins);
        }
      } catch (cause) {
        if (active) setError(errorMessage(cause, "Не удалось загрузить данные"));
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadInitialData();
    return () => {
      active = false;
    };
  }, []);

  const groupedWarnings = useMemo(() => {
    const groups = new Map<string, AdminWarning[]>();
    for (const warning of warnings) {
      const items = groups.get(warning.playerName) ?? [];
      items.push(warning);
      groups.set(warning.playerName, items);
    }

    const normalizedQuery = query.trim().toLocaleLowerCase("ru-RU");
    return Array.from(groups, ([name, items]): WarningGroup => ({
      playerName: name,
      items: [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    }))
      .filter((group) => {
        if (!normalizedQuery) return true;
        return [
          group.playerName,
          ...group.items.flatMap((item) => [item.reason, item.issuedBy, item.complaintNumber ?? ""]),
        ].some((value) => value.toLocaleLowerCase("ru-RU").includes(normalizedQuery));
      })
      .sort((a, b) => b.items.length - a.items.length || a.playerName.localeCompare(b.playerName, "ru-RU"));
  }, [warnings, query]);

  const totalLinkedComplaints = warnings.filter((warning) => Boolean(warning.complaintNumber)).length;
  const finalIssuer = useCustomIssuer ? customIssuer.trim() : issuedBy.trim();
  const canSave = Boolean(playerName.trim() && reason.trim() && finalIssuer);

  const toggleExpand = (name: string) => {
    setExpandedPlayers((previous) => {
      const next = new Set(previous);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;

    setSaving(true);
    setError("");
    try {
      const response = await fetch(WARNINGS_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerName: playerName.trim(),
          reason: reason.trim(),
          complaintNumber: complaintNumber.trim() || null,
          issuedBy: finalIssuer,
        }),
      });
      await readResponse<AdminWarning>(response, "Не удалось сохранить предупреждение");
      setPlayerName("");
      setReason("");
      setComplaintNumber("");
      setIssuedBy("");
      setCustomIssuer("");
      setUseCustomIssuer(false);
      setShowForm(false);
      await loadData();
    } catch (cause) {
      setError(errorMessage(cause, "Не удалось сохранить предупреждение"));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(warning: AdminWarning) {
    if (!window.confirm(`Удалить предупреждение для ${warning.playerName}?`)) return;

    setDeletingId(warning.id);
    setError("");
    try {
      const response = await fetch(`${WARNINGS_ENDPOINT}?id=${warning.id}`, { method: "DELETE" });
      await readResponse<{ success: boolean }>(response, "Не удалось удалить предупреждение");
      await loadData();
    } catch (cause) {
      setError(errorMessage(cause, "Не удалось удалить предупреждение"));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="fade-in">
      <PageHeader
        icon={UserCheck}
        eyebrow="Контроль качества"
        title="Предупреждения администраторов"
        description="История замечаний по работе администраторов с привязкой к жалобам"
        actions={(
          <>
            <button type="button" onClick={() => setShowForm((open) => !open)} className={buttonPrimaryClassName}>
              {showForm ? <X size={16} /> : <Plus size={16} />}
              {showForm ? "Скрыть форму" : "Добавить предупреждение"}
            </button>
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={refreshing || loading}
              className={buttonSecondaryClassName}
              aria-label="Обновить предупреждения"
              title="Обновить"
            >
              <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
            </button>
          </>
        )}
      />

      {error && <ErrorNotice message={error} />}

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <MetricCard label="Всего предупреждений" value={warnings.length} icon={ShieldAlert} tone="violet" />
        <MetricCard label="Связано с жалобой" value={totalLinkedComplaints} icon={ExternalLink} tone="blue" />
        <MetricCard label="Администраторов с замечаниями" value={new Set(warnings.map((warning) => warning.playerName)).size} icon={UserCheck} tone="amber" />
      </div>

      {showForm && (
        <SectionCard
          title="Новое предупреждение администратору"
          description="Укажите администратора, причину и кто выдал замечание"
          className="mb-5"
        >
          <form onSubmit={handleAdd} className="grid gap-4 md:grid-cols-2">
            <label className="text-xs font-medium text-slate-400">
              Ник администратора *
              <input
                required
                value={playerName}
                onChange={(event) => setPlayerName(event.target.value)}
                className={`${inputClassName} mt-1.5`}
                placeholder="Admin_Name"
              />
            </label>
            <div>
              <label
                htmlFor={useCustomIssuer ? "admin-warning-custom-issuer" : "admin-warning-issued-by"}
                className="text-xs font-medium text-slate-400"
              >
                Кто выдал *
              </label>
              {!useCustomIssuer ? (
                <select
                  id="admin-warning-issued-by"
                  required
                  value={issuedBy}
                  onChange={(event) => {
                    if (event.target.value === "__custom__") {
                      setUseCustomIssuer(true);
                      setIssuedBy("");
                    } else {
                      setIssuedBy(event.target.value);
                    }
                  }}
                  className={`${selectClassName} mt-1.5`}
                >
                  <option value="">Выберите администратора…</option>
                  {admins.map((admin) => (
                    <option key={admin.id} value={admin.username}>
                      {admin.username} (ур. {admin.level})
                    </option>
                  ))}
                  <option value="__custom__">Ввести вручную…</option>
                </select>
              ) : (
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="admin-warning-custom-issuer"
                    required
                    autoFocus
                    value={customIssuer}
                    onChange={(event) => setCustomIssuer(event.target.value)}
                    className={`${inputClassName} flex-1`}
                    placeholder="Ник администратора"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setUseCustomIssuer(false);
                      setCustomIssuer("");
                    }}
                    className={buttonSecondaryClassName}
                  >
                    Список
                  </button>
                </div>
              )}
            </div>
            <label className="text-xs font-medium text-slate-400 md:col-span-2">
              Причина *
              <textarea
                required
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                className={`${inputClassName} mt-1.5 min-h-24 resize-y`}
                placeholder="За что выдано предупреждение…"
                rows={3}
              />
            </label>
            <label className="text-xs font-medium text-slate-400 md:col-span-2">
              Номер жалобы (необязательно)
              <input
                value={complaintNumber}
                onChange={(event) => setComplaintNumber(event.target.value)}
                className={`${inputClassName} mt-1.5`}
                placeholder="Например, 4121028"
              />
            </label>
            <div className="flex justify-end gap-2 border-t border-slate-800 pt-4 md:col-span-2">
              <button type="button" onClick={() => setShowForm(false)} className={buttonSecondaryClassName}>
                Отмена
              </button>
              <button type="submit" disabled={saving || !canSave} className={buttonPrimaryClassName}>
                {saving ? "Сохраняем…" : "Сохранить предупреждение"}
              </button>
            </div>
          </form>
        </SectionCard>
      )}

      <SectionCard
        title="Предупреждения по администраторам"
        description={`${groupedWarnings.length} ${adminCountLabel(groupedWarnings.length)}`}
        action={(
          <label className="relative block w-full sm:w-64">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className={`${inputClassName} !py-2 pl-9`}
              placeholder="Поиск по журналу…"
              aria-label="Поиск по предупреждениям"
            />
          </label>
        )}
      >
        {loading ? (
          <LoadingState />
        ) : groupedWarnings.length === 0 ? (
          <EmptyState
            title={query ? "Ничего не найдено" : "Предупреждений пока нет"}
            description={query ? "Измените поисковый запрос и попробуйте ещё раз." : "Добавленные замечания будут сгруппированы по администраторам."}
            icon={UserCheck}
          />
        ) : (
          <div className="space-y-3">
            {groupedWarnings.map((group, index) => {
              const expanded = expandedPlayers.has(group.playerName);
              const latestWarning = group.items[0];
              const groupId = `admin-warning-group-${index}`;

              return (
                <div key={group.playerName} className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/25">
                  <button
                    type="button"
                    onClick={() => toggleExpand(group.playerName)}
                    aria-expanded={expanded}
                    aria-controls={expanded ? groupId : undefined}
                    className="flex w-full items-center gap-3 p-4 text-left transition hover:bg-slate-800/35"
                  >
                    <span className="shrink-0 text-slate-500" aria-hidden="true">
                      {expanded ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-white">{group.playerName}</span>
                      <span className="mt-1 block truncate text-xs text-slate-400">{latestWarning.reason}</span>
                    </span>
                    <Badge tone={warningCountTone(group.items.length)}>
                      {group.items.length} {warningCountLabel(group.items.length)}
                    </Badge>
                    <span className="hidden shrink-0 items-center gap-1.5 text-xs text-slate-500 sm:flex">
                      <CalendarDays size={13} />
                      {formatDateTime(latestWarning.createdAt, true)}
                    </span>
                  </button>

                  {expanded && (
                    <div id={groupId} className="space-y-2 border-t border-slate-800/80 bg-slate-950/20 p-3 sm:p-4">
                      {group.items.map((warning) => (
                        <article
                          key={warning.id}
                          className="flex items-start gap-3 rounded-xl border border-slate-800/80 bg-slate-900/60 p-3 sm:p-4"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span>{formatDateTime(warning.createdAt, true)}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                Выдал: <span className="text-slate-300">{warning.issuedBy}</span>
                              </span>
                              {warning.complaintNumber && (
                                <a
                                  href={`https://grnd.gg/admin/complaints/ru/${encodeURIComponent(warning.complaintNumber)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-sky-300 transition hover:text-sky-200"
                                >
                                  ЖБ #{warning.complaintNumber}
                                  <ExternalLink size={12} />
                                </a>
                              )}
                            </div>
                            <p className="whitespace-pre-wrap break-words text-sm text-slate-300">{warning.reason}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDelete(warning)}
                            disabled={deletingId !== null}
                            title="Удалить предупреждение"
                            aria-label={`Удалить предупреждение для ${group.playerName}`}
                            className="shrink-0 rounded-lg p-2 text-slate-500 transition hover:bg-rose-950/50 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {deletingId === warning.id ? <RefreshCw size={15} className="animate-spin" /> : <Trash2 size={15} />}
                          </button>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
