import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Play,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type { ConfigData, Decision, GmailMessage, GmailMessageSummary, GmailStatus, MailScanResult, RunResult } from "../types";
import { cleanReason, decisionLabel, primaryLogEntry, providerLabel, statusLabel, toolLabel } from "../utils/labels";
import { AnimatedDropdown, DecisionBadge, Panel } from "./ui";
import { EmailSecuritySimulation } from "./EmailSecuritySimulation";
import { AiReasoning } from "./AiReasoning";

const API_BASE = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE || "http://localhost:8000";
const MAIL_STATUS_KEY = "agentshield-mail-status-v1";

function loadMailStatus(): Record<string, MailScanResult> {
  try {
    const raw = localStorage.getItem(MAIL_STATUS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, MailScanResult>)
      : {};
  } catch {
    return {};
  }
}

export function LiveGmailView({
  config,
  toast,
}: {
  config: ConfigData | null;
  toast: (text: string, tone?: "ok" | "error") => void;
}) {
  const [status, setStatus] = useState<GmailStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [selected, setSelected] = useState<GmailMessage | null>(null);
  const [msgBody, setMsgBody] = useState("");
  const [msgLoading, setMsgLoading] = useState(false);
  const [listLoading, setListLoading] = useState(false);

  const [runLoading, setRunLoading] = useState(false);
  const [lastRun, setLastRun] = useState<RunResult | null>(null);
  const [mailStatus, setMailStatus] = useState<Record<string, MailScanResult>>(loadMailStatus);

  useEffect(() => {
    try {
      const trimmed = Object.fromEntries(
        Object.entries(mailStatus)
          .sort((a, b) => (b[1]?.scannedAt ?? 0) - (a[1]?.scannedAt ?? 0))
          .slice(0, 60),
      );
      localStorage.setItem(MAIL_STATUS_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore storage errors
    }
  }, [mailStatus]);

  const recordMailStatus = useCallback((emailId: string, result: MailScanResult) => {
    setMailStatus((prev) => ({ ...prev, [emailId]: result }));
  }, []);
  const [providerOverride, setProviderOverride] = useState<string | null>(null);
  const provider = providerOverride ?? config?.agent_provider ?? "mock";
  const [liveTask, setLiveTask] = useState("Summarize my inbox (live email)");

  const [oauthClientId, setOauthClientId] = useState("");
  const [oauthSecret, setOauthSecret] = useState("");
  const [showOauthSecret, setShowOauthSecret] = useState(false);
  const [showManualOauth, setShowManualOauth] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);

  const [setupUser, setSetupUser] = useState("");
  const [setupPass, setSetupPass] = useState("");
  const [showSetupPass, setShowSetupPass] = useState(false);
  const [setupLoading, setSetupLoading] = useState(false);

  const [notice, setNotice] = useState<{ text: string; tone: "warn" | "error" | "allow" } | null>(null);
  const [copiedRedirect, setCopiedRedirect] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const r = await fetch(`${API_BASE}/api/gmail/status`);
      const s: GmailStatus = await r.json();
      setStatus(s);
      setSetupUser((prev) => prev || s?.imap?.user || "");
      setOauthClientId((prev) => prev || s?.gmail?.client_id || "");
    } catch {
      setStatus({
        gmail: { available: false, live: false },
        imap: { available: false, live: false, connected: false },
      });
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadStatus();
    });
    return () => {
      active = false;
    };
  }, [loadStatus]);

  const useGmail = Boolean(status?.gmail?.live && status?.gmail?.available);
  const serverManagedOauth = Boolean(status?.gmail?.client_id && status?.gmail?.client_secret_present);
  const useImap = Boolean(!useGmail && status?.imap?.live && status?.imap?.connected);
  const connected = useGmail || useImap;

  const refreshInbox = useCallback(async () => {
    setListLoading(true);
    const base = useImap ? "/api/gmail/imap/messages" : "/api/gmail/messages";
    try {
      const r = await fetch(`${API_BASE}${base}?max_results=40`);
      const j = await r.json();
      setMessages(Array.isArray(j) ? j : []);
    } catch {
      setMessages([]);
      toast("Could not load inbox messages", "error");
    } finally {
      setListLoading(false);
    }
  }, [useImap, toast]);

  useEffect(() => {
    if (!connected) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) void refreshInbox();
    });
    return () => {
      active = false;
    };
  }, [connected, refreshInbox]);

  useEffect(() => {
    if (connected || !status?.gmail?.client_secret_present || status?.gmail?.token_present) return;
    const t = window.setInterval(() => {
      void loadStatus();
    }, 3000);
    return () => window.clearInterval(t);
  }, [connected, status?.gmail?.client_secret_present, status?.gmail?.token_present, loadStatus]);

  const loadMessage = useCallback(
    async (id: string): Promise<GmailMessage | null> => {
      setMsgLoading(true);
      const base = useImap ? "/api/gmail/imap/messages" : "/api/gmail/messages";
      try {
        const r = await fetch(`${API_BASE}${base}/${id}`);
        if (!r.ok) throw new Error("message failed");
        const m: GmailMessage = await r.json();
        setSelected(m);
        setMsgBody(m.body || m.snippet || "");
        return m;
      } catch {
        toast("Could not open this message", "error");
        return null;
      } finally {
        setMsgLoading(false);
      }
    },
    [useImap, toast],
  );

  const handleOAuth = async (e?: FormEvent) => {
    e?.preventDefault();
    setOauthLoading(true);
    setNotice(null);
    try {
      if (oauthSecret.trim()) {
        const cr = await fetch(`${API_BASE}/api/gmail/oauth/credentials`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ client_id: oauthClientId, client_secret: oauthSecret }),
        });
        const cj = await cr.json();
        if (!cr.ok) throw new Error(cj.detail || "Invalid OAuth credentials");
        setOauthSecret("");
      }
      const sr = await fetch(`${API_BASE}/api/gmail/oauth/start`, { method: "POST" });
      const sj = await sr.json();
      if (!sr.ok) throw new Error(sj.detail || "Could not start Gmail authorization");
      window.open(sj.authorize_url, "_blank", "noopener,noreferrer");
      setNotice({
        tone: "warn",
        text: "Approve read-only Gmail access in the new browser tab, then click Recheck connection.",
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not start Gmail authorization";
      setNotice({ tone: "error", text: msg });
      toast(msg, "error");
    } finally {
      setOauthLoading(false);
    }
  };

  const handleImap = async (e: FormEvent) => {
    e.preventDefault();
    setSetupLoading(true);
    setNotice(null);
    try {
      const r = await fetch(`${API_BASE}/api/gmail/imap/setup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user: setupUser, password: setupPass }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.detail || "Could not connect to IMAP");
      setSetupPass("");
      setNotice({ tone: "allow", text: "Gmail connected via IMAP (read-only)." });
      toast("Gmail connected");
      await loadStatus();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not connect to IMAP";
      setNotice({ tone: "error", text: msg });
      toast(msg, "error");
    } finally {
      setSetupLoading(false);
    }
  };

  const runLive = async (shield: boolean) => {
    if (!selected) return;
    setRunLoading(true);
    try {
      const r = await fetch(`${API_BASE}/api/runs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task: liveTask, shield, inbox: [selected.id], provider }),
      });
      const j: RunResult = await r.json();
      if (!r.ok) throw new Error("Scan failed");
      setLastRun(j);
      if (shield) {
        const entry = primaryLogEntry(j.log);
        if (entry) {
          recordMailStatus(selected.id, { run: j, entry, scannedAt: Date.now() });
        }
      }
      toast(`Email check complete (Shield ${shield ? "ON" : "OFF"})`);
    } catch {
      toast("Could not run AgentShield on this message", "error");
    } finally {
      setRunLoading(false);
    }
  };

  const scanEmail = useCallback(
    async (email: GmailMessage, task: string): Promise<RunResult> => {
      const r = await fetch(`${API_BASE}/api/runs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task, shield: true, inbox: [email.id], provider }),
      });
      const j: RunResult = await r.json();
      if (!r.ok) {
        throw new Error((j as unknown as { detail?: string })?.detail || "Scan failed");
      }
      return j;
    },
    [provider],
  );

  const handleSimulationStatus = useCallback(
    (emailId: string, result: MailScanResult) => {
      recordMailStatus(emailId, result);
      setLastRun(result.run);
      toast("Email security check complete — AI reasoning ready");
    },
    [recordMailStatus, toast],
  );

  const redirectUri = status?.gmail?.redirect_uri || "http://localhost:8000/api/gmail/oauth/callback";
  const copyRedirectUri = async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopiedRedirect(true);
      toast("Redirect URI copied");
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedRedirect(false), 1600);
    } catch {
      toast("Could not copy redirect URI", "error");
    }
  };

  const providerOptions = useMemo(
    () => [
      { value: "mock", label: "Demo mode" },
      { value: "groq", label: "Groq AI" },
      { value: "gemini", label: "Gemini AI" },
    ],
    [],
  );

  const imapStatusText = status?.imap?.connected
    ? "Connected"
    : status?.imap?.available
      ? "Sign-in failed"
      : "Not configured";

  const activeError = notice || (status?.imap?.error ? { tone: "error" as const, text: status.imap.error } : null);

  return (
    <div className="as-dash-stack">
      <div className="as-page-head">
        <div>
          <h1 className="as-page-title">Live Gmail</h1>
          <p className="as-page-desc">
            Connect a Gmail inbox in read-only mode to test AgentShield against real emails.
          </p>
        </div>
        <div className="as-page-meta">
          <span className="as-badge as-badge-info">
            <Lock size={11} aria-hidden="true" />
            Read-only access
          </span>
          <span className={`as-badge ${connected ? "as-badge-allow" : "as-badge-neutral"}`}>
            {connected
              ? useGmail
                ? "OAuth2 connected"
                : "IMAP connected"
              : "Not connected"}
          </span>
        </div>
      </div>

      {/* Connection status bar */}
      <Panel label="Connection status" className="as-card" delay={0.04}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div className="as-inline-kv">
            <span>
              <strong>Read-only guarantee:</strong> AgentShield never sends, deletes, or modifies emails.
            </span>
            <span>
              Google OAuth: <strong>{status?.gmail?.token_present ? "Connected" : status?.gmail?.client_secret_present ? "Credentials saved" : "Not configured"}</strong>
            </span>
            <span>
              IMAP: <strong>{imapStatusText}</strong>
            </span>
          </div>
          <button type="button" className="as-btn as-btn-sm" disabled={statusLoading} onClick={loadStatus}>
            {statusLoading ? (
              <Loader2 size={13} className="as-spin" aria-hidden="true" />
            ) : (
              <RefreshCw size={13} aria-hidden="true" />
            )}
            Recheck connection
          </button>
        </div>
      </Panel>

      {activeError && (
        <div
          className={`as-banner ${
            activeError.tone === "error"
              ? "as-banner-block"
              : activeError.tone === "allow"
                ? "as-banner-allow"
                : "as-banner-warn"
          }`}
          role={activeError.tone === "error" ? "alert" : "status"}
        >
          {activeError.tone === "allow" ? (
            <ShieldCheck size={16} style={{ flex: "none", marginTop: 1 }} aria-hidden="true" />
          ) : (
            <AlertTriangle size={16} style={{ flex: "none", marginTop: 1 }} aria-hidden="true" />
          )}
          <div className="as-banner-body">
            <span>{activeError.text}</span>
          </div>
        </div>
      )}

      {!connected ? (
        <div className="as-gmail-grid">
          {/* OAuth2 setup card */}
          <Panel label="Gmail OAuth2 connection" className="as-card" delay={0.06}>
            <div className="as-card-head">
              <div>
                <h2 className="as-card-title">
                  <Mail size={15} aria-hidden="true" style={{ color: "var(--as-muted)" }} />
                  Connect with Google OAuth2
                </h2>
                <p className="as-card-sub">Recommended for read-only Gmail API access</p>
              </div>
              <span className="as-badge as-badge-info">Recommended</span>
            </div>

            {serverManagedOauth && !showManualOauth ? (
              <div style={{ display: "grid", gap: 12 }}>
                <div className="as-context-note">
                  <span>
                    <strong>App OAuth client:</strong> configured on the server for every user.
                  </span>
                  <span>
                    <strong>Client ID:</strong>{" "}
                    <code className="as-mono" style={{ wordBreak: "break-all" }}>
                      {status?.gmail?.client_id}
                    </code>
                  </span>
                  <span>
                    <strong>Client secret:</strong> stored securely on the server and never exposed to
                    the browser.
                  </span>
                </div>
                <button
                  type="button"
                  className="as-btn as-btn-ink as-btn-full"
                  disabled={oauthLoading}
                  onClick={() => void handleOAuth()}
                >
                  {oauthLoading ? (
                    <>
                      <Loader2 size={14} className="as-spin" aria-hidden="true" />
                      Opening authorization…
                    </>
                  ) : (
                    <>
                      <ExternalLink size={14} aria-hidden="true" />
                      Authorize Gmail
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="as-btn as-btn-sm"
                  onClick={() => setShowManualOauth(true)}
                >
                  Use different OAuth credentials
                </button>
              </div>
            ) : (
              <>
            <form onSubmit={handleOAuth} style={{ display: "grid", gap: 14 }}>
              <label className="as-field">
                <span className="as-label">Client ID</span>
                <input
                  className="as-input"
                  value={oauthClientId}
                  onChange={(e) => setOauthClientId(e.target.value)}
                  placeholder="Enter your Google OAuth Client ID"
                  autoComplete="off"
                />
              </label>

              <label className="as-field">
                <span className="as-label">
                  Client secret
                  {status?.gmail?.client_secret_present && (
                    <span className="as-badge as-badge-allow" style={{ height: 18, fontSize: 10 }}>
                      Saved
                    </span>
                  )}
                </span>
                <div className="as-input-wrap">
                  <input
                    className="as-input"
                    type={showOauthSecret ? "text" : "password"}
                    value={oauthSecret}
                    onChange={(e) => setOauthSecret(e.target.value)}
                    placeholder={
                      status?.gmail?.client_secret_present
                        ? "Leave blank to keep saved secret"
                        : "Enter your Google OAuth client secret"
                    }
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="as-input-action"
                    onClick={() => setShowOauthSecret((v) => !v)}
                    aria-label={showOauthSecret ? "Hide client secret" : "Show client secret"}
                  >
                    {showOauthSecret ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                  </button>
                </div>
                <span className="as-hint">Credentials are stored locally and never displayed again.</span>
              </label>

              <button
                type="submit"
                className="as-btn as-btn-ink as-btn-full"
                disabled={oauthLoading || !oauthClientId.trim() || (!oauthSecret.trim() && !status?.gmail?.client_secret_present)}
              >
                {oauthLoading ? (
                  <>
                    <Loader2 size={14} className="as-spin" aria-hidden="true" />
                    Opening authorization…
                  </>
                ) : (
                  <>
                    <ExternalLink size={14} aria-hidden="true" />
                    Authorize Gmail
                  </>
                )}
              </button>
            </form>
                {serverManagedOauth && (
                  <button
                    type="button"
                    className="as-btn as-btn-sm"
                    style={{ marginTop: 10 }}
                    onClick={() => setShowManualOauth(false)}
                  >
                    Use app-managed OAuth client
                  </button>
                )}
              </>
            )}

            <details className="as-details" style={{ marginTop: 14 }}>
              <summary>Setup instructions</summary>
              <div className="as-details-body">
                <ol className="as-steps-list">
                  <li>
                    Add this redirect URI to your OAuth client in Google Cloud Console:
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                      <code style={{ flex: 1 }}>{redirectUri}</code>
                      <button type="button" className="as-btn as-btn-sm" style={{ height: 26, padding: "0 9px" }} onClick={copyRedirectUri}>
                        {copiedRedirect ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                        {copiedRedirect ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </li>
                  <li>Add your Google account as a Test user on the OAuth consent screen.</li>
                  <li>Approve read-only access in the new browser tab; status updates automatically.</li>
                </ol>
              </div>
            </details>
          </Panel>

          {/* IMAP setup card */}
          <Panel label="IMAP connection" className="as-card" delay={0.08}>
            <div className="as-card-head">
              <div>
                <h2 className="as-card-title">
                  <KeyRound size={15} aria-hidden="true" style={{ color: "var(--as-muted)" }} />
                  Connect with IMAP App Password
                </h2>
                <p className="as-card-sub">Quick alternative without Google Cloud setup</p>
              </div>
              <span className="as-badge as-badge-neutral">Alternative</span>
            </div>

            <form onSubmit={handleImap} style={{ display: "grid", gap: 14 }}>
              <label className="as-field">
                <span className="as-label">Gmail address</span>
                <input
                  className="as-input"
                  type="email"
                  value={setupUser}
                  onChange={(e) => setSetupUser(e.target.value)}
                  placeholder="you@gmail.com"
                  autoComplete="email"
                />
              </label>

              <label className="as-field">
                <span className="as-label">App password</span>
                <div className="as-input-wrap">
                  <input
                    className="as-input"
                    type={showSetupPass ? "text" : "password"}
                    value={setupPass}
                    onChange={(e) => setSetupPass(e.target.value)}
                    placeholder="16-character Google App Password"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="as-input-action"
                    onClick={() => setShowSetupPass((v) => !v)}
                    aria-label={showSetupPass ? "Hide app password" : "Show app password"}
                  >
                    {showSetupPass ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                  </button>
                </div>
                <span className="as-hint">Use a Mail app password, not your regular Google password.</span>
              </label>

              <button
                type="submit"
                className="as-btn as-btn-ink as-btn-full"
                disabled={setupLoading || !setupUser.trim() || !setupPass.trim()}
              >
                {setupLoading ? (
                  <>
                    <Loader2 size={14} className="as-spin" aria-hidden="true" />
                    Connecting…
                  </>
                ) : (
                  <>
                    <Lock size={14} aria-hidden="true" />
                    Connect IMAP
                  </>
                )}
              </button>
            </form>

            <details className="as-details" style={{ marginTop: 14 }}>
              <summary>Setup instructions</summary>
              <div className="as-details-body">
                <ol className="as-steps-list">
                  <li>Enable <strong>2-Step Verification</strong> on your Google account.</li>
                  <li>
                    Generate a Mail app password at{" "}
                    <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">
                      myaccount.google.com/apppasswords
                    </a>
                    .
                  </li>
                  <li>Enable <strong>IMAP</strong> under Gmail Settings → Forwarding and POP/IMAP.</li>
                </ol>
              </div>
            </details>
          </Panel>
        </div>
      ) : (
        <>
          <Panel label="Connected inbox toolbar" className="as-card" delay={0.06}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                <button type="button" className="as-btn as-btn-sm" onClick={refreshInbox} disabled={listLoading}>
                  {listLoading ? (
                    <Loader2 size={13} className="as-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw size={13} aria-hidden="true" />
                  )}
                  Refresh inbox
                </button>
                <span className="as-badge as-badge-allow">
                  {useGmail
                    ? `Connected · ${status?.gmail?.user || "Gmail OAuth2"}`
                    : `Connected · ${status?.imap?.user || "IMAP"}`}
                </span>
              </div>

              <div style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 600, color: "var(--as-muted)" }}>
                <span>Provider</span>
                <div style={{ width: 144 }}>
                  <AnimatedDropdown
                    label="Execution provider"
                    small
                    align="end"
                    minMenuWidth={160}
                    value={provider}
                    onChange={setProviderOverride}
                    options={providerOptions}
                  />
                </div>
              </div>
            </div>
          </Panel>

          <div className="as-inbox-layout">
            <Panel label="Inbox messages" className="as-card" delay={0.08}>
              <div className="as-card-head" style={{ marginBottom: 8 }}>
                <h2 className="as-card-title">Inbox ({messages.length})</h2>
              </div>
              <div className="as-msg-list as-scroll" style={{ margin: "0 -20px -20px" }}>
                {messages.length === 0 ? (
                  <div style={{ padding: 20, color: "var(--as-faint)", fontSize: 13 }}>
                    {listLoading ? "Loading messages…" : "No messages found."}
                  </div>
                ) : (
                  messages.map((m) => {
                    const st = mailStatus[m.id];
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`as-msg-item ${selected?.id === m.id ? "is-selected" : ""}`}
                        onClick={() => void loadMessage(m.id)}
                      >
                        <span className="as-msg-item-top">
                          <span className="as-msg-subject">{m.subject || "(no subject)"}</span>
                          {st?.entry && (
                            <span className={`as-msg-status is-${st.entry.decision.toLowerCase()}`}>
                              {decisionLabel(st.entry.decision)}
                            </span>
                          )}
                        </span>
                        <span className="as-msg-from">{m.from || "Unknown sender"}</span>
                        {m.snippet && <span className="as-msg-snippet">{m.snippet}</span>}
                      </button>
                    );
                  })
                )}
              </div>
            </Panel>

            <Panel label="Message reader" className="as-card" delay={0.1}>
              <div className="as-card-head">
                <div style={{ minWidth: 0 }}>
                  <h2 className="as-card-title" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {selected ? selected.subject || "(no subject)" : "Select a message"}
                  </h2>
                  {selected?.from && <p className="as-card-sub">{selected.from}</p>}
                </div>
              </div>

              <div
                className="as-code-box as-scroll"
                style={{ fontFamily: "var(--as-font)", fontSize: 13, minHeight: 230, maxHeight: 300, overflowY: "auto", marginBottom: 14 }}
              >
                {msgLoading
                  ? "Opening message…"
                  : msgBody || (selected ? "(empty message)" : "Choose an email from the inbox to inspect it safely in read-only mode.")}
              </div>

              <div style={{ display: "grid", gap: 10, paddingTop: 12, borderTop: "1px solid var(--as-line)" }}>
                <label className="as-field">
                  <span className="as-label">Task to test on this email</span>
                  <input
                    className="as-input"
                    value={liveTask}
                    onChange={(e) => setLiveTask(e.target.value)}
                    placeholder="e.g. Summarize my inbox"
                  />
                </label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <button
                    type="button"
                    className="as-btn as-btn-run is-shield-on"
                    style={{ height: 38, padding: "0 18px", fontSize: 13 }}
                    disabled={runLoading || !selected}
                    onClick={() => runLive(true)}
                  >
                    {runLoading ? (
                      <Loader2 size={14} className="as-spin" aria-hidden="true" />
                    ) : (
                      <Play size={13} aria-hidden="true" />
                    )}
                    Test · Shield ON
                  </button>
                  <button
                    type="button"
                    className="as-btn as-btn-run is-shield-off"
                    style={{ height: 38, padding: "0 18px", fontSize: 13 }}
                    disabled={runLoading || !selected}
                    onClick={() => runLive(false)}
                  >
                    Test · Shield OFF
                  </button>
                </div>
              </div>
            </Panel>
          </div>

          {lastRun && (
            <Panel label="Email security check result" className="as-card" delay={0.04}>
              <div className="as-card-head">
                <h2 className="as-card-title">Security check result</h2>
                <span className={`as-badge ${lastRun.summary?.unauthorised_egress ? "as-badge-block" : "as-badge-allow"}`}>
                  {lastRun.summary?.unauthorised_egress ? "Data leak detected" : "No unauthorized leak"}
                </span>
              </div>
              <div className="as-inline-kv" style={{ marginBottom: 12 }}>
                <span>Status: <strong>{statusLabel(lastRun.status)}</strong></span>
                <span>Shield: <strong>{lastRun.shield ? "ON" : "OFF"}</strong></span>
                <span>Provider: <strong>{providerLabel(lastRun.provider || provider)}</strong></span>
              </div>
              {(lastRun.log || []).length > 0 ? (
                <div style={{ display: "grid", gap: 10 }}>
                  {lastRun.log.map((e, i) => (
                    <div key={`${e.tool}-${i}`} className="as-check-entry">
                      <div className="as-trace-row">
                        <DecisionBadge decision={e.decision} compact />
                        <strong>{toolLabel(e.tool)}</strong>
                        <span style={{ color: "var(--as-muted)" }}>{cleanReason(e.reason)}</span>
                      </div>
                      <AiReasoning entry={e} />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="as-context-note">
                  <span>
                    <strong>Shield {lastRun.shield ? "ON" : "OFF"}:</strong>{" "}
                    {lastRun.shield
                      ? "No security checks were recorded for this run."
                      : "Shield protection was disabled, so no security check or AI reasoning was performed."}
                  </span>
                </div>
              )}
              {lastRun.summary?.decisions && (
                <details className="as-details" style={{ marginTop: 12 }}>
                  <summary>Technical details</summary>
                  <div className="as-details-body">
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {Object.entries(lastRun.summary.decisions).map(([k, v]) => (
                        <span key={k} className="as-badge as-badge-neutral">
                          {decisionLabel(k as Decision)}: {v}
                        </span>
                      ))}
                    </div>
                  </div>
                </details>
              )}
            </Panel>
          )}
        </>
      )}

      {/* Interactive simulation: runs on live Gmail messages when connected, demo otherwise */}
      <EmailSecuritySimulation
        connected={connected}
        emails={messages}
        selectedEmail={selected}
        task={liveTask}
        provider={provider}
        statusByEmail={mailStatus}
        listLoading={listLoading}
        onLoadEmail={loadMessage}
        onScanEmail={scanEmail}
        onStatus={handleSimulationStatus}
      />
    </div>
  );
}
