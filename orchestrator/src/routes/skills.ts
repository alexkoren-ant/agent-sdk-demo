// Skill routes — manage custom slash-command-style capabilities per conversation.
//
// All mutations are proxied to the active container, which is the source of
// truth while active. The orchestrator's storage is only updated during
// dehydration (when the container's full state is captured).
//
// GET    /api/conversations/:id/skills       — list skills (proxied to container)
// POST   /api/conversations/:id/skills       — upload skill ZIP (proxied to container)
// DELETE /api/conversations/:id/skills/:name — delete a skill (proxied to container)

import { Router, Request } from 'express';
import * as storage from '../services/storage';

const router = Router({ mergeParams: true });

// List skills — proxy to container if active, fall back to storage
router.get('/', async (req: Request<{ id: string }>, res) => {
  const { id } = req.params;
  const pool = req.app.locals.pool;
  const container = pool?.getAssignment(id);

  if (container) {
    try {
      const resp = await fetch(`http://${container.host}:${container.port}/skills`);
      return res.status(resp.status).json(await resp.json());
    } catch {
      // Container unreachable — fall back to storage
    }
  }

  res.json(storage.listSkills(id));
});

// Create skill from ZIP — proxy to container
router.post('/', async (req: Request<{ id: string }>, res) => {
  const { id } = req.params;
  const pool = req.app.locals.pool;
  const container = pool?.getAssignment(id);

  if (!container) {
    return res.status(409).json({ error: 'No active container for this conversation' });
  }

  try {
    const resp = await fetch(`http://${container.host}:${container.port}/skills`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body),
    });
    res.status(resp.status).json(await resp.json());
  } catch (err: any) {
    res.status(502).json({ error: `Container proxy error: ${err.message}` });
  }
});

// Delete skill — proxy to container
router.delete('/:name', async (req: Request<{ id: string; name: string }>, res) => {
  const { id } = req.params;
  const pool = req.app.locals.pool;
  const container = pool?.getAssignment(id);

  if (!container) {
    return res.status(409).json({ error: 'No active container for this conversation' });
  }

  try {
    const resp = await fetch(
      `http://${container.host}:${container.port}/skills/${encodeURIComponent(req.params.name)}`,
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
