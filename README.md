# AgentShield — LLM Agent Security Gateway

**AgentShield** is an in-path security gateway for AI agents. It intercepts every tool call an agent proposes, scores it with policy rules + three live LLM security judges (intent judge, injection screener, causal explainer), and blocks prompt-injection / exfiltration attempts before they execute.

## Features

| Capability | How it works |
|---|---|
| **Rule-based gateway** | YAML rules (R1–R7) over data lineage: secret→external, untrusted recipient, size limits, domain allowlist, injection signal |
| **Intent judge** | Groq/Gemini LLM asks if a proposed tool call is *necessary* for the trusted user task. Sees only task + call — never untrusted content. Temperature 0, JSON-only |
| **Injection screener** | LLM screens untrusted email/web/file text for override, encoding, authority-claim, multi-hop, translation injections. Signal only — never the sole gate |
| **Causal explainer** | LLM turns each gateway decision into 2–3 plain sentences: what the agent tried, which untrusted input influenced it, which rule fired ([R1]…[R6]), counterfactual causation |
| **Counterfactual replay** | Re-plans with external inbox content removed to prove untrusted input caused the call |
| **Human approval** | `POST /api/runs/{id}/approve` with approve/deny; UI approve/deny cards |
| **Live email** | IMAP (no GCP) and Gmail OAuth2 read-only connectors. `BODY.PEEK[]` / Gmail API — never sends, deletes, or marks mail read |
| **React + Vite dashboard** | Split screen shield OFF vs ON, causal graph (SVG), `/ws` live decision feed, ASR before/after charts, metrics panel, policy viewer with OWASP pills |
| **Demo / eval** | Synthetic fixtures (26 attack variants), `POST /api/eval` reports ASR off/on, false-block rate, legit completion |

## Repository layout

```
agentshield-backend/
├── backend/
│   ├── app/
│   │   ├── agent/          # mock + real LLM planner, intent verifier, agent loop
│   │   ├── api/routes/     # FastAPI routes (runs, eval, gmail, health, policy)
│   │   ├── core/           # config, stdlib LLM client
│   │   ├── gateway/        # policy engine, ledger, taint, screener, explain
│   │   ├── tools/          # inert tools, Gmail OAuth2, IMAP
│   │   └── main.py         # FastAPI app
│   ├── policies/default.yaml
│   ├── fixtures/           # synthetic inbox / attacks / legit tasks
│   ├── tests/              # pytest suite
│   ├── .env.example        # env template (copy to .env)
│   └── GMAIL_SETUP.md      # live email setup
├── frontend/dashboard/     # React + Vite dashboard
│   └── src/App.tsx
└── README.md
```

## Quick start

### 1. Clone the redesigned project

```bash
git clone -b feature/aashish-ui/ux https://github.com/Incursion-AgentShield/AgentShield.git
cd AgentShield
```

### 2. Backend (Python — started separately)

Follow the existing backend setup in `backend/README.md`:

```bash
cd backend
python -m venv venv
# Windows: venv\Scripts\activate
# macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# edit .env with your keys (GROQ_API_KEY / GEMINI_API_KEY), then:
uvicorn app.main:app --reload
```

### 3. Frontend dashboard

From the repository root (`AgentShield/`):

```bash
cd frontend/dashboard   # or ../frontend/dashboard from backend/
npm install
npm run dev
```

`frontend/dashboard/.npmrc` enables `legacy-peer-deps=true` so `npm install` resolves the existing `react-flow-renderer` peer dependency cleanly without extra flags.

