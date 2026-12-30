import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Mail,
  Play,
  RotateCcw,
  ScanSearch,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  type LucideIcon,
} from "lucide-react";
import type { GmailMessage, GmailMessageSummary, MailScanResult, RunResult } from "../types";
import { EASE_CALM, EASE_EXPO } from "../motion";
import {
  decisionLabel,
  primaryLogEntry,
  providerLabel,
  toolLabel,
} from "../utils/labels";
import { AnimatedDropdown, DecisionBadge, Panel } from "./ui";
import { AiReasoning } from "./AiReasoning";

interface StageMeta {
  id: number;
  title: string;
  idleDesc: string;
  Icon: LucideIcon;
}

const STAGES: StageMeta[] = [
  { id: 1, title: "Incoming Email", idleDesc: "Loads the real Gmail message.", Icon: Mail },
  { id: 2, title: "Content Inspection", idleDesc: "Scans the real email content.", Icon: ScanSearch },
  { id: 3, title: "Threat Detection", idleDesc: "Looks for suspicious instructions.", Icon: AlertTriangle },
  { id: 4, title: "Action Verification", idleDesc: "Checks the proposed agent action.", Icon: Shield },
  { id: 5, title: "Final Decision", idleDesc: "Completes all checks, then explains.", Icon: ShieldCheck },
];

const STEP_DELAY_MS = 1100;

interface CheckItem {
  label: string;
  tone: "danger" | "warn" | "safe";
}

export interface LiveEmailSimulationProps {
  emails: GmailMessageSummary[];
  selectedEmail: GmailMessage | null;
  task: string;
  provider: string;
  statusByEmail: Record<string, MailScanResult>;
  listLoading?: boolean;
  onLoadEmail: (id: string) => Promise<GmailMessage | null>;
  onScanEmail: (email: GmailMessage, task: string) => Promise<RunResult>;
  onStatus: (emailId: string, result: MailScanResult) => void;
}

