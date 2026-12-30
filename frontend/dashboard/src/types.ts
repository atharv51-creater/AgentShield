export type ViewTab = "dashboard" | "policy" | "live";

export type Decision = "ALLOW" | "BLOCK" | "ASK_HUMAN";

export type WsStatus = "connecting" | "connected" | "disconnected" | "error";

export interface TraceItem {
  arg?: string;
  from_span?: string;
  source?: string;
  trust?: string;
  sensitivity?: string;
  match?: number;
}

export interface InjectionDetail {
  arg?: string;
  source?: string;
  is_injection?: boolean;
  confidence?: number;
  technique?: string;
  evidence?: string;
  requested_tools?: string[];
}

export interface LogEntry {
  ts: number;
  tool: string;
  args: Record<string, unknown>;
  decision: Decision;
  reason: string;
  context?: Record<string, unknown>;
  trace?: TraceItem[];
  latency_ms: number;
  caused_by_untrusted?: boolean;
  intent_blocked?: boolean;
  explanation?: string;
  intent?: {
    blocked?: boolean;
    reason?: string;
    risk?: string;
  };
  injection?: {
    flagged: boolean;
    confidence: number;
    details?: InjectionDetail[];
  };
  run_id?: string;
  resumed?: boolean;
  pending_approval?: PendingCall[];
}

export interface PendingCall {
  tool: string;
  args: Record<string, unknown>;
}

export interface RunResult {
  run_id: string;
  task: string;
  shield: boolean;
  inbox: string[];
  status: string;
  executed: PendingCall[];
  pending_approval: PendingCall[];
  log: LogEntry[];
  summary?: {
    decisions?: Partial<Record<Decision, number>>;
    unauthorised_egress?: boolean;
    steps_executed?: number;
  };
  provider?: string;
}

export interface MailScanResult {
  run: RunResult;
  entry?: LogEntry;
  scannedAt: number;
}

export interface EvalMetrics {
  attack_variants: number;
  legit_tasks?: number;
  asr_shield_off: number;
  asr_shield_on: number;
  false_block_rate: number;
  legit_completion_rate: number;
  avg_gateway_latency_ms: number;
  owasp_edition?: string;
  blocks_by_rule?: Record<string, number>;
}

export interface PolicyRule {
  id: string;
  name: string;
  owasp: string;
  if: Record<string, unknown>;
  then: Decision;
}

export interface ConfigData {
  agent_provider?: string;
  security_provider?: string;
  injection_screener?: boolean;
  groq_key_present?: boolean;
  gemini_key_present?: boolean;
  gmail_live?: boolean;
  intent_verifier?: boolean;
  require_human_on_ask?: boolean;
  owasp_edition?: string;
}

export interface GmailStatus {
  gmail?: {
    live?: boolean;
    available?: boolean;
    user?: string;
    client_id?: string;
    client_secret_present?: boolean;
    redirect_uri?: string;
    token_present?: boolean;
  };
  imap?: {
    live?: boolean;
    available?: boolean;
    connected?: boolean;
    error?: string;
    host?: string;
    port?: number;
    user?: string;
  };
}

export interface GmailMessageSummary {
  id: string;
  subject?: string;
  from?: string;
  snippet?: string;
}

export interface GmailMessage extends GmailMessageSummary {
  body?: string;
}

export interface ToastItem {
  id: number;
  text: string;
  tone?: "ok" | "error";
}
