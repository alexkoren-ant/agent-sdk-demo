# Agent SDK Showcase

> **This is a demo application, not a production chat system.** It exists to showcase the capabilities of the [Claude Agent SDK](https://github.com/anthropics/claude-agent-sdk) — custom tools, skills, hooks, subagents, and per-conversation configuration — with the simplest possible architecture. Most of the code in this repo is **demo infrastructure** (orchestrator, container pool, hydration layer, REST API, React UI) that lets you tweak agent settings at runtime; a real integration is far simpler. The file-based storage, container pool, and hydration layer are intentionally minimal. A real deployment would use a database, proper auth, and a more robust orchestration layer. Use this as a reference for *what the SDK can do*, not as a template for production infrastructure.

Drop in custom tools, skills, hooks, and per-conversation configuration — and the SDK handles the rest.

Each agent in this demo runs in its own Docker container (a great way to host isolated, stateless agents at scale), but the SDK usage itself is what makes this tick.

## Quick Start

**Prerequisites:** Node 20+, Docker

```bash
export ANTHROPIC_API_KEY=sk-ant-...
./start.sh
open http://localhost:3000
```

That's it. `start.sh` builds the container image, compiles the frontend, and starts everything.

## What the SDK Does for You

The heavy lifting in this app is all the SDK. Here's how each feature maps:

### Tools — one declaration, fully wired

Define a tool with a name, description, and typed params. The SDK registers it on the MCP server, makes it callable by Claude, and routes results back automatically:

```typescript
const myTool = tool(
  'my_tool_name',
  'What it does',
  { query: z.string().describe('The search query') },
  async (args) => {
    const result = await doSomething(args.query);
    return { content: [{ type: 'text', text: result }] };
  },
);
```

Add it to the `CUSTOM_TOOLS` array in `container/src/tools.ts` and it just works.

### Skills — slash commands out of the box

Skills are reusable capabilities that Claude can invoke with `/skill-name`. Each skill is a directory under `.claude/skills/{name}/` with a `SKILL.md` describing it. The SDK discovers and loads them automatically — no registration step needed.

### Hooks — observe and react to agent events

Hooks let you tap into the agent lifecycle (tool calls, session start/end, etc.) without modifying agent logic. This demo forwards hook events over WebSocket so the UI can display them in real time.

### System Prompt & CLAUDE.md

- **CLAUDE.md** — project-level instructions the agent reads automatically (keeps its default identity)
- **System Prompt** — replaces the agent's identity entirely

Both are configurable per-conversation, no redeploy needed.

## Demo Complexity vs. Real Usage

In a typical integration, you configure `query()` options — tools, system prompt, hooks, CLAUDE.md — directly in code at build time. There's no runtime UI for changing them. The orchestrator, hydration layer, REST API, and config UI in this repo exist purely so the demo can change agent settings at runtime without redeploying. A minimal agent is just `container/src/agent.ts` + `container/src/tools.ts` — everything else here is hosting scaffolding.

## Project Structure

```
sdk-demo/
├── container/src/
│   ├── tools.ts     # Custom tool definitions (start here!)
│   ├── hooks.ts     # Hook event forwarding
│   ├── agent.ts     # Wires everything together, runs queries
│   └── index.ts     # HTTP + WebSocket server
├── orchestrator/src/
│   ├── index.ts     # Express app + WebSocket proxy
│   ├── pool.ts      # Docker container pool (assign → hydrate → chat → dehydrate)
│   ├── services/    # Hydration, storage, proxy
│   └── routes/      # REST API
├── client/src/      # React frontend (Vite + Tailwind)
└── start.sh         # One-command setup
```

## How Hosting Works (the container layer)

Each conversation is served by a container from a warm pool. When you open a chat, the orchestrator hydrates a container with that conversation's state (config, skills, session history), proxies your WebSocket to the agent inside, and dehydrates it when you disconnect. Containers are stateless between conversations, so any container can serve any conversation — the SDK session resume handles continuity.

### Container Pool Lifecycle

```
                    ┌──────────────────────────────┐
                    │        Container Pool         │
                    │                               │
  assign() ───────►│  idle ──► active ──► warm     │
                    │   ▲         │          │      │
  release() ◄──────│   └─────────┘          │      │
                    │              evict ◄───┘      │
                    └──────────────────────────────┘
```

1. **Idle** — empty container, no conversation loaded
2. **Active** — hydrated with a conversation, WebSocket connected
3. **Warm** — hydrated but no active WebSocket (parked for fast reuse)
4. **Evict** — warm container reassigned to a different conversation (LRU)

### Session Persistence & Resume

The SDK writes session transcripts as JSONL files inside the container at `~/.claude/projects/-workspace/`. When a chat session ends, the orchestrator **dehydrates** these files and saves them on disk:

```
orchestrator/data/conversations/{id}/
├── meta.json       ← conversation name, timestamps, session ID
├── config.json     ← model, system prompt, tools, hooks
├── files/          ← user-uploaded context files
├── skills/         ← custom skill definitions
├── agents/         ← subagent definitions
└── session/        ← JSONL transcripts (from SDK dehydration)
```

When the conversation is opened again (potentially in a different container), the orchestrator **hydrates** the session files back into the container. The SDK's `resume` option then picks up where the conversation left off.

This hydrate/dehydrate pattern is specific to this demo's container-pool architecture — it's not part of the Agent SDK itself. The SDK's built-in session resume just needs the JSONL files to be in the right place (`~/.claude/projects/{project}/`), and this demo handles moving them between containers and persistent storage.

| Variable | Default | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | **Required.** Your Anthropic API key |
| `POOL_SIZE` | `3` | Number of Docker containers in the pool |
| `PORT` | `3000` | Port for the orchestrator/UI |
| `CHECKPOINT_INTERVAL_MS` | `30000` | How often to checkpoint (dehydrate) all containers (ms) |
