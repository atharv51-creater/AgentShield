import { Fragment, useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  Mail,
  Pause,
  Play,
  RotateCcw,
  ScanSearch,
  ShieldQuestion,
  type LucideIcon,
} from "lucide-react";
import { EASE_EXPO } from "../motion";

type LinkTone = "warn" | "block" | "allow" | "neutral";

interface SimStep {
  stage: string;
  title: string;
  detail: string;
  icon: LucideIcon;
  nodeClass?: string;
  badges?: { label: string; className: string }[];
  linkTone?: LinkTone;
}

const STEPS: SimStep[] = [
  {
    stage: "1 · What happened?",
    title: "Send email",
    detail: "Requested sending data to an external destination.",
    icon: Mail,
  },
  {
    stage: "2 · Threat signal",
    title: "Possible prompt injection detected",
    detail: "Hidden instruction found in untrusted email content.",
    icon: AlertTriangle,
    nodeClass: "is-untrusted",
    badges: [
      { label: "Untrusted source", className: "as-badge-warn" },
      { label: "Sensitive data", className: "as-badge-block" },
    ],
    linkTone: "warn",
  },
  {
    stage: "3 · Why flagged?",
    title: "External recipient not named in your request",
    detail: "Injection confidence: 99% · Rule R7",
    icon: ScanSearch,
    linkTone: "warn",
  },
  {
    stage: "4 · Action taken",
    title: "Paused for human approval",
    detail: "Paused until you approve or deny.",
    icon: ShieldQuestion,
    nodeClass: "is-decision-ASK_HUMAN",
    linkTone: "warn",
  },
];

const LINK_COLORS: Record<LinkTone, string> = {
  warn: "var(--as-warn)",
  block: "var(--as-block)",
  allow: "var(--as-allow)",
  neutral: "var(--as-muted)",
};

export function CausalLink({
  active,
  tone = "neutral",
  reduce,
  flow = false,
  delay = 0,
}: {
  active: boolean;
  tone?: LinkTone;
  reduce: boolean;
  flow?: boolean;
  delay?: number;
}) {
  return (
    <div
      className={`as-causal-link ${active ? "is-active" : ""}`}
      aria-hidden="true"
      style={{ color: LINK_COLORS[tone] }}
    >
      <svg viewBox="0 0 30 18" preserveAspectRatio="none">
        <motion.line
          x1="2"
          y1="9"
          x2="24"
          y2="9"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          initial={false}
          animate={{ pathLength: active ? 1 : 0, opacity: active ? 0.9 : 0.22 }}
          transition={reduce ? { duration: 0 } : { duration: 0.4, ease: EASE_EXPO, delay }}
        />
        <path
          d="M22 5 L27 9 L22 13"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={active ? 0.9 : 0.22}
        />
        {active && flow && !reduce && (
          <motion.circle
            r="2.4"
            cy="9"
            fill="currentColor"
            initial={{ cx: 3, opacity: 0 }}
            animate={{ cx: [3, 23], opacity: [0, 1, 1, 0] }}
            transition={{ duration: 1.05, repeat: Infinity, ease: "easeInOut", delay }}
          />
        )}
      </svg>
    </div>
  );
}

const STAGE_DELAY_MS = 1200;
const HOLD_DELAY_MS = 2800;
const START_DELAY_MS = 450;

