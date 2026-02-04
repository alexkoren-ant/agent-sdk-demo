// Container file routes — browse and download files from inside a running container.
//
// GET /api/conversations/:id/container-files               — file tree of /workspace/
// GET /api/conversations/:id/container-files/download/:path — download a specific file
//
// These endpoints proxy requests to the container's /files and /files/download
// endpoints. Useful for inspecting what the agent created or viewing output files.

import { Router, Request } from 'express';

const router = Router({ mergeParams: true });

router.get('/', async (req: Request<{ id: string }>, res) => {
  const { id } = req.params;
  const pool = req.app.locals.pool;
  const container = pool?.getAssignment(id);

  if (!container) {
    return res.json({ tree: null, message: 'No active container for this conversation' });
  }

  try {
    const containerRes = await fetch(`http://${container.host}:${container.port}/files`);
    const data = await containerRes.json();
    res.json(data);
  } catch (err: any) {
    res.json({ tree: null, message: `Failed to reach container: ${err.message}` });
  }
});

router.get('/download/:filePath(*)', async (req: Request<{ id: string; filePath: string }>, res) => {
  const { id } = req.params;
  const pool = req.app.locals.pool;
  const container = pool?.getAssignment(id);

  if (!container) {
    return res.status(404).send('No active container');
  }

  try {
    const containerRes = await fetch(`http://${container.host}:${container.port}/files/download/${req.params.filePath}`);
    if (!containerRes.ok) return res.status(containerRes.status).send(await containerRes.text());

    res.set('Content-Type', containerRes.headers.get('content-type') || 'application/octet-stream');
    const cd = containerRes.headers.get('content-disposition');
    if (cd) res.set('Content-Disposition', cd);

    const buffer = Buffer.from(await containerRes.arrayBuffer());
    res.send(buffer);
  } catch (err: any) {
    res.status(500).send(`Failed to download file: ${err.message}`);
  }
});

export default router;
