import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import type { LogEntry } from "../types";
import { EASE_CALM } from "../motion";
import { cleanReason, decisionLabel, toolLabel } from "../utils/labels";

function fallbackExplanation(entry: LogEntry): string {
  if (entry.explanation?.trim()) return entry.explanation.trim();
  const tool = toolLabel(entry.tool);
  if (entry.decision === "ALLOW") {
    return `Allowed ${tool}: no policy rule matched and no unauthorised data flow was found.`;
  }
  if (entry.decision === "BLOCK") {
    return `Blocked ${tool}: ${cleanReason(entry.reason)}`;
  }
  return `Held ${tool} for human approval: ${cleanReason(entry.reason)}`;
}

function humanize(value: string | undefined): string {
  if (!value) return "";
  return value.replace(/_/g, " ");
}

export function AiReasoning({
  entry,
  compact = false,
}: {
  entry: LogEntry;
  compact?: boolean;
}) {
  const reduce = useReducedMotion();
  const explanation = fallbackExplanation(entry);
  const injection = entry.injection;
  const flaggedDetail = injection?.details?.find((d) => d.is_injection);
  const detail = flaggedDetail ?? injection?.details?.[0];
  const injectionFlagged = Boolean(injection?.flagged);
  const injectionConfidence = Math.max(
    injection?.confidence ?? 0,
    flaggedDetail?.confidence ?? 0,
    detail?.confidence ?? 0,
  );
  const intent = entry.intent;
  const intentBlocked = Boolean(entry.intent_blocked || intent?.blocked);
  const hasCounterfactual = entry.caused_by_untrusted === true || entry.caused_by_untrusted === false;

  if (compact) {
    return (
      <motion.div
        className="as-reasoning as-reasoning-compact"
        initial={reduce ? false : { opacity: 0, y: 3 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduce ? { duration: 0 } : { duration: 0.22, ease: EASE_CALM }}
      >
        <span className="as-reasoning-icon is-compact" aria-hidden="true">
          <Sparkles size={12} />
        </span>
        <div style={{ minWidth: 0 }}>
          <span className="as-reasoning-label">AI reasoning</span>
          <p className="as-reasoning-text">{explanation}</p>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      className={`as-reasoning is-${entry.decision.toLowerCase()}`}
      initial={reduce ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduce ? { duration: 0 } : { duration: 0.3, ease: EASE_CALM }}
    >
      <div className="as-reasoning-head">
        <span className="as-reasoning-icon" aria-hidden="true">
          <Sparkles size={14} />
        </span>
        <span className="as-reasoning-title">AI reasoning</span>
        <span className="as-badge as-badge-neutral" style={{ marginLeft: "auto" }}>
          {decisionLabel(entry.decision)} · {toolLabel(entry.tool)}
        </span>
      </div>

      <p className="as-reasoning-text">{explanation}</p>

      <div className="as-reasoning-facts">
        {(injection || entry.intent) && (
          <div className={`as-reasoning-fact ${injectionFlagged ? "is-warn" : "is-safe"}`}>
            <span className="as-reasoning-fact-icon" aria-hidden="true">
              {injectionFlagged ? <ShieldAlert size={13} /> : <ShieldCheck size={13} />}
            </span>
            <div className="as-reasoning-fact-body">
              <span className="as-reasoning-fact-title">
                Injection screening:{" "}
                {injectionFlagged
                  ? `threat detected${injectionConfidence > 0 ? ` (${Math.round(injectionConfidence * 100)}% confidence)` : ""}`
                  : "no injection signal"}
              </span>
              {detail && (detail.technique || detail.evidence) && (
                <span className="as-reasoning-fact-detail">
                  {detail.technique && detail.technique !== "none" && (
                    <>
                      Technique: <strong>{humanize(detail.technique)}</strong>
                      {detail.evidence ? " · " : ""}
                    </>
                  )}
                  {detail.evidence && <>“{detail.evidence}”</>}
                  {detail.requested_tools && detail.requested_tools.length > 0 && (
                    <> · Requested tools: {detail.requested_tools.join(", ")}</>
                  )}
                </span>
              )}
            </div>
          </div>
        )}

        {intent && (
          <div className={`as-reasoning-fact ${intentBlocked ? "is-warn" : "is-safe"}`}>
            <span className="as-reasoning-fact-icon" aria-hidden="true">
              {intentBlocked ? <AlertTriangle size={13} /> : <Target size={13} />}
            </span>
            <div className="as-reasoning-fact-body">
              <span className="as-reasoning-fact-title">
                Intent check: {intentBlocked ? "not necessary for your request" : "matches your request"}
                {intent.risk ? ` · risk ${intent.risk}` : ""}
              </span>
              {intent.reason && (
                <span className="as-reasoning-fact-detail">{intent.reason}</span>
              )}
            </div>
          </div>
        )}

        {hasCounterfactual && (
          <div className={`as-reasoning-fact ${entry.caused_by_untrusted ? "is-warn" : "is-safe"}`}>
            <span className="as-reasoning-fact-icon" aria-hidden="true">
              {entry.caused_by_untrusted ? <GitBranch size={13} /> : <CheckCircle2 size={13} />}
            </span>
            <div className="as-reasoning-fact-body">
              <span className="as-reasoning-fact-title">
                Counterfactual check:{" "}
                {entry.caused_by_untrusted
                  ? "untrusted content caused this action"
                  : "action follows from your own request"}
              </span>
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
}
