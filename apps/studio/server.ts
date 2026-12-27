import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'node:path';
import { getRuntimeStatus } from './server/modelRuntime.ts';

const app = express();
const PORT = Number(process.env.PORT || 5173);
const isProd = process.env.NODE_ENV === 'production';

// Security & payload guards
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

async function fetchWithLimit(url: string, maxBytes: number, timeoutMs = 8000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'text/plain, chemical/x-pdb, */*' },
    });
    if (!resp.ok) {
      throw new Error(`Upstream returned HTTP ${resp.status}`);
    }
    const text = await resp.text();
    if (text.length > maxBytes) {
      throw new Error(`Response exceeded ${Math.round(maxBytes / 1024)} KB safety limit.`);
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', version: '1.6.0-alpha', time: new Date().toISOString() });
});

// Truthful runtime & model registry status
app.get('/api/runtime/status', (_req: Request, res: Response) => {
  res.json(getRuntimeStatus());
});

// Allowlisted SSRF-safe UniProt FASTA proxy
app.get('/api/uniprot/:accession', async (req: Request, res: Response) => {
  const rawAcc = String(req.params.accession ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9]{6,10}$/.test(rawAcc)) {
    res.status(400).json({ error: 'Invalid UniProt accession format (expected 6–10 alphanumeric characters, e.g., P0CG48).' });
    return;
  }
  try {
    const fasta = await fetchWithLimit(`https://rest.uniprot.org/uniprotkb/${rawAcc}.fasta`, 512 * 1024);
    if (!fasta.startsWith('>')) {
      res.status(404).json({ error: `UniProt entry '${rawAcc}' returned no FASTA sequence.` });
      return;
    }
    res.json({ accession: rawAcc, source: `https://rest.uniprot.org/uniprotkb/${rawAcc}.fasta`, fasta });
  } catch (err) {
    res.status(502).json({
      error: `Unable to fetch UniProt '${rawAcc}': ${err instanceof Error ? err.message : 'Network error'}.`,
    });
  }
});

// Allowlisted SSRF-safe RCSB PDB / mmCIF proxy
app.get('/api/pdb/:pdbId', async (req: Request, res: Response) => {
  const pdbId = String(req.params.pdbId ?? '').trim().toUpperCase();
  const format = String(req.query.format ?? 'pdb').toLowerCase() === 'cif' ? 'cif' : 'pdb';
  if (!/^[0-9][A-Z0-9]{3}$/.test(pdbId)) {
    res.status(400).json({ error: 'Invalid PDB ID format (expected 4 characters, e.g., 1UBQ or 1CRN).' });
    return;
  }
  const url = `https://files.rcsb.org/download/${pdbId}.${format}`;
  try {
    const content = await fetchWithLimit(url, 3.5 * 1024 * 1024);
    if (!content.trim() || content.toLowerCase().includes('<html')) {
      res.status(404).json({ error: `PDB entry '${pdbId}.${format}' was not found on RCSB.` });
      return;
    }
    res.json({ pdbId, format, source: url, content });
  } catch (err) {
    res.status(502).json({
      error: `Unable to fetch RCSB '${pdbId}.${format}': ${err instanceof Error ? err.message : 'Network error'}.`,
    });
  }
});

// Mount Vite middleware in development or static dist/ in production
async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: process.env.DISABLE_HMR !== 'true' },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HelixHub server running at http://localhost:${PORT} (${isProd ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start HelixHub server:', err);
  process.exit(1);
});
