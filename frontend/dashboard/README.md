# AgentShield Frontend Dashboard

React + TypeScript + Vite interface for the **AgentShield** AI agent security gateway.

## Developer setup

Clone the redesigned branch and run the frontend:

```bash
git clone -b feature/aashish-ui/ux https://github.com/Incursion-AgentShield/AgentShield.git
cd AgentShield/frontend/dashboard
npm install
npm run dev
```

- `npm install` works without extra flags because `.npmrc` sets `legacy-peer-deps=true` (required by the existing `react-flow-renderer` peer dependency range alongside React 19).
- Start the FastAPI backend separately using the instructions in `../../backend/README.md` (`uvicorn app.main:app --reload`, default `http://localhost:8000`).
- Open the local URL printed by Vite (default **http://localhost:5173**).
- To target a different backend URL, set `VITE_API_BASE` (defaults to `http://localhost:8000`), for example in a local `.env` file:

```env
VITE_API_BASE=http://localhost:8000
```

## Theme behavior

- New visitors start in **Light Theme** by default regardless of OS color-scheme preference.
- Selecting **Dark** or **Light** via the header toggle persists the choice in `localStorage` under `agentshield-color-scheme` and syncs across browser tabs.

## Scripts

```bash
npm run dev      # Start Vite dev server
npm run lint     # Run oxlint
npm run build    # Type-check and build production bundle
npm run preview  # Preview production build locally
```
