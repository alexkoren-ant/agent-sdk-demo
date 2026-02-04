// File routes — manage user-uploaded context files per conversation.
//
// All mutations are proxied to the active container, which is the source of
// truth while active. The orchestrator's storage is only updated during
// dehydration (when the container's full state is captured).
//
// GET    /api/conversations/:id/files       — list files (proxied to container)
// POST   /api/conversations/:id/files       — upload file (proxied to container)
// DELETE /api/conversations/:id/files/:name — delete a file (proxied to container)

import { Router, Request } from 'express';
import * as storage from '../services/storage';

const router = Router({ mergeParams: true });

// List files — proxy to container if active, fall back to storage
router.get('/', async (req: Request<{ id: string }>, res) => {
  const { id } = req.params;
  const pool = req.app.locals.pool;
  const container = pool?.getAssignment(id);

  if (container) {
    try {
      const resp = await fetch(`http://${container.host}:${container.port}/resources`);
      return res.status(resp.status).json(await resp.json());
    } catch {
      // Container unreachable — fall back to storage
    }
  }

  res.json(storage.listFiles(id));
});

// Upload file — proxy to container
router.post('/', async (req: Request<{ id: string }>, res) => {
  const { id } = req.params;
  const pool = req.app.locals.pool;
  const container = pool?.getAssignment(id);

  if (!container) {
    return res.status(409).json({ error: 'No active container for this conversation' });
  }

  try {
    const resp = await fetch(`http://${container.host}:${container.port}/resources`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body),
    });
    res.status(resp.status).json(await resp.json());
  } catch (err: any) {
    res.status(502).json({ error: `Container proxy error: ${err.message}` });
  }
});

// Delete file — proxy to container
router.delete('/:name', async (req: Request<{ id: string; name: string }>, res) => {
  const { id } = req.params;
  const pool = req.app.locals.pool;
  const container = pool?.getAssignment(id);

  if (!container) {
    return res.status(409).json({ error: 'No active container for this conversation' });
  }

  try {
    const resp = await fetch(
      `http://${container.host}:${container.port}/resources/${encodeURIComponent(req.params.name)}`,
      { method: 'DELETE' }
    );
    if (resp.status === 204) {
      return res.status(204).send();
    }
    res.status(resp.status).json(await resp.json());
  } catch (err: any) {
    res.status(502).json({ error: `Container proxy error: ${err.message}` });
  }
});

export default router;