export function CausalSimulation() {
  const reduce = useReducedMotion();
  const [visible, setVisible] = useState(reduce ? STEPS.length : 0);
  const [paused, setPaused] = useState(false);
  const [replayToken, setReplayToken] = useState(0);

  useEffect(() => {
    if (reduce || paused) return undefined;
    const delay =
      visible === 0
        ? START_DELAY_MS
        : visible < STEPS.length
          ? STAGE_DELAY_MS
          : HOLD_DELAY_MS;
    const timer = window.setTimeout(() => {
      setVisible((v) => (v >= STEPS.length ? 0 : v + 1));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [visible, paused, reduce, replayToken]);

  const replay = () => {
    setPaused(false);
    setVisible(reduce ? STEPS.length : 0);
    setReplayToken((n) => n + 1);
  };

  const progress = STEPS.length > 0 ? visible / STEPS.length : 0;
  const activeStage = Math.max(1, Math.min(visible, STEPS.length));
  const progressLabel =
    visible === 0
      ? "Preparing simulated decision…"
      : visible >= STEPS.length
        ? "Simulation complete — paused for human approval"
        : `Tracing decision · step ${activeStage} of ${STEPS.length}`;

  return (
    <div className="as-causal-sim" role="region" aria-label="Animated causal analysis simulation">
      <div className="as-causal-sim-top">
        <div className="as-causal-sim-status">
          <span className="as-badge as-badge-info">Simulated preview</span>
          <span className="as-causal-sim-progress-label">{progressLabel}</span>
        </div>
        <div className="as-causal-sim-controls">
          {!reduce && (
            <button
              type="button"
              className="as-btn as-btn-sm as-causal-sim-btn"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? "Resume simulation" : "Pause simulation"}
            >
              {paused ? (
                <Play size={12} aria-hidden="true" />
              ) : (
                <Pause size={12} aria-hidden="true" />
              )}
              {paused ? "Resume" : "Pause"}
            </button>
          )}
          <button
            type="button"
            className="as-btn as-btn-sm as-causal-sim-btn"
            onClick={replay}
            aria-label="Replay simulation"
          >
            <RotateCcw size={12} aria-hidden="true" />
            Replay
          </button>
        </div>
      </div>

      <div className="as-causal-sim-progress" aria-hidden="true">
        <motion.span
          className="as-causal-sim-progress-fill"
          initial={false}
          animate={{ scaleX: progress }}
          transition={reduce ? { duration: 0 } : { duration: 0.4, ease: EASE_EXPO }}
        />
      </div>

      <div
        className="as-causal-scroll as-scroll"
        tabIndex={0}
        role="region"
        aria-label="Simulated security decision explanation"
      >
        <div className="as-causal-chain">
          {STEPS.map((step, i) => {
            const revealed = visible > i;
            const active = !reduce && !paused && visible === i + 1;
            const Icon = step.icon;
            return (
              <Fragment key={step.stage}>
                {i > 0 && (
                  <CausalLink
                    active={revealed}
                    tone={step.linkTone ?? "warn"}
                    reduce={Boolean(reduce)}
                    flow={revealed && !paused}
                    delay={reduce ? 0 : 0.05}
                  />
                )}
                <motion.div
                  className={`as-causal-node as-causal-sim-node ${step.nodeClass ?? ""} ${
                    active ? "is-active" : ""
                  }`}
                  initial={reduce ? false : { opacity: 0, y: 10, scale: 0.97 }}
                  animate={
                    revealed
                      ? { opacity: 1, y: 0, scale: 1 }
                      : { opacity: 0, y: 10, scale: 0.97 }
                  }
                  transition={
                    reduce ? { duration: 0 } : { duration: 0.34, ease: EASE_EXPO }
                  }
                >
                  <div className="as-causal-sim-node-head">
                    <span className="as-causal-stage">{step.stage}</span>
                    <span className="as-causal-sim-icon" aria-hidden="true">
                      <Icon size={13} />
                    </span>
                  </div>
                  <span className="as-causal-title">{step.title}</span>
                  <span className="as-causal-detail" style={{ fontFamily: "var(--as-font)" }}>
                    {step.detail}
                  </span>
                  {step.badges && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: "auto" }}>
                      {step.badges.map((b) => (
                        <span key={b.label} className={`as-badge ${b.className}`}>
                          {b.label}
                        </span>
                      ))}
                    </div>
                  )}
                  <span className="as-causal-sim-bar" aria-hidden="true">
                    <motion.span
                      initial={false}
                      animate={{ scaleX: revealed ? (active ? 0.7 : 1) : 0 }}
                      transition={
                        reduce
                          ? { duration: 0 }
                          : {
                              duration: active ? STAGE_DELAY_MS / 1000 : 0.25,
                              ease: EASE_EXPO,
                            }
                      }
                    />
                  </span>
                </motion.div>
              </Fragment>
            );
          })}
        </div>
      </div>

      <p className="as-causal-sim-caption">
        <ArrowRight size={12} aria-hidden="true" />
        This animated preview shows how a decision is traced. Run a scenario on the left to inspect
        a real AgentShield decision.
      </p>
    </div>
  );
}
