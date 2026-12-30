import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  FileCode2,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import type { Decision, PolicyRule } from "../types";
import { formatConditionChip, owaspLabel } from "../utils/labels";
import { DecisionBadge, OwaspPill, Panel, Segmented } from "./ui";

const API_BASE = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE || "http://localhost:8000";

export function PolicyView({ toast }: { toast: (text: string, tone?: "ok" | "error") => void }) {
  const [rules, setRules] = useState<PolicyRule[]>([]);
  const [edition, setEdition] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [filter, setFilter] = useState<"all" | Decision>("all");
  const [query, setQuery] = useState("");

  const [plain, setPlain] = useState("");
  const [authorErr, setAuthorErr] = useState("");
  const [authorLoading, setAuthorLoading] = useState(false);
  const [proposed, setProposed] = useState("");
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const loadPolicy = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [pRes, eRes] = await Promise.all([
        fetch(`${API_BASE}/api/policy`),
        fetch(`${API_BASE}/api/policy/edition`),
      ]);
      if (!pRes.ok) throw new Error(`Could not load policy rules (${pRes.status}).`);
      if (!eRes.ok) throw new Error(`Could not load security standard (${eRes.status}).`);
      const [pData, eData] = await Promise.all([pRes.json(), eRes.json()]);
      setRules(Array.isArray(pData.rules) ? pData.rules : []);
      setEdition(eData.edition || "");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not load policy rules.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadPolicy();
    });
    return () => {
      active = false;
    };
  }, [loadPolicy]);

  const counts = useMemo<Partial<Record<"all" | Decision, number>>>(
    () => ({
      all: rules.length,
      BLOCK: rules.filter((r) => r.then === "BLOCK").length,
      ASK_HUMAN: rules.filter((r) => r.then === "ASK_HUMAN").length,
      ALLOW: rules.filter((r) => r.then === "ALLOW").length,
    }),
    [rules],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rules.filter((r) => {
      if (filter !== "all" && r.then !== filter) return false;
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        owaspLabel(r.owasp).toLowerCase().includes(q) ||
        Object.entries(r.if || {}).some(([k, v]) => formatConditionChip(k, v).toLowerCase().includes(q))
      );
    });
  }, [rules, filter, query]);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = plain.trim();
    if (!trimmed) {
      setAuthorErr("Describe the rule in plain English first.");
      return;
    }
    setAuthorErr("");
    setAuthorLoading(true);
    try {
      const r = await fetch(`${API_BASE}/api/policy/author`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plain_english: trimmed }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.detail || "Could not draft rule.");
      setProposed(j.proposed_yaml || "");
      toast("Draft rule generated");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not draft rule.";
      setAuthorErr(msg);
      toast(msg, "error");
    } finally {
      setAuthorLoading(false);
    }
  };

  const copyYaml = async () => {
    if (!proposed) return;
    try {
      await navigator.clipboard.writeText(proposed);
      setCopied(true);
      toast("Rule copied to clipboard");
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast("Could not copy automatically — select the text manually", "error");
    }
  };

  return (
    <div className="as-dash-stack">
      <div className="as-page-head">
        <div>
          <h1 className="as-page-title">Policy</h1>
          <p className="as-page-desc">
            Review the security rules protecting your AI agent, or draft a new rule in plain English.
          </p>
        </div>
        <div className="as-page-meta">
          {edition && <span className="as-badge as-badge-info">{edition}</span>}
          {!loading && !error && (
            <span className="as-badge as-badge-neutral">{rules.length} active rules</span>
          )}
        </div>
      </div>

      {/* Policy Table Card */}
      <Panel label="Active policy rules" className="as-card" delay={0.04}>
        <div className="as-card-head">
          <Segmented<"all" | Decision>
            small
            label="Filter rules by outcome"
            value={filter}
            onChange={setFilter}
            counts={counts}
            items={[
              { id: "all", label: "All" },
              { id: "BLOCK", label: "Blocked" },
              { id: "ASK_HUMAN", label: "Approval" },
              { id: "ALLOW", label: "Allowed" },
            ]}
          />
          <label className="as-input-wrap" style={{ width: "min(280px, 100%)" }}>
            <span className="sr-only">Search policy rules</span>
            <Search
              size={14}
              aria-hidden="true"
              style={{ position: "absolute", left: 12, color: "var(--as-faint)", pointerEvents: "none" }}
            />
            <input
              className="as-input"
              style={{ minHeight: 34, paddingLeft: 34, paddingRight: 12, borderRadius: 999, fontSize: 13 }}
              placeholder="Search rules or categories…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>

        {error ? (
          <div className="as-banner as-banner-block" role="alert">
            <AlertTriangle size={16} style={{ flex: "none", marginTop: 1 }} aria-hidden="true" />
            <div className="as-banner-body" style={{ flex: 1 }}>
              <strong>Could not load policy rules</strong>
              <span>{error}</span>
            </div>
            <button type="button" className="as-btn as-btn-sm" onClick={loadPolicy}>
              <RefreshCw size={13} aria-hidden="true" />
              Retry
            </button>
          </div>
        ) : loading ? (
          <div style={{ display: "grid", gap: 10, padding: "8px 0" }}>
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i} className="as-skeleton" style={{ height: 44, width: "100%" }} />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="as-empty">
            <span className="as-empty-icon">
              <FileCode2 size={18} aria-hidden="true" />
            </span>
            <strong>No matching rules</strong>
            <p>
              {rules.length === 0
                ? "No policy rules were returned by the server."
                : "Adjust your filter or clear the search text to see active rules."}
            </p>
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Security policy rules table"
            className="as-table-region as-scroll"
          >
            <table className="as-table">
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">Rule</th>
                  <th scope="col">Security category</th>
                  <th scope="col">Action</th>
                  <th scope="col">When it triggers</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id}>
                    <th scope="row">{r.id}</th>
                    <td data-label="Rule" style={{ fontWeight: 500, minWidth: 220, lineHeight: 1.45 }}>
                      {r.name}
                    </td>
                    <td data-label="Category">
                      <OwaspPill tag={r.owasp} label={owaspLabel(r.owasp)} />
                    </td>
                    <td data-label="Action">
                      <DecisionBadge decision={r.then} />
                    </td>
                    <td data-label="Triggers">
                      <div className="as-cond-list">
                        {Object.entries(r.if || {}).map(([k, v]) => (
                          <span key={k} className="as-cond-chip" style={{ fontFamily: "var(--as-font)" }}>
                            {formatConditionChip(k, v)}
                          </span>
                        ))}
                      </div>
                      <details className="as-details" style={{ marginTop: 8 }}>
                        <summary style={{ padding: "5px 9px", fontSize: 11.5 }}>Technical details</summary>
                        <div className="as-details-body" style={{ padding: 8 }}>
                          <pre className="as-code-box" style={{ padding: "7px 9px", fontSize: 11 }}>
                            {JSON.stringify(r.if, null, 2)}
                          </pre>
                        </div>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Plain-English Rule Authoring Card */}
      <Panel label="Draft a new rule" className="as-card" delay={0.08}>
        <div className="as-card-head">
          <div>
            <h2 className="as-card-title">
              <Sparkles size={15} aria-hidden="true" style={{ color: "var(--as-muted)" }} />
              Draft a rule in plain English
            </h2>
            <p className="as-card-sub">
              Describe what you want to prevent. AgentShield generates a draft policy rule you can review before saving.
            </p>
          </div>
        </div>

        <form onSubmit={handleGenerate} noValidate style={{ display: "grid", gap: 12 }}>
          <label className="as-field">
            <span className="as-label">Security requirement</span>
            <textarea
              className="as-textarea"
              value={plain}
              onChange={(e) => {
                setPlain(e.target.value);
                if (authorErr) setAuthorErr("");
              }}
              aria-invalid={Boolean(authorErr)}
              placeholder="e.g. Never send HR files outside the company without approval"
            />
            {authorErr ? (
              <span className="as-err" role="alert">{authorErr}</span>
            ) : (
              <span className="as-hint">
                Generated rules are previews only and are not active until saved to your policy file.
              </span>
            )}
          </label>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <button type="submit" className="as-btn as-btn-ink" disabled={authorLoading}>
              {authorLoading ? (
                <>
                  <Loader2 size={14} className="as-spin" aria-hidden="true" />
                  Drafting rule…
                </>
              ) : (
                <>
                  <FileCode2 size={14} aria-hidden="true" />
                  Generate draft rule
                </>
              )}
            </button>
            {proposed && (
              <button type="button" className="as-btn" onClick={copyYaml}>
                {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                {copied ? "Copied" : "Copy rule"}
              </button>
            )}
          </div>
        </form>

        {proposed && (
          <div style={{ marginTop: 14, display: "grid", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span className="as-label">Draft rule preview (YAML)</span>
              <span className="as-badge as-badge-warn">Review before activating</span>
            </div>
            <pre className="as-code-box">{proposed}</pre>
          </div>
        )}
      </Panel>
    </div>
  );
}