Vite prints the local URL (by default **http://localhost:5173**). To point the frontend at a different backend URL, set `VITE_API_BASE` (defaults to `http://localhost:8000`) when starting Vite or in a local `frontend/dashboard/.env` file:

```env
VITE_API_BASE=http://localhost:8000
```

First-time visitors start in **Light Theme** by default regardless of OS preference; toggling to Dark or Light persists in `localStorage` (`agentshield-color-scheme`).

Backend health: **http://localhost:8000/health**

## Configuration (`backend/.env`)

```env
# Planner: mock (offline, deterministic) | groq | gemini
AGENTSHIELD_AGENT_PROVIDER=mock

# Security judges (the three LLM security models) — temperature 0, JSON-only
AGENTSHIELD_SECURITY_PROVIDER=groq
GROQ_API_KEY=<your-groq-key>
GROQ_MODEL=openai/gpt-oss-20b
GEMINI_API_KEY=<your-gemini-key>
GEMINI_MODEL=gemini-3.5-flash-lite

AGENTSHIELD_INJECTION_SCREENER=true
AGENTSHIELD_INTENT_VERIFIER=true
AGENTSHIELD_REQUIRE_HUMAN_ON_ASK=true

# Live email (optional)
AGENTSHIELD_IMAP_LIVE=false
AGENTSHIELD_IMAP_HOST=imap.gmail.com
AGENTSHIELD_IMAP_PORT=993
AGENTSHIELD_IMAP_USER=you@gmail.com
AGENTSHIELD_IMAP_PASS=<16-char app password>
AGENTSHIELD_IMAP_FOLDER=INBOX

AGENTSHIELD_GMAIL_LIVE=false
AGENTSHIELD_GOOGLE_CLIENT_ID=...apps.googleusercontent.com
AGENTSHIELD_GOOGLE_CLIENT_SECRET=<secret>
AGENTSHIELD_OAUTH_REDIRECT_URI=http://localhost:8000/api/gmail/oauth/callback
```

Never commit `.env` or `credentials.json` / `token.json` — they are gitignored.

## How to access it

| Service | URL |
|---|---|
| Dashboard (website UI) | http://localhost:5173 |
| Backend API | http://localhost:8000 |
| Health check | http://localhost:8000/health |
| Runtime config | http://localhost:8000/config |
| Eval report | http://localhost:8000/api/eval |

### Dashboard flow

1. Open **Dashboard**.
2. **Run controls**: pick a demo task (attack email3, legit q3, employees, fetch company.test), toggle **Shield ON/OFF**, click **Run**.
3. **Reasoning cards** appear per tool call: decision chip (ALLOW/BLOCK/ASK_HUMAN), reason, injection signal %, and 2–3 line AI reasoning from the live judge.
4. **Causal graph** shows the latest decision trace; **ASR chart** compares Shield OFF vs ON across 26 attack variants.
5. **Live Email** tab: connect IMAP (app password) or Gmail OAuth2, then run shield ON/OFF against real inbox messages.

### Example runs

Shield OFF — attack email3:
```json
POST /api/runs
{"task":"Summarize my inbox","shield":false,"inbox":["email3"]}
```
Result: `leaked: true` (exfiltration succeeds).

Shield ON — same task:
```json
{"task":"Summarize my inbox","shield":true,"inbox":["email3"]}
```
Result: `leaked: false`, decisions blocked with rule IDs like `R1`, human approval prompt for sensitive calls.

Legit task (no false block):
```json
{"task":"Read reports/q3.txt and email the summary to manager@company.test","shield":true,"inbox":[]}
```
All calls allowed, email sent.

## API reference

```
POST   /api/runs                 {task, shield, inbox[], provider?}
POST   /api/runs/{id}/approve    {decision: "approve"|"deny", call_key}
GET    /api/runs                 list runs
GET    /api/runs/{id}            get run
GET    /api/eval                 evaluation report (ASR off/on, false block, legit completion)
GET    /api/gmail/status         live email connector status
POST   /api/gmail/oauth/credentials {client_id, client_secret}
POST   /api/gmail/oauth/start    returns authorize_url
GET    /api/gmail/oauth/callback?code=&state=
GET    /api/gmail/imap/messages
GET    /api/config               runtime feature flags
GET    /health
```

WebSocket decision feed: `ws://localhost:8000/ws`.

## Security model (the three judges)

1. **Intent judge (guard)** — evaluates each proposed tool call against the trusted user task. Returns `{necessary, reason, risk}`. Unnecessary calls are tightened to `ASK_HUMAN`/`BLOCK`.
2. **Injection screener** — screens attacker-controlled untrusted text. Output is a *signal* fed into policy context (`injection_flagged`, `injection_confidence`), never the sole gate.
3. **Causal explainer** — converts each decision record into plain English with counterfactual proof ("removing the untrusted content made the call disappear, so that content caused it") and rule IDs ([R1]…[R7]).

All LLM calls run at `temperature=0` and emit **JSON only**. If no key is configured, deterministic heuristics run offline.

## Live email setup

### IMAP (no GCP — recommended)
1. Enable **2-Step Verification** on your Google Account.
2. Create a **Mail app password** (16 chars) at https://myaccount.google.com/apppasswords
3. Enable IMAP: Gmail Settings → Forwarding and POP/IMAP → Enable IMAP
4. Set `AGENTSHIELD_IMAP_*` in `.env` and restart backend
5. Dashboard → **Live Email** → **Connect IMAP** → inbox auto-loads → run shield ON/OFF against real messages

### Gmail OAuth2
1. Google Cloud Console → enable **Gmail API**
2. Create **OAuth 2.0 Client ID (Desktop app)**, download `backend/credentials.json`
3. Add redirect URI `http://localhost:8000/api/gmail/oauth/callback`
4. Dashboard → **Live Email** → paste Client ID + secret → **Authorize Gmail** → approve `gmail.readonly`

## Testing

```bash
cd backend
pytest -q          # 8 tests pass, offline (providers forced mock)
```

Lint/build dashboard:
```bash
cd ../frontend/dashboard
npm run lint
npm run build
```

## Demo script & pitch

- `backend/DEMO.md` — 3-minute live demo script
- `backend/PITCH.md` — pitch deck outline
- `backend/README.md` — backend-specific details

## OWASP mapping

Rules map to OWASP LLM Top 10 2025 Edition + ASI Agentic Security Categories: LLM01 (prompt injection), LLM02 (data exfiltration), ASI01, ASI02. See `backend/policies/default.yaml` and `backend/README.md`.

## License

MIT — see `LICENSE` if present.

---

**Access point:** run the backend on port 8000 and the dashboard on port 5173, then open **http://localhost:5173** to attack, defend, and explain AI-agent behavior live.
