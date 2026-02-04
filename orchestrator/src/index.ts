// Orchestrator entry point — the central server that ties everything together.
//
// Responsibilities:
//   1. Serves the React frontend as static files
//   2. Exposes REST API routes for conversation/config/skill/file CRUD
//   3. Manages a pool of Docker containers (see pool.ts)
//   4. Proxies WebSocket connections from the client to the assigned container
//
// WebSocket lifecycle for a chat session:
//   Client connects → pool.assign() picks a container →
//   dehydrate old state (if evicting or warm-matching) →
//   hydrate with conversation state → proxy WebSocket to container →
//   on disconnect: park container (warm) + dehydrate in background

import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import path from 'path';
import { ContainerPool } from './pool';
import { hydrateContainer, dehydrateContainer } from './services/hydration';
import { createContainerProxy } from './services/proxy';
import { getConversation } from './services/storage';
import conversationsRouter from './routes/conversations';
import configRouter from './routes/config';
import skillsRouter from './routes/skills';
import agentsRouter from './routes/agents';
import filesRouter from './routes/files';
import containerFilesRouter from './routes/containerFiles';

const app = express();
app.use(express.json({ limit: '50mb' }));

// Serve frontend static files
const clientDist = path.resolve(__dirname, '../../client/dist');
app.use(express.static(clientDist));

// API routes
app.use('/api/conversations', conversationsRouter);
app.use('/api/conversations/:id/config', configRouter);
app.use('/api/conversations/:id/skills', skillsRouter);
app.use('/api/conversations/:id/agents', agentsRouter);
app.use('/api/conversations/:id/files', filesRouter);
app.use('/api/conversations/:id/container-files', containerFilesRouter);

// Pool
const POOL_SIZE = parseInt(process.env.POOL_SIZE || '3', 10);
const pool = new ContainerPool(POOL_SIZE);
app.locals.pool = pool;

// Pool status endpoint — enriches each container with its conversation name
app.get('/api/pool/status', (_req, res) => {
  const status = pool.getStatus();
  const enriched = {
    ...status,
    containers: status.containers.map(c => {
      if (!c.conversationId) return c;
      const meta = getConversation(c.conversationId);
      return { ...c, conversationName: meta?.name };
    }),
  };
  res.json(enriched);
});

const server = createServer(app);

// WebSocket for chat
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', async (clientWs: WebSocket, req) => {
  // Extract conversation ID from URL: /ws?conversationId=xxx
  const url = new URL(req.url || '', `http://${req.headers.host}`);
  const conversationId = url.searchParams.get('conversationId');

  if (!conversationId) {
    clientWs.send(JSON.stringify({ type: 'result', subtype: 'error', content: 'Missing conversationId' }));
    clientWs.close();
    return;
  }

  console.log(`Chat WS opened for conversation ${conversationId}`);

  let assigned = false;
  try {
    // Assign container from pool (may return a warm match, idle, or evicted container)
    const result = await pool.assign(conversationId);
    assigned = true;

    // Dehydrate before re-hydrating: save session state so it survives the workspace wipe.
    // For evictions this saves the *old* conversation; for warm matches it saves the *current* one.
    if (result.evict) {
      await dehydrateContainer(result.container, result.evict.conversationId);
    } else if (result.needsHydration && result.container.conversationId === conversationId) {
      // Warm match — container already has this conversation's state, pull it back first
      await dehydrateContainer(result.container, conversationId);
    }

    // Hydrate container with conversation state (always, to pick up config changes)
    if (result.needsHydration) {
      await hydrateContainer(result.container, conversationId);
    }

    // Create proxy to container
    const containerWs = createContainerProxy(clientWs, result.container);

    // Handle client disconnect — park immediately, then dehydrate in the background.
    // Parking first is critical: it flips the container to "warm" so the next
    // assign() can see it for eviction.  Without this, a quick chat-switch races
    // against the async dehydration and finds zero warm containers, triggering
    // an unnecessary scale-up.  Dehydration is idempotent, so if eviction runs
    // its own dehydrate before ours finishes that's safe.
    clientWs.on('close', async () => {
      console.log(`Chat WS closed for conversation ${conversationId}`);
      if (containerWs.readyState === WebSocket.OPEN) {
        containerWs.close();
      }
      pool.park(conversationId);
      try {
        await dehydrateContainer(result.container, conversationId);
      } catch (err: any) {
        console.error(`Dehydration on close failed for ${conversationId}:`, err.message);
      }
    });
  } catch (err: any) {
    console.error(`Chat setup error:`, err.message);
    // If assign succeeded but something after it failed (hydration, proxy),
    // release the container back to idle — otherwise it's stuck in "active" forever.
    if (assigned) {
      pool.release(conversationId);
    }
    clientWs.send(JSON.stringify({
      type: 'result',
      subtype: 'error',
      content: `Failed to start chat: ${err.message}`,
    }));
    clientWs.close();
  }
});

// SPA fallback
app.get('*', (_req, res) => {
  res.sendFile(path.join(clientDist, 'index.html'));
});

const PORT = parseInt(process.env.PORT || '3000', 10);

// --- Dev-only periodic checkpointing ---
// In a production system you'd persist state to a database continuously.
// Here we periodically dehydrate all assigned containers so that conversation
// state survives unexpected crashes (SIGKILL, OOM, power loss). This is a
// simple safety net for development — not a production persistence strategy.
const CHECKPOINT_INTERVAL_MS = parseInt(process.env.CHECKPOINT_INTERVAL_MS || '30000', 10);
let checkpointTimer: ReturnType<typeof setInterval> | undefined;

async function checkpointAll(): Promise<void> {
  const assigned = pool.getAssignedContainers();
  if (assigned.length === 0) return;

  console.log(`[checkpoint] Dehydrating ${assigned.length} container(s)...`);
  const results = await Promise.allSettled(
    assigned.map(({ container, conversationId }) =>
      dehydrateContainer(container, conversationId)
    )
  );
  const failed = results.filter(r => r.status === 'rejected');
  if (failed.length) {
    console.error(`[checkpoint] ${failed.length} dehydration(s) failed`);
  }
}

async function start() {
  try {
    await pool.initialize();
  } catch (err: any) {
    console.error(`Pool initialization failed: ${err.message}`);
    console.log('Starting without container pool. Chat will not work until containers are available.');
  }

  // Start periodic checkpointing (dev safety net)
  checkpointTimer = setInterval(checkpointAll, CHECKPOINT_INTERVAL_MS);
  console.log(`[checkpoint] Periodic dehydration every ${CHECKPOINT_INTERVAL_MS / 1000}s`);

  server.listen(PORT, () => {
    console.log(`Orchestrator listening on http://localhost:${PORT}`);
  });
}

// Graceful shutdown — dehydrate everything before stopping containers.
async function gracefulShutdown() {
  if (checkpointTimer) clearInterval(checkpointTimer);
  console.log('Dehydrating all containers before shutdown...');
  await checkpointAll();
  await pool.shutdown();
  process.exit(0);
}

process.on('SIGINT', async () => {
  console.log('\nShutting down...');
  await gracefulShutdown();
});

process.on('SIGTERM', async () => {
  await gracefulShutdown();
});

start();
