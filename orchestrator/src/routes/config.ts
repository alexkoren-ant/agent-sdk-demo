// Config routes — get/update per-conversation configuration.
//
// All mutations are proxied to the active container, which is the source of
// truth while active. The orchestrator's storage is only updated during
// dehydration (when the container's full state is captured).
//
// GET /api/conversations/:id/config  — read current config (proxied to container)
// PUT /api/conversations/:id/config  — update config (proxied to container)

import { Router, Request } from 'express';
import * as storage from '../services/storage';

const router = Router({ mergeParams: true });

// Get config — proxy to container if active, fall back to storage
router.get('/', async (req: Request<{ id: string }>, res) => {
  const { id } = req.params;
  const pool = req.app.locals.pool;
  const container = pool?.getAssignment(id);

  if (container) {
    try {
      const resp = await fetch(`http://${container.host}:${container.port}/config`);
      return res.status(resp.status).json(await resp.json());
    } catch {
      // Container unreachable — fall back to storage
    }
  }

  const config = storage.getConfig(id);
  if (!config) {
    return res.status(404).json({ error: 'Conversation not found' });
  }
  res.json(config);
});

// Update config — proxy to container
router.put('/', async (req: Request<{ id: string }>, res) => {
  const { id } = req.params;
  const pool = req.app.locals.pool;
  const container = pool?.getAssignment(id);

  if (!container) {
    // No active container — update storage directly (will be hydrated on next assignment)
    const existing = storage.getConversation(id);
    if (!existing) {
      return res.status(404).json({ error: 'Conversation not found' });
    }
    const config = storage.updateConfig(id, req.body);
    return res.json(config);
  }

  try {
    const writeResp = await fetch(`http://${container.host}:${container.port}/config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body),
    });
    if (!writeResp.ok) {
      return res.status(writeResp.status).json(await writeResp.json());
    }
    // Re-read the full config so the UI gets back a complete ConversationConfig
    // (the container's PUT returns { ok: true }, not the updated config)
    const readResp = await fetch(`http://${container.host}:${container.port}/config`);
    res.status(readResp.status).json(await readResp.json());
  } catch (err: any) {
    res.status(502).json({ error: `Container proxy error: ${err.message}` });
  }
});

export default router;
