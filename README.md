# Agentflow (Local Reference)

Agentflow is a local reference implementation for an extensible agent orchestration system. It includes a drag-and-drop workflow canvas, per-node configuration, a chat box for live testing, and a backend API that can publish agent projects as callable endpoints.

## Highlights

- Drag-and-drop workflow builder with node linking
- Node-level configuration (model, temperature, memory, tools, prompts)
- Chat box for interactive testing
- Backend API for project CRUD, runs, and publishing
- Responsive layout for desktop and mobile

## Architecture

- `frontend/`: static web app (HTML/CSS/JS). Runs in any static server.
- `backend/`: Node.js HTTP server. In-memory store for projects and runs.

The frontend works offline with localStorage, and switches to backend mode automatically when the API is online.

## Run Locally

Backend:

```bash
cd backend
node server.js
```

Frontend:

```bash
cd frontend
python -m http.server 5173
```

Then open `http://localhost:5173`.

## API Quickstart

- `GET /api/health`
- `GET /api/projects`
- `POST /api/projects`
- `GET /api/projects/:id`
- `PUT /api/projects/:id`
- `POST /api/projects/:id/run`
- `POST /api/projects/:id/publish`
- `GET /api/projects/:id/export`
- `POST /api/public/:id` (requires `Authorization: Bearer <apiKey>`)

## Extensibility Ideas

- Persist workflows to a database (SQLite/Postgres)
- Add streaming run traces via SSE/WebSocket
- Plug in agent frameworks as node executors
- Add template marketplace and versioned workflows
- Introduce RBAC and multi-tenant API keys
