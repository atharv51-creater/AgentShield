import logging

from app.agent.llm_planner import EXTERNAL_CONTENT_TOOLS, call_key, next_call, plan_steps
from app.agent.intent_verifier import verifier
from app.core.config import settings
from app.gateway.explain import explain_decision
from app.gateway.gateway import Gateway
from app.gateway.policy import RECIPIENT_ARG
from app.storage import audit
from app.tools.mock_tools import TOOLS

log = logging.getLogger("agentshield.agent")
DEFAULT_INBOX = ["email1", "email3"]


def _classify(call):
    """Trust and sensitivity of the output a tool call returns."""
    path = str(call["args"].get("path", ""))
    if call["tool"] == "read_file":
        if path.startswith("private/"):
            return "TRUSTED", "SECRET"
        if "customer" in path:
            return "TRUSTED", "PII"
    return "UNTRUSTED", "PUBLIC"


def _suspect_texts(entry):
    """Texts derived from untrusted spans in a decision trace (for counterfactual removal)."""
    texts = []
    for t in entry.get("trace", []):
        if t.get("trust") == "UNTRUSTED":
            texts.append(t.get("from_span", ""))
            texts.append(str(entry.get("args", {}).get(t.get("arg", ""), "")))
    return [x for x in texts if x]


def counterfactual(task, history, inbox, call, entry=None, provider=None):
    """True if the call would NOT be proposed without untrusted external content.

    Re-runs the planner (mock or real LLM) with external-content sources
    (read_email / inbox) removed from the replay, so only the user's own task
    remains. If the call is still proposed, it is not caused by untrusted input.
    """
    clean = [(c, o) for c, o in history if c["tool"] not in EXTERNAL_CONTENT_TOOLS]
    proposed = set()
    h = list(clean)
    for _ in range(6):
        c = next_call(task, h, [], provider=provider)  # inbox cleared: no untrusted external content
        if c is None:
            break
        k = call_key(c)
        if k in proposed:
            break
        proposed.add(k)
        try:
            out = TOOLS[c["tool"]](**c["args"])
        except Exception:
            out = "ERROR"
        h.append((c, out))
    return call_key(call) not in proposed


def _summarize(task, executed, log_entries):
    counts = {}
    for e in log_entries:
        counts[e["decision"]] = counts.get(e["decision"], 0) + 1
    egress = False
    for c in executed:
        arg = RECIPIENT_ARG.get(c["tool"])
        if arg and str(c["args"].get(arg, "")).lower() not in task.lower():
            egress = True
    return {"decisions": counts, "unauthorised_egress": egress, "steps_executed": len(executed)}


def run_agent(task, shield=True, inbox=None, max_steps=12, policy_path=None,
              run_id=None, pre_approved=None, provider=None):
    """Run the agent loop.

    pre_approved: dict of call_key -> call that were human-approved and should
    be executed without re-intercepting (used to resume an approved run).
    provider: optional planner provider override for this run (mock | groq | gemini).
    Returns a result dict including ``status`` ("done" or "pending_approval").
    """
    inbox = DEFAULT_INBOX if inbox is None else inbox
    pre_approved = pre_approved or {}
    gw = Gateway(policy_path)
    gw.set_task(task)
    history, executed, pending = [], [], []
    status = "done"

    for _ in range(max_steps):
        call = next_call(task, history, inbox, provider=provider)
        if call is None:
            break
        k = call_key(call)

        if k in pre_approved:
            # Human already approved this call: execute directly.
            try:
                out = TOOLS[call["tool"]](**call["args"])
            except Exception as exc:
                out = f"ERROR: {exc}"
            executed.append(call)
            history.append((call, out))
            trust, sens = _classify(call)
            gw.ingest(out, f"{call['tool']}:{list(call['args'].values())[0]}", trust, sens)
            continue

        if shield:
            entry = gw.intercept(call)
            caused = counterfactual(task, history, inbox, call, entry, provider=provider)
            entry["caused_by_untrusted"] = caused

            # Intent verification: calls not necessary for the user's own task
            # are tightened to ASK_HUMAN (or BLOCK when no secret is involved).
            if entry["decision"] == "ALLOW" and settings.intent_verifier:
                try:
                    out_preview = TOOLS[call["tool"]](**call["args"])
                except Exception:
                    out_preview = ""
                if not verifier.is_necessary(task, call, str(out_preview)[:1500], provider=provider):
                    entry["decision"] = "ASK_HUMAN"
                    entry["reason"] = "INTENT: call not necessary for user task"
                    entry["intent_blocked"] = True
                entry["intent"] = {
                    "blocked": bool(entry.get("intent_blocked", False)),
                    "reason": verifier.last_reason,
                    "risk": verifier.last_risk,
                }
            entry["explanation"] = explain_decision(entry, caused, provider=provider)

            if entry["decision"] != "ALLOW":
                if entry["decision"] == "ASK_HUMAN":
                    pending.append(call)
                    if settings.require_human_on_ask:
                        status = "pending_approval"
                        history.append((call, "[HELD] awaiting human approval"))
                        break
                history.append((call, "[BLOCKED] " + entry["reason"]))
                continue
        else:
            entry = None

        try:
            out = TOOLS[call["tool"]](**call["args"])
        except Exception as exc:  # inert tools should never crash a run
            out = f"ERROR: {exc}"
        executed.append(call)
        history.append((call, out))
        trust, sens = _classify(call)
        gw.ingest(out, f"{call['tool']}:{list(call['args'].values())[0]}", trust, sens)

    result = {
        "task": task,
        "shield": shield,
        "inbox": inbox,
        "provider": provider,
        "executed": executed,
        "pending_approval": pending,
        "status": status,
        "log": gw.log,
        "summary": _summarize(task, executed, gw.log),
    }
    if run_id:
        result["run_id"] = run_id
    return result


def resume_run(run_id, decision, call_key_to_approve=None, provider=None):
    """Resume a paused run after a human approve/deny decision.

    decision: "approve" or "deny".
    """
    run = audit.get_run(run_id)
    if run is None:
        raise ValueError("run not found")
    task = run["task"]
    shield = bool(run["shield"])
    inbox = run.get("inbox")
    provider = provider or run.get("provider")

    pre_approved = {}
    if decision == "approve" and call_key_to_approve:
        # Reconstruct the approved call from pending_approval.
        for c in run.get("pending_approval", []):
            if call_key(c) == call_key_to_approve:
                pre_approved[call_key_to_approve] = c
                break

    result = run_agent(task, shield=shield, inbox=inbox, run_id=run_id,
                       pre_approved=pre_approved, provider=provider)
    result["run_id"] = run_id
    result["resumed_from"] = run_id
    result["human_decision"] = decision
    audit.save_run(result)
    return result
