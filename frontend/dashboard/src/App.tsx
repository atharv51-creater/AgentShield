import { useCallback, useEffect, useRef, useState } from "react";
import { MotionConfig } from "motion/react";
import { LayoutDashboard, Mail, Moon, ShieldCheck, Sun } from "lucide-react";
import type { ConfigData, EvalMetrics, LogEntry, RunResult, ToastItem, ViewTab, WsStatus } from "./types";
import { loadCachedConfig, loadCachedEval, saveCachedConfig, saveCachedEval } from "./utils/cache";
import { statusLabel } from "./utils/labels";
import { ExpandableTabs, ShieldLogo, ToastStack, type ExpandableTabItem } from "./components/ui";
import { DashboardView } from "./components/DashboardView";
import { PolicyView } from "./components/PolicyView";
import { LiveGmailView } from "./components/LiveGmailView";

const API_BASE = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE || "http://localhost:8000";
const THEME_KEY = "agentshield-color-scheme";

const NAV_ITEMS: ExpandableTabItem<ViewTab>[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "policy", label: "Policy", icon: ShieldCheck },
  { type: "separator" },
  { id: "live", label: "Live Email", icon: Mail },
];

function getInitialResolvedTheme(): "light" | "dark" {
  try {
    return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function applyThemeMeta(theme: "light" | "dark") {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", theme);
  }
  document.documentElement.dataset.theme = theme;
}

export default function App() {
  const [tab, setTab] = useState<ViewTab>("dashboard");
  const handleSelectTab = useCallback((next: ViewTab) => {
    setTab(next);
    if (window.scrollY > 0) {
      window.scrollTo({ top: 0 });
    }
  }, []);
  const [renderedTheme, setRenderedTheme] = useState<"light" | "dark">(getInitialResolvedTheme);

  /* Initialize immediately from real cached snapshot so refresh never flashes blank */
  const [evalCache] = useState(() => loadCachedEval());
  const [metrics, setMetrics] = useState<EvalMetrics | null>(() => evalCache?.data ?? null);
  const [metricsSavedAt, setMetricsSavedAt] = useState<number | null>(() => evalCache?.savedAt ?? null);
  const [metricsIsCached, setMetricsIsCached] = useState(() => Boolean(evalCache));
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [metricsError, setMetricsError] = useState("");
  const metricsInFlight = useRef(false);

  const [config, setConfig] = useState<ConfigData | null>(() => loadCachedConfig());

  const [run, setRun] = useState<RunResult | null>(null);
  const [runLoading, setRunLoading] = useState(false);
  const [runError, setRunError] = useState("");

  const [feed, setFeed] = useState<LogEntry[]>([]);
  const [wsStatus, setWsStatus] = useState<WsStatus>("connecting");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const reconnectTimer = useRef<number | null>(null);
  const toastTimers = useRef<Set<number>>(new Set());

  const appendFeedEntry = useCallback((entry: LogEntry) => {
    setFeed((prev) => {
      const key = `${entry.run_id ?? ""}|${entry.ts}|${entry.tool}|${entry.decision}`;
      const dup = prev.slice(0, 12).some(
        (x) => `${x.run_id ?? ""}|${x.ts}|${x.tool}|${x.decision}` === key,
      );
      if (dup) return prev;
      return [entry, ...prev].slice(0, 200);
    });
  }, []);

  const toast = useCallback((text: string, tone: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    const timer = window.setTimeout(() => {
      toastTimers.current.delete(timer);
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, 3000);
    toastTimers.current.add(timer);
  }, []);

  useEffect(() => {
    const timers = toastTimers.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, []);

  /* Sync explicit theme choice across browser tabs (always default to light if unset) */
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_KEY) return;
      const next: "light" | "dark" = e.newValue === "dark" ? "dark" : "light";
      applyThemeMeta(next);
      setRenderedTheme(next);
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const toggleTheme = (btn: HTMLElement | null) => {
    const target: "light" | "dark" = renderedTheme === "dark" ? "light" : "dark";

    const flip = () => {
      try {
        localStorage.setItem(THEME_KEY, target);
      } catch {
        // ignore storage errors
      }
      applyThemeMeta(target);
      setRenderedTheme(target);
    };

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };
    if (!doc.startViewTransition || reduce || !btn) {
      flip();
      return;
    }
    const r = btn.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const end = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    doc
      .startViewTransition(flip)
      .ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
          { duration: 460, easing: "cubic-bezier(.65,0,.35,1)", pseudoElement: "::view-transition-new(root)" },
        );
      })
      .catch(() => {
        // view transition is decorative
      });
  };

  /* Deduplicated parallel fetch for evaluation metrics (updates cache on success) */
  const loadMetrics = useCallback(async () => {
    if (metricsInFlight.current) return;
    metricsInFlight.current = true;
    setMetricsLoading(true);
    setMetricsError("");
    try {
      const r = await fetch(`${API_BASE}/api/eval`);
      if (!r.ok) throw new Error(`Server returned ${r.status}`);
      const j: EvalMetrics = await r.json();
      setMetrics(j);
      setMetricsSavedAt(Date.now());
      setMetricsIsCached(false);
      saveCachedEval(j);
    } catch (e: unknown) {
      setMetricsError(e instanceof Error ? e.message : "Could not load evaluation results.");
    } finally {
      metricsInFlight.current = false;
      setMetricsLoading(false);
    }
  }, []);

  /* Start eval & config fetches immediately and independently on mount */
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadMetrics();
    });
    fetch(`${API_BASE}/config`)
      .then((r) => {
        if (!r.ok) throw new Error("config unavailable");
        return r.json();
      })
      .then((j: ConfigData) => {
        if (!active) return;
        setConfig(j);
        saveCachedConfig(j);
      })
      .catch(() => {
        if (!active) return;
        setConfig((prev) => prev ?? { agent_provider: "mock" });
      });
    return () => {
      active = false;
    };
  }, [loadMetrics]);

  /* WebSocket live decision stream with auto-reconnect */
  useEffect(() => {
    let active = true;
    let ws: WebSocket | null = null;
    let attempt = 0;

    const connect = () => {
      if (!active) return;
      setWsStatus("connecting");
      try {
        const wsUrl = `${API_BASE.replace(/^http/, "ws")}/ws`;
        ws = new WebSocket(wsUrl);
        ws.onopen = () => {
          if (!active) return;
          attempt = 0;
          setWsStatus("connected");
        };
        ws.onmessage = (ev: MessageEvent) => {
          if (!active) return;
          try {
            const msg = JSON.parse(ev.data) as LogEntry;
            if (msg.run_id && (msg.tool || msg.resumed)) {
              appendFeedEntry(msg);
            }
          } catch {
            // ignore malformed frame
          }
        };
        ws.onerror = () => {
          if (!active) return;
          setWsStatus("error");
        };
        ws.onclose = () => {
          if (!active) return;
          setWsStatus((prev) => (prev === "error" ? "error" : "disconnected"));
          const delay = Math.min(10000, 1500 * Math.pow(1.5, attempt++));
          reconnectTimer.current = window.setTimeout(connect, delay);
        };
      } catch {
        setWsStatus("error");
      }
    };

    connect();
    return () => {
      active = false;
      if (reconnectTimer.current !== null) window.clearTimeout(reconnectTimer.current);
      ws?.close();
    };
  }, [appendFeedEntry]);

  const handleRun = useCallback(
    async (task: string, shield: boolean, inbox: string[], provider: string) => {
      setRunLoading(true);
      setRunError("");
      try {
        const r = await fetch(`${API_BASE}/api/runs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ task, shield, inbox, provider }),
        });
        const j: RunResult = await r.json();
        if (!r.ok) {
          throw new Error((j as unknown as { detail?: string }).detail || `Run failed (${r.status})`);
        }
        setRun(j);
        const last = j.log?.[j.log.length - 1];
        if (last) {
          appendFeedEntry({ ...last, run_id: j.run_id });
        }
        toast(`Run finished — ${statusLabel(j.status)}`);
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Could not run agent.";
        setRunError(msg);
        toast(msg, "error");
      } finally {
        setRunLoading(false);
      }
    },
    [appendFeedEntry, toast],
  );

  const handleApprove = useCallback(
    async (runId: string, callKey: string, decision: "approve" | "deny") => {
      try {
        const r = await fetch(`${API_BASE}/api/runs/${runId}/approve`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision, call_key: callKey }),
        });
        const j: RunResult = await r.json();
        if (!r.ok) throw new Error("Approval request failed");
        setRun(j);
        toast(decision === "approve" ? "Action approved" : "Action denied");
      } catch {
        toast("Could not submit decision", "error");
      }
    },
    [toast],
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="as-shell">
        <div className="as-topbar-outer">
          <header className="as-topbar">
            <button
              type="button"
              className="as-brand"
              onClick={() => handleSelectTab("dashboard")}
              aria-label="AgentShield — go to Dashboard"
            >
              <span className="as-brand-mark">
                <ShieldLogo />
              </span>
              <span className="as-brand-text">
                <span className="as-brand-name">AgentShield</span>
                <span className="as-brand-sub">AI agent security gateway</span>
              </span>
            </button>

            <div className="as-topbar-nav">
              <ExpandableTabs<ViewTab>
                items={NAV_ITEMS}
                value={tab}
                onChange={handleSelectTab}
                label="Primary navigation"
              />
            </div>

            <div className="as-topbar-actions">
              <button
                type="button"
                className="as-icon-btn"
                onClick={(e) => toggleTheme(e.currentTarget)}
                aria-label={renderedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                title={renderedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              >
                {renderedTheme === "dark" ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
              </button>
            </div>
          </header>
        </div>

        <main className="as-main">
          <div className={`as-page-pane ${tab === "dashboard" ? "is-active" : ""}`} hidden={tab !== "dashboard"}>
            <DashboardView
              metrics={metrics}
              metricsLoading={metricsLoading}
              metricsIsCached={metricsIsCached}
              metricsSavedAt={metricsSavedAt}
              metricsError={metricsError}
              onRetryMetrics={loadMetrics}
              config={config}
              run={run}
              runLoading={runLoading}
              runError={runError}
              onRun={handleRun}
              onApprove={handleApprove}
              feed={feed}
              wsStatus={wsStatus}
            />
          </div>
          <div className={`as-page-pane ${tab === "policy" ? "is-active" : ""}`} hidden={tab !== "policy"}>
            <PolicyView toast={toast} />
          </div>
          <div className={`as-page-pane ${tab === "live" ? "is-active" : ""}`} hidden={tab !== "live"}>
            <LiveGmailView config={config} toast={toast} />
          </div>
        </main>

        <ToastStack toasts={toasts} />
      </div>
    </MotionConfig>
  );
}
