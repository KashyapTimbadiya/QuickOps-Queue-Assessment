"use client";

import { useEffect, useState } from "react";
import type { Agent, QueueRequest } from "@/lib/types";

type Message = { kind: "ok" | "err"; text: string } | null;

const reasonText: Record<string, string> = {
  no_matching_skill: "No agent has this skill",
  no_capacity: "No agent has enough capacity",
};

const priorityStyle: Record<number, { badge: string; dot: string }> = {
  1: { badge: "bg-red-50 text-red-700", dot: "bg-red-500" },
  2: { badge: "bg-amber-50 text-amber-700", dot: "bg-amber-500" },
  3: { badge: "bg-blue-50 text-blue-700", dot: "bg-blue-500" },
};

const skillLabel: Record<string, string> = {
  api: "API",
  ui: "UI",
  data: "Data",
  security: "Security",
};

const inputClass =
  "h-9 rounded-md border border-slate-200 bg-white px-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 ";

export default function Home() {
  const [requests, setRequests] = useState<QueueRequest[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [fetching, setFetching] = useState(true);
  const [adding, setAdding] = useState(false);
  const [running, setRunning] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<Message>(null);
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [form, setForm] = useState({
    title: "",
    priority: "1",
    skill: "api",
    effortPoints: "1",
  });
  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    let cancelled = false;

    async function fetchData() {
      try {
        const [r, a] = await Promise.all([
          fetch("/api/requests"),
          fetch("/api/agents"),
        ]);
        if (!r.ok || !a.ok) throw new Error();
        const [reqs, ags] = await Promise.all([r.json(), a.json()]);
        if (cancelled) return;
        setRequests(reqs);
        setAgents(ags);
      } catch {
        if (!cancelled)
          setMessage({ kind: "err", text: "Could not load the queue" });
      } finally {
        if (!cancelled) setFetching(false);
      }
    }

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  function validateForm() {
    const errs: Record<string, string> = {};
    const t = form.title.trim().length;
    if (t < 3 || t > 120) errs.title = "Title must be 3-120 characters";
    const e = Number(form.effortPoints);
    if (form.effortPoints === "" || !Number.isInteger(e) || e < 1 || e > 5)
      errs.effortPoints = "Effort must be a whole number from 1 to 5";
    return errs;
  }

  async function addRequest(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const errs = validateForm();
    setFieldErrors(errs);
    if (Object.keys(errs).length) {
      setMessage({ kind: "err", text: Object.values(errs).join(". ") });
      return;
    }
    setAdding(true);
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          priority: Number(form.priority),
          skill: form.skill,
          effortPoints: Number(form.effortPoints),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({
          kind: "err",
          text: (data.errors || ["Something went wrong"]).join(", "),
        });
      } else {
        setMessage({ kind: "ok", text: `Request ${data.id} added` });
        setForm({ ...form, title: "" });
        setFieldErrors({});
        reload();
      }
    } catch {
      setMessage({ kind: "err", text: "Could not reach the server" });
    } finally {
      setAdding(false);
    }
  }

  async function runAssignment() {
    setRunning(true);
    setMessage(null);
    try {
      const res = await fetch("/api/assign", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error();
      const unassigned: { id: string; reason: string }[] = data.unassigned;
      const noSkill = unassigned.filter(
        (u) => u.reason === "no_matching_skill",
      ).length;
      const noCap = unassigned.length - noSkill;
      const parts = [
        noSkill ? `${noSkill} no matching skill` : "",
        noCap ? `${noCap} no capacity` : "",
      ].filter(Boolean);
      setMessage({
        kind: "ok",
        text: unassigned.length
          ? `Assigned ${data.assignedCount} new. ${unassigned.length} still unassigned (${parts.join(", ")}).`
          : `Assigned ${data.assignedCount} new. Everything is assigned.`,
      });
      reload();
    } catch {
      setMessage({ kind: "err", text: "Assignment failed" });
    } finally {
      setRunning(false);
    }
  }

  const agentName = (id: string) => agents.find((a) => a.id === id)?.name ?? id;

  const statusOf = (r: QueueRequest) =>
    r.assignedAgentId
      ? "assigned"
      : r.unassignedReason
        ? "unassigned"
        : "waiting";

  const countByPriority = (p: number) =>
    requests.filter((r) => r.priority === p).length;

  const shown = requests
    .filter((r) => {
      if (priorityFilter !== "all" && String(r.priority) !== priorityFilter)
        return false;
      if (statusFilter !== "all" && statusOf(r) !== statusFilter) return false;
      return true;
    })
    .sort((a, b) => a.priority - b.priority);

  const tabs = [
    { value: "all", label: "All", count: requests.length },
    { value: "1", label: "P1", count: countByPriority(1) },
    { value: "2", label: "P2", count: countByPriority(2) },
    { value: "3", label: "P3", count: countByPriority(3) },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">Queue Management</h1>
          </div>
          <button
            onClick={runAssignment}
            disabled={running}
            className="flex h-9 cursor-pointer items-center gap-2 rounded-md bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-default disabled:opacity-60"
          >
            {running ? "Running..." : "Run assignment"}
          </button>
        </div>

        <section className="mb-5 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-xs font-semibold">New request</h2>
          <form
            onSubmit={addRequest}
            noValidate
            className="flex flex-wrap items-end gap-3"
          >
            <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-[11px] font-medium text-slate-500">
              Title
              <input
                className={`${inputClass} ${fieldErrors.title ? "border-red-400" : ""}`}
                aria-invalid={!!fieldErrors.title}
                maxLength={200}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Request title"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
              Priority
              <select
                className={inputClass}
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
              >
                <option value="1">P1 · High</option>
                <option value="2">P2 · Medium</option>
                <option value="3">P3 · Low</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
              Skill
              <select
                className={`${inputClass} w-28`}
                value={form.skill}
                onChange={(e) => setForm({ ...form, skill: e.target.value })}
              >
                <option value="api">API</option>
                <option value="ui">UI</option>
                <option value="data">Data</option>
                <option value="security">Security</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
              Effort
              <input
                className={`${inputClass} w-16 ${fieldErrors.effortPoints ? "border-red-400" : ""}`}
                aria-invalid={!!fieldErrors.effortPoints}
                type="number"
                min={1}
                max={5}
                value={form.effortPoints}
                onChange={(e) =>
                  setForm({ ...form, effortPoints: e.target.value })
                }
              />
            </label>
            <button
              disabled={adding}
              className="h-9 cursor-pointer rounded-md bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-default disabled:opacity-60"
            >
              {adding ? "Adding..." : "Add request"}
            </button>
          </form>
          {message && (
            <p
              role={message.kind === "err" ? "alert" : "status"}
              className={`mt-3 rounded-md px-3 py-2 text-xs ${
                message.kind === "ok"
                  ? "bg-success-bg text-success-text"
                  : "bg-danger-bg text-danger-text"
              }`}
            >
              {message.text}
            </p>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 p-3">
            <div className="flex gap-1 rounded-md bg-slate-100 p-1">
              {tabs.map((t) => (
                <button
                  key={t.value}
                  onClick={() => setPriorityFilter(t.value)}
                  className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium ${
                    priorityFilter === t.value
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {t.label} <span className="text-slate-400">{t.count}</span>
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-500">
              Status
              <select
                className={`${inputClass} h-8 text-xs`}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="waiting">Waiting</option>
                <option value="assigned">Assigned</option>
                <option value="unassigned">Unassigned</option>
              </select>
            </label>
          </div>

          {fetching ? (
            <div
              className="flex items-center justify-center py-12"
              role="status"
            >
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600" />
            </div>
          ) : shown.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">No requests match.</p>
          ) : (
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full border-collapse text-xs max-sm:block">
                <thead className="max-sm:hidden">
                  <tr className="bg-slate-50 text-left text-[11px] text-slate-500">
                    <th className="sticky top-0 bg-slate-50 px-4 py-2 font-medium">
                      ID
                    </th>
                    <th className="sticky top-0 bg-slate-50 px-4 py-2 font-medium">
                      Request
                    </th>
                    <th className="sticky top-0 bg-slate-50 px-4 py-2 font-medium">
                      Priority
                    </th>
                    <th className="sticky top-0 bg-slate-50 px-4 py-2 font-medium">
                      Skill
                    </th>
                    <th className="sticky top-0 bg-slate-50 px-4 py-2 text-right font-medium">
                      Effort
                    </th>
                    <th className="sticky top-0 bg-slate-50 px-4 py-2 font-medium">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="max-sm:block">
                  {shown.map((r) => {
                    const style = priorityStyle[r.priority];
                    return (
                      <tr
                        key={r.id}
                        className="border-t border-slate-100 max-sm:block max-sm:px-4 max-sm:py-2"
                      >
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 max-sm:inline max-sm:p-0 max-sm:pr-2">
                          {r.id}
                        </td>
                        <td className="px-4 py-2.5 font-semibold max-sm:inline max-sm:p-0">
                          {r.title}
                        </td>
                        <td className="px-4 py-2.5 max-sm:block max-sm:px-0 max-sm:pb-0">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${style?.badge ?? "bg-slate-100 text-slate-600"}`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${style?.dot ?? "bg-slate-400"}`}
                            />
                            P{r.priority}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 max-sm:inline max-sm:p-0 max-sm:pr-2">
                          {skillLabel[r.skill] ?? r.skill}
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-600 max-sm:inline max-sm:p-0 max-sm:pr-2">
                          {r.effortPoints}
                        </td>
                        <td className="px-4 py-2.5 max-sm:inline max-sm:p-0">
                          {r.assignedAgentId ? (
                            <span className="text-emerald-700">
                              {agentName(r.assignedAgentId)}
                            </span>
                          ) : r.unassignedReason ? (
                            <span className="rounded-full bg-danger-bg px-2 py-0.5 text-[10px] text-danger-text">
                              {reasonText[r.unassignedReason]}
                            </span>
                          ) : (
                            <span className="text-slate-500">Waiting...</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-[11px] text-slate-500">
            <span>
              Showing {shown.length} of {requests.length} requests
            </span>
          </div>
        </section>
      </main>
    </div>
  );
}
