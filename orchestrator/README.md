# orchestrator/

The central server that manages the Docker container pool, serves the frontend, and proxies chat connections.

## Key Files

- **`src/index.ts`** — Express app setup, WebSocket proxy, pool initialization, and graceful shutdown.
- **`src/pool.ts`** — Docker container pool: create, assign, release, and clean up containers.
- **`src/services/hydration.ts`** — Hydrate containers with conversation state; dehydrate state back out.
- **`src/services/storage.ts`** — File-based persistence for conversations, configs, skills, and session data.
- **`src/services/proxy.ts`** — WebSocket proxy between the client and container.

## API Routes

| Route | Description |
|---|---|
| `GET /api/pool/status` | Container pool status |
| `/api/conversations` | CRUD for conversations |
| `/api/conversations/:id/config` | Per-conversation config (model, prompt, tools, hooks) |
| `/api/conversations/:id/skills` | Skill management |
| `/api/conversations/:id/files` | Context file uploads |
| `/api/conversations/:id/container-files` | Browse files inside the container |
| `WS /ws?conversationId=xxx` | Chat WebSocket (proxied to container) |

## Data Storage

Conversation data is stored in `data/conversations/{id}/` with:
- `meta.json` — Name, timestamps, session ID
- `config.json` — Model, system prompt, tools, hooks
- `files/` — User-uploaded context files
- `skills/` — Skill definitions
- `session/` — Claude session transcripts (for resume)