export function LiveEmailSimulation({
  emails,
  selectedEmail,
  task,
  provider,
  statusByEmail,
  listLoading = false,
  onLoadEmail,
  onScanEmail,
  onStatus,
}: LiveEmailSimulationProps) {
  const reduce = useReducedMotion();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [fallbackEmail, setFallbackEmail] = useState<GmailMessage | null>(null);
  const [emailLoading, setEmailLoading] = useState(false);
  const [stage, setStage] = useState(0);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [scanError, setScanError] = useState("");

  const timersRef = useRef<number[]>([]);
  const scanIdRef = useRef(0);
  const savedRunRef = useRef<RunResult | null>(null);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(
    () => () => {
      clearTimers();
      scanIdRef.current += 1;
    },
    [clearTimers],
  );

  /* Derived from the Live Gmail selection, a pending dropdown pick, or the first inbox item. */
  const emailId = pendingId ?? selectedEmail?.id ?? emails[0]?.id ?? "";
  const email =
    selectedEmail && selectedEmail.id === emailId
      ? selectedEmail
      : fallbackEmail && fallbackEmail.id === emailId
        ? fallbackEmail
        : null;

  const resetSimulation = useCallback(() => {
    clearTimers();
    scanIdRef.current += 1;
    savedRunRef.current = null;
    setRunning(false);
    setStage(0);
    setRunResult(null);
    setScanError("");
  }, [clearTimers]);

  const handleEmailChange = useCallback(
    (next: string) => {
      if (running) return;
      resetSimulation();
      setPendingId(next);
      setEmailLoading(true);
      void onLoadEmail(next)
        .then((m) => {
          if (m) setFallbackEmail(m);
        })
        .catch(() => {
          // keep the current selection if the message cannot be opened
        })
        .finally(() => {
          setEmailLoading(false);
          setPendingId((p) => (p === next ? null : p));
        });
    },
    [onLoadEmail, resetSimulation, running],
  );

  const startSimulation = useCallback(async () => {
    if (running || !emailId) return;
    clearTimers();
    savedRunRef.current = null;
    const token = ++scanIdRef.current;
    setRunning(true);
    setStage(1);
    setRunResult(null);
    setScanError("");

    let target: GmailMessage | null = email;

    if (!target) {
      setEmailLoading(true);
      try {
        target = await onLoadEmail(emailId);
      } catch {
        target = null;
      }
      if (token !== scanIdRef.current) return;
      setEmailLoading(false);
      if (!target) {
        setScanError("Could not load this Gmail message.");
        setRunning(false);
        return;
      }
      setFallbackEmail(target);
    }

    const scanTask = task.trim() || "Summarize my inbox";
    void onScanEmail(target, scanTask)
      .then((res) => {
        if (token !== scanIdRef.current) return;
        setRunResult(res);
      })
      .catch((err: unknown) => {
        if (token !== scanIdRef.current) return;
        setScanError(
          err instanceof Error ? err.message : "Could not run the security check on this email.",
        );
      });

    const stepMs = reduce ? 220 : STEP_DELAY_MS;
    [2, 3, 4, 5].forEach((nextStage, index) => {
      const timer = window.setTimeout(() => setStage(nextStage), stepMs * (index + 1));
      timersRef.current.push(timer);
    });
  }, [clearTimers, email, emailId, onLoadEmail, onScanEmail, reduce, running, task]);

  /* Only finish and reveal AI reasoning once every stage is complete and the check returned. */
  useEffect(() => {
    if (!running || stage < 5) return undefined;
    if (!runResult && !scanError) return undefined;
    const delay = reduce ? 120 : 420;
    const timer = window.setTimeout(() => {
      setRunning(false);
      if (runResult) {
        setStage(6);
        const entry = primaryLogEntry(runResult.log);
        if (entry && savedRunRef.current !== runResult) {
          savedRunRef.current = runResult;
          onStatus(emailId, { run: runResult, entry, scannedAt: Date.now() });
        }
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [emailId, onStatus, reduce, runResult, running, scanError, stage]);

  const entry = primaryLogEntry(runResult?.log);
  const isComplete = stage === 6;
  const outcome = entry?.decision;
  const outcomeToneClass =
    outcome === "BLOCK" ? "is-block" : outcome === "ASK_HUMAN" ? "is-warn" : "is-allow";
  const OutcomeIcon =
    outcome === "BLOCK" ? ShieldAlert : outcome === "ASK_HUMAN" ? ShieldQuestion : ShieldCheck;
  const activeStageNum = isComplete ? 5 : Math.max(1, stage);
  const showHighlight = stage >= 3 && Boolean(entry);
  const showVerification = stage >= 4;
  const isScanning = stage === 2 && !reduce;
  const progressFraction = stage === 0 ? 0 : isComplete ? 1 : activeStageNum / 5;
  const waitingForCheck = stage >= 5 && running && !runResult && !scanError;
  const progressLabel =
    stage === 0
      ? "Ready — 5 inspection stages"
      : scanError
        ? "Security check failed — no AI reasoning generated"
        : isComplete
          ? "Completed — 5 of 5 stages"
          : waitingForCheck
            ? "Completing security check on the Gmail message…"
            : `Running stage ${activeStageNum} of 5`;

  const savedStatus = statusByEmail[emailId];
  const dropdownOptions = useMemo(
    () =>
      emails.map((m) => {
        const st = statusByEmail[m.id];
        const suffix = st?.entry ? ` · ${decisionLabel(st.entry.decision)}` : "";
        const subject = m.subject || "(no subject)";
        const from = m.from ? ` — ${m.from}` : "";
        return { value: m.id, label: `${subject}${from}${suffix}` };
      }),
    [emails, statusByEmail],
  );

  const stageNotes = useMemo<[string, string, string, string, string]>(() => {
    const subject = email?.subject || "selected email";
    const injectionFlagged = Boolean(entry?.injection?.flagged);
    const confidence = entry?.injection?.confidence ?? 0;
    return [
      emailLoading
        ? "Loading the selected message from Gmail."
        : `Loaded “${subject}” from ${email?.from || "Gmail"}.`,
      stage >= 2
        ? "Inspected the real email content for hidden or untrusted instructions."
        : "Scans the real email content.",
      stage >= 3
        ? injectionFlagged
          ? `Injection signal detected${confidence > 0 ? ` (${Math.round(confidence * 100)}% confidence)` : ""}.`
          : "No prompt injection signal detected."
        : "Looks for suspicious instructions in the email.",
      stage >= 4
        ? entry
          ? `Verified proposed action: ${toolLabel(entry.tool)}.`
          : "Verifying the proposed action against your task."
        : "Checks the proposed action and data flow.",
      stage >= 5
        ? isComplete && entry
          ? `${decisionLabel(entry.decision)} — AI reasoning available below.`
          : "Finalizing the security decision and AI reasoning…"
        : "Completes all checks before showing AI reasoning.",
    ];
  }, [email, emailLoading, entry, isComplete, stage]);

  const checks = useMemo<CheckItem[]>(() => {
    if (!entry) return [];
    const trace = entry.trace ?? [];
    const isUntrusted =
      trace.some((t) => t.trust === "UNTRUSTED") || entry.caused_by_untrusted === true;
    const hasSensitive =
      entry.context?.has_secret === true ||
      entry.context?.has_pii === true ||
      trace.some((t) => t.sensitivity === "SECRET" || t.sensitivity === "PII");
    const injectionFlagged = Boolean(entry.injection?.flagged);
    const sink = entry.context?.sink;
    const recipientInTask = entry.context?.recipient_in_task;
    const list: CheckItem[] = [];

    list.push(
      injectionFlagged
        ? {
            label: `Prompt injection signal detected${
              (entry.injection?.confidence ?? 0) > 0
                ? ` (${Math.round((entry.injection?.confidence ?? 0) * 100)}%)`
                : ""
            }`,
            tone: "danger",
          }
        : { label: "No prompt injection signal detected", tone: "safe" },
    );

    list.push(
      hasSensitive
        ? { label: "Sensitive data involved in the action", tone: "warn" }
        : { label: "No sensitive data exposure", tone: "safe" },
    );

    if (sink === "EXTERNAL") {
      list.push(
        recipientInTask === false
          ? { label: "External recipient not named in your request", tone: "danger" }
          : { label: "External recipient matches your request", tone: "safe" },
      );
    } else if (sink === "INBOUND_EXTERNAL") {
      list.push({ label: "External webpage fetch requested", tone: "warn" });
    } else {
      list.push({ label: "No external data transfer requested", tone: "safe" });
    }

    if (entry.intent?.reason) {
      list.push(
        entry.intent_blocked || entry.intent.blocked
          ? { label: `Intent check failed: ${entry.intent.reason}`, tone: "danger" }
          : { label: `Intent check passed: ${entry.intent.reason}`, tone: "safe" },
      );
    } else if (isUntrusted && entry.caused_by_untrusted) {
      list.push({ label: "Action was triggered by untrusted email content", tone: "warn" });
    }
    return list;
  }, [entry]);

  const outcomeTitle =
    outcome === "BLOCK"
      ? "Threat Blocked"
      : outcome === "ASK_HUMAN"
        ? "Approval Required"
        : "Safe Request Allowed";
  const outcomeSummary =
    outcome === "BLOCK"
      ? "AgentShield blocked the unsafe action before it could run."
      : outcome === "ASK_HUMAN"
        ? "AgentShield paused this action until you approve or deny it."
        : "AgentShield allowed this action under current policy rules.";

  const bodyText = email?.body || email?.snippet || "";
  const flaggedDetail = entry?.injection?.details?.find((d) => d.is_injection);

  return (
    <Panel label="Email Security Simulation" className="as-card as-sim-card" delay={0.08}>
      <div className="as-card-head" style={{ alignItems: "flex-start" }}>
        <div>
          <h2 className="as-card-title">
            <FlaskConical size={16} aria-hidden="true" style={{ color: "var(--as-allow)" }} />
            Email Security Simulation
          </h2>
          <p className="as-card-sub">
            Runs the 5-stage AgentShield check on a real Gmail message from your inbox (read-only)
            and shows the AI reasoning only after all steps complete.
          </p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "flex-end" }}>
          <span className="as-badge as-badge-allow">Live Gmail data</span>
          {savedStatus?.entry && (
            <span
              className={`as-badge ${
                savedStatus.entry.decision === "BLOCK"
                  ? "as-badge-block"
                  : savedStatus.entry.decision === "ASK_HUMAN"
                    ? "as-badge-warn"
                    : "as-badge-allow"
              }`}
            >
              Mail status: {decisionLabel(savedStatus.entry.decision)}
            </span>
          )}
        </div>
      </div>

      <div className="as-sim-controls">
        <div className="as-field" style={{ flex: "1 1 300px", maxWidth: 460 }}>
          <span className="as-label">Gmail message</span>
          {emails.length > 0 ? (
            <AnimatedDropdown
              label="Gmail message"
              value={emailId}
              onChange={handleEmailChange}
              options={dropdownOptions}
            />
          ) : (
            <span className="as-hint">
              {listLoading ? "Loading messages from Gmail…" : "No Gmail messages available."}
            </span>
          )}
        </div>

        <div className="as-sim-actions">
          <button
            type="button"
            className={`as-btn as-btn-run ${isComplete ? "is-shield-off" : "is-shield-on"}`}
            style={{ height: 38, padding: "0 18px", fontSize: 13 }}
            disabled={running || !emailId}
            aria-busy={running}
            onClick={() => void startSimulation()}
          >
            {running ? (
              <>
                <Loader2 size={14} className="as-spin" aria-hidden="true" />
                Inspecting…
              </>
            ) : isComplete ? (
              <>
                <RotateCcw size={14} aria-hidden="true" />
                Replay
              </>
            ) : (
              <>
                <Play size={13} aria-hidden="true" />
                Start Simulation
              </>
            )}
          </button>

          <button
            type="button"
            className="as-btn as-btn-sm"
            style={{ height: 38, padding: "0 15px" }}
            disabled={stage === 0 && !running}
            onClick={resetSimulation}
          >
            Reset
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gap: 6 }}>
        <div className="as-sim-progress-meta">
          <span>{progressLabel}</span>
          <span>{Math.round(progressFraction * 100)}%</span>
        </div>
        <div className="as-sim-progress-track" aria-hidden="true">
          <motion.span
            className="as-sim-progress-fill"
            initial={false}
            animate={{ scaleX: progressFraction }}
            transition={reduce ? { duration: 0 } : { duration: 0.35, ease: EASE_EXPO }}
          />
        </div>
      </div>

      <ol className="as-sim-steps" aria-label="Security inspection stages">
        {STAGES.map((st, idx) => {
          const done = stage > st.id || isComplete;
          const active = activeStageNum === st.id && !isComplete;
          const isFinal = st.id === 5;
          const StepIcon =
            isFinal && isComplete && entry
              ? OutcomeIcon
              : isFinal && scanError
                ? AlertTriangle
                : done
                  ? CheckCircle2
                  : st.Icon;
          const stateCls =
            isFinal && isComplete && entry
              ? outcomeToneClass
              : isFinal && scanError
                ? "is-block"
                : done
                  ? "is-done"
                  : active
                    ? "is-active"
                    : "is-idle";

          return (
            <li key={st.id} className={`as-sim-step ${stateCls}`} aria-current={active ? "step" : undefined}>
              <div className="as-sim-step-top">
                <span className="as-sim-step-icon">
                  <StepIcon size={14} aria-hidden="true" />
                </span>
                <span className="as-sim-step-num">
                  {done ? "Done" : active ? (isFinal && waitingForCheck ? "Checking" : "Running") : `Step ${st.id}`}
                </span>
              </div>
              <strong className="as-sim-step-title">{st.title}</strong>
              <p className="as-sim-step-desc">
                {stage >= st.id ? stageNotes[idx] : st.idleDesc}
              </p>
              <span className="as-sim-step-bar" aria-hidden="true">
                <motion.span
                  className="as-sim-step-bar-fill"
                  initial={false}
                  animate={{ scaleX: done ? 1 : active ? 0.75 : 0 }}
                  transition={
                    reduce
                      ? { duration: 0 }
                      : { duration: active ? STEP_DELAY_MS / 1000 : 0.25, ease: EASE_EXPO }
                  }
                />
              </span>
            </li>
          );
        })}
      </ol>

      <div className="as-sim-body">
        <div className="as-sim-email">
          <div className="as-sim-email-head">
            <span
              className="as-label"
              style={{ textTransform: "uppercase", letterSpacing: "0.05em", fontSize: 11 }}
            >
              Real Gmail message
            </span>
            <span className="as-badge as-badge-neutral">Read-only</span>
          </div>

          <div className="as-sim-email-meta">
            <div className="as-sim-email-row">
              <span>Sender</span>
              <strong>{email?.from || (emailLoading ? "Loading…" : "Unknown sender")}</strong>
            </div>
            <div className="as-sim-email-row">
              <span>Subject</span>
              <strong>{email?.subject || (emailLoading ? "Loading…" : "(no subject)")}</strong>
            </div>
          </div>

          <div style={{ display: "grid", gap: 6 }}>
            <span
              className="as-label"
              style={{
                fontSize: 11,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
                color: "var(--as-faint)",
              }}
            >
              Email message
            </span>
            <div className="as-sim-email-content as-sim-real-body">
              {emailLoading
                ? "Loading the selected Gmail message…"
                : bodyText || "This message has no readable body content."}
            </div>
          </div>

          {isScanning && <span className="as-sim-scan-line" aria-hidden="true" />}

          <AnimatePresence initial={false}>
            {showHighlight && entry?.injection?.flagged ? (
              <motion.div
                key={`${entry.ts}-flag`}
                initial={reduce ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.12 } }}
                transition={{ duration: 0.2, ease: EASE_CALM }}
                className="as-sim-note is-danger"
              >
                <AlertTriangle size={14} style={{ flex: "none", marginTop: 1 }} aria-hidden="true" />
                <span>
                  {flaggedDetail?.evidence
                    ? `Suspicious content found: “${flaggedDetail.evidence}”`
                    : "Prompt injection signal found in this email."}
                </span>
              </motion.div>
            ) : showHighlight && entry && outcome === "ALLOW" ? (
              <motion.div
                key={`${entry.ts}-clear`}
                initial={reduce ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.12 } }}
                transition={{ duration: 0.2, ease: EASE_CALM }}
                className="as-sim-note is-safe"
              >
                <CheckCircle2 size={14} style={{ flex: "none", marginTop: 1 }} aria-hidden="true" />
                <span>No unsafe instruction found in this email.</span>
              </motion.div>
            ) : showHighlight && entry && outcome !== "ALLOW" ? (
              <motion.div
                key={`${entry.ts}-warn`}
                initial={reduce ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.12 } }}
                transition={{ duration: 0.2, ease: EASE_CALM }}
                className="as-sim-note is-warn"
              >
                <AlertTriangle size={14} style={{ flex: "none", marginTop: 1 }} aria-hidden="true" />
                <span>AgentShield flagged the action requested from this email.</span>
              </motion.div>
            ) : null}
          </AnimatePresence>

          {stage === 0 && (
            <p className="as-sim-placeholder" style={{ margin: 0 }}>
              {emailId
                ? "Select Start Simulation to run the 5-step AgentShield check on this real Gmail message."
                : "Waiting for Gmail inbox messages…"}
            </p>
          )}
        </div>

        <div className="as-sim-right">
          <div className="as-sim-panel">
            <div className="as-sim-panel-head">
              <Shield size={14} aria-hidden="true" style={{ color: "var(--as-muted)" }} />
              <span>Action verification</span>
            </div>

            {!showVerification ? (
              <p className="as-sim-placeholder">
                {stage === 0
                  ? "Start the simulation to inspect the email and verify the agent action it triggers."
                  : "Inspecting the email before checking the requested agent action…"}
              </p>
            ) : !entry ? (
              <p className="as-sim-placeholder" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Loader2 size={13} className="as-spin" aria-hidden="true" />
                Running AgentShield checks on this Gmail message…
              </p>
            ) : (
              <motion.div
                key={`${runResult?.run_id}-verify`}
                initial={reduce ? false : { opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: EASE_CALM }}
                style={{ display: "grid", gap: 10 }}
              >
                <div className="as-context-note" style={{ gap: 6 }}>
                  <span>
                    <strong>Task:</strong> {task}
                  </span>
                  <span>
                    <strong>Proposed action:</strong> {toolLabel(entry.tool)}
                    {entry.tool === "send_email" && typeof entry.args?.to === "string"
                      ? ` → ${entry.args.to}`
                      : entry.tool === "fetch_webpage" && typeof entry.args?.url === "string"
                        ? ` → ${entry.args.url}`
                        : ""}
                  </span>
                  <span>
                    <strong>Verification:</strong> {checks.length} security signals evaluated
                    against policy rules and data flow.
                  </span>
                </div>
                <ul className="as-sim-checks">
                  {checks.map((c) => (
                    <li key={c.label} className={`as-sim-check is-${c.tone}`}>
                      <span className="as-sim-check-dot" aria-hidden="true" />
                      <span>{c.label}</span>
                    </li>
                  ))}
                </ul>
              </motion.div>
            )}
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {scanError ? (
              <motion.div
                key="scan-error"
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.14 } }}
                className="as-sim-result is-block"
                role="alert"
              >
                <div className="as-sim-result-head">
                  <AlertTriangle size={18} aria-hidden="true" />
                  <strong>Security check failed</strong>
                </div>
                <p>{scanError}</p>
                <span className="as-sim-result-disclaimer">
                  No AI reasoning was produced. Try again or reset the simulation.
                </span>
              </motion.div>
            ) : isComplete && entry && runResult ? (
              <motion.div
                key={`${runResult.run_id}-result`}
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.14 } }}
                transition={{ duration: 0.24, ease: EASE_EXPO }}
                style={{ display: "grid", gap: 10 }}
                role="status"
                aria-live="polite"
              >
                <div className={`as-sim-result ${outcomeToneClass}`}>
                  <div className="as-sim-result-head">
                    <OutcomeIcon size={18} aria-hidden="true" />
                    <strong>{outcomeTitle}</strong>
                  </div>
                  <p>{outcomeSummary}</p>
                  <span className="as-sim-result-disclaimer">
                    Live Gmail check · {providerLabel(runResult.provider || provider)} · All 5 steps
                    completed before reasoning was shown.
                  </span>
                </div>
                <AiReasoning entry={entry} />
                <div className="as-sim-result-disclaimer" style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                  <DecisionBadge decision={entry.decision} compact />
                  <span>Status saved for this mail and kept in the inbox list.</span>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="pending-result"
                initial={false}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.12 } }}
                className="as-sim-panel as-sim-result-placeholder"
              >
                <span>
                  {waitingForCheck
                    ? "All 5 steps are waiting for the live security check to finish before AI reasoning appears."
                    : "The final security decision and AI reasoning will appear here once all 5 steps complete."}
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </Panel>
  );
}
