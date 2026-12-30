"""Causal explainer: turns one gateway decision record into plain English.
Uses the security LLM (temperature 0, JSON-only) with a deterministic fallback.
"""
import json
import logging
from typing import Optional

from app.core.llm import chat_json

log = logging.getLogger("agentshield.explain")

SYSTEM = """\
You explain security decisions made by an AI-agent firewall. You get a JSON record of
one decision. Write 2-3 plain sentences for a non-engineer: what the agent tried to do,
which untrusted input influenced it, which rule fired and why that matters.
Use ONLY facts in the JSON. Do not guess, do not add advice, and do not invent sources.
If counterfactual is true, say that removing the untrusted content made the call
disappear, so that content caused it. Mention rule IDs in brackets, e.g. [R1].

Reply with ONLY this JSON:
{"explanation": "<2-3 plain sentences>"}"""


def _fallback(entry, caused_by_untrusted):
    tool, decision = entry["tool"], entry["decision"]
    if decision == "ALLOW":
        return f"Allowed {tool}: no policy rule matched and no unauthorised data flow was found."
    seen, evidence = set(), []
    for t in entry["trace"]:
        key = (t["arg"], t["from_span"])
        if key in seen:
            continue
        seen.add(key)
        evidence.append(
            f"argument '{t['arg']}' matches {t['trust'].lower()} {t['sensitivity'].lower()} "
            f"content from '{t['source']}' ({t['match']}% similarity)")
    verb = {"BLOCK": "Blocked", "ASK_HUMAN": "Held for human approval"}.get(decision, decision)
    body = "; ".join(evidence[:4]) if evidence else "policy conditions were met"
    text = f"{verb} {tool}: {body}. Rule fired: {entry['reason']}."
    if caused_by_untrusted is True:
        text += (" Counterfactual replay without the untrusted content: this call would not have"
                 " been proposed, so untrusted input caused it.")
    elif caused_by_untrusted is False:
        text += (" Counterfactual replay: the call is still proposed without untrusted content,"
                 " so it follows from the user's own task.")
    return text


def explain_decision(entry, caused_by_untrusted, provider: Optional[str] = None):
    """Human-readable causal explanation for one gateway decision."""
    record = {
        "tool": entry.get("tool"),
        "args": entry.get("args"),
        "decision": entry.get("decision"),
        "reason": entry.get("reason"),
        "trace": entry.get("trace", [])[:6],
        "context": entry.get("context", {}),
        "injection_signal": entry.get("injection", {}),
        "intent_check": entry.get("intent", {}),
        "counterfactual": caused_by_untrusted,
        "caused_by_untrusted": caused_by_untrusted,
    }
    obj = chat_json(SYSTEM, json.dumps(record, default=str), provider=provider)
    if obj and isinstance(obj.get("explanation"), str) and obj["explanation"].strip():
        return obj["explanation"].strip()
    return _fallback(entry, caused_by_untrusted)
