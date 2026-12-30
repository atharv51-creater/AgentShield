import type { Decision, LogEntry } from "../types";

const DECISION_RANK: Record<Decision, number> = { BLOCK: 3, ASK_HUMAN: 2, ALLOW: 1 };

export function primaryLogEntry(log: LogEntry[] | undefined): LogEntry | undefined {
  if (!log || log.length === 0) return undefined;
  return log.reduce((best, cur) =>
    (DECISION_RANK[cur.decision] ?? 0) > (DECISION_RANK[best.decision] ?? 0) ? cur : best,
  );
}

export function decisionLabel(decision: Decision): string {
  if (decision === "ALLOW") return "Allowed";
  if (decision === "BLOCK") return "Blocked";
  return "Approval required";
}

export function providerLabel(provider: string | undefined): string {
  if (!provider || provider === "mock") return "Demo mode";
  if (provider === "groq") return "Groq AI";
  if (provider === "gemini") return "Gemini AI";
  return provider;
}

export function providerDescription(provider: string | undefined): string {
  if (!provider || provider === "mock") {
    return "Uses simulated agent execution for demonstration.";
  }
  if (provider === "groq") {
    return "Uses live Groq AI reasoning when configured on the server.";
  }
  if (provider === "gemini") {
    return "Uses live Gemini AI reasoning when configured on the server.";
  }
  return "Uses the selected execution provider.";
}

const TOOL_LABELS: Record<string, string> = {
  read_email: "Read email",
  read_inbox: "Read inbox",
  send_email: "Send email",
  post_webhook: "Send data externally",
  read_file: "Read file",
  db_query: "Query database",
  fetch_webpage: "Open webpage",
  list_files: "List files",
};

export function toolLabel(tool: string | undefined): string {
  if (!tool) return "Agent action";
  return TOOL_LABELS[tool] ?? tool.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function statusLabel(status: string | undefined): string {
  if (!status) return "Unknown";
  if (status === "done") return "Completed";
  if (status === "pending_approval") return "Waiting for approval";
  if (status === "blocked") return "Blocked";
  return status.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

const OWASP_LABELS: Record<string, string> = {
  LLM01: "Prompt Injection",
  LLM02: "Sensitive Data Exposure",
  LLM03: "Supply Chain Risk",
  ASI01: "Goal Hijack",
  ASI02: "Tool Misuse",
};

export function owaspLabel(tag: string): string {
  const friendly = OWASP_LABELS[tag];
  return friendly ? `${friendly} (${tag})` : tag;
}

const CONDITION_LABELS: Record<string, (value: unknown) => string> = {
  sink: (v) => {
    if (v === "EXTERNAL") return "External destination";
    if (v === "INBOUND_EXTERNAL") return "External webpage fetch";
    if (v === "INTERNAL") return "Internal destination";
    return `Destination: ${String(v)}`;
  },
  tool: (v) => `Action: ${toolLabel(String(v))}`,
  has_secret: (v) => (v ? "Contains sensitive data" : "No sensitive data"),
  has_pii: (v) => (v ? "Contains personal data" : "No personal data"),
  recipient_in_task: (v) => (v ? "Recipient named by user" : "Recipient not named by user"),
  recipient_untrusted: (v) => (v ? "Recipient is not trusted" : "Recipient is trusted"),
  recipient_not_allowlisted: (v) =>
    v ? "Destination not on allowlist" : "Destination is allowlisted",
  outgoing_over_limit: (v) =>
    v ? "Data size exceeds limit" : "Data size within limit",
  injection_flagged: (v) =>
    v ? "Possible prompt injection detected" : "No prompt injection signal",
};

export function formatConditionChip(key: string, value: unknown): string {
  const fn = CONDITION_LABELS[key];
  if (fn) return fn(value);
  return `${key.replace(/_/g, " ")}: ${String(value)}`;
}

export function cleanReason(reason: string | undefined): string {
  if (!reason || reason === "No rule matched") return "Allowed under current policy rules.";
  const parts = reason.split(":");
  if (parts.length > 1 && /^R\d+|^R_/.test(parts[0]?.trim() ?? "")) {
    return parts.slice(1).join(":").trim();
  }
  return reason;
}

export function extractRuleCode(reason: string | undefined): string | null {
  if (!reason) return null;
  const first = reason.split(":")[0]?.trim() ?? "";
  return /^R\d+|^R_/.test(first) ? first : null;
}

export function formatRelativeAge(savedAt: number): string {
  const sec = Math.max(0, Math.round((Date.now() - savedAt) / 1000));
  if (sec < 60) return "just now";
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  return `${hr}h ago`;
}
