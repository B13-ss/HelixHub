import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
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

// Shared Gemini client (server-side only; User-Agent telemetry header set per SDK guide)
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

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
  res.json({ status: 'ok', version: '1.4.0-rc1', time: new Date().toISOString() });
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

// Evidence-grounded AI Research Copilot (server-side Gemini Interactions API + Google Search grounding)
interface CopilotRequestBody {
  question?: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  context?: Record<string, unknown>;
}

app.post('/api/copilot', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as CopilotRequestBody;
  const question = typeof body.question === 'string' ? body.question.trim() : '';
  if (!question) {
    res.status(400).json({ error: 'Please enter a research question.' });
    return;
  }
  if (question.length > 2000) {
    res.status(400).json({ error: 'Question must be 2000 characters or fewer.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'AI Research Copilot is unavailable because GEMINI_API_KEY is not configured in Settings > Secrets.',
    });
    return;
  }

  const contextJson = JSON.stringify(body.context ?? {}, null, 2).slice(0, 14000);
  const historyLines = Array.isArray(body.history)
    ? body.history
        .slice(-6)
        .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.text === 'string')
        .map((h) => `${h.role === 'user' ? 'Researcher' : 'Copilot'}: ${h.text.slice(0, 1200)}`)
        .join('\n\n')
    : '';

  const systemInstruction = `You are the HelixHub Scientific AI Research Copilot.
Rules (strict, non-negotiable):
1. Ground every numerical claim about the user's current protein, mutation, alignment, or structure strictly in the PROVIDED COMPUTED ANALYSIS CONTEXT below. Never invent computed numbers, embeddings, pLDDT scores, or experimental results.
2. Clearly distinguish between: (a) deterministic biophysical/sequence metrics computed in HelixHub, (b) computational predictions or limitations (note explicitly that ESM-2/ESMC/AlphaFold weights are NOT running in this runtime), and (c) peer-reviewed literature evidence retrieved via Google Search.
3. Never fabricate citations, DOIs, or PMIDs. Only reference literature verified through search grounding.
4. Be concise, rigorous, structured with clear Markdown headings/bullets, and suggest concrete testable follow-up analyses.
5. Explicitly state relevant methodological limitations and uncertainty.`;

  const prompt = [
    `### Provided Computed Analysis Context (JSON)\n\`\`\`json\n${contextJson}\n\`\`\``,
    historyLines ? `### Recent Conversation\n${historyLines}` : '',
    `### Current Researcher Question\n${question}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: systemInstruction,
      tools: [{ type: 'google_search' }],
      store: false,
    });

    const answer = interaction.output_text?.trim();
    if (!answer) {
      res.status(502).json({ error: 'Model returned an empty response. Please rephrase your question.' });
      return;
    }

    const sourcesMap = new Map<string, { url: string; title?: string }>();
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url) {
                try {
                  const parsedUrl = new URL(ann.url);
                  if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
                    if (!sourcesMap.has(ann.url)) {
                      sourcesMap.set(ann.url, { url: ann.url, title: ann.title });
                    }
                  }
                } catch {
                  // Ignore malformed URLs
                }
              }
            }
          }
        }
      }
    }

    res.json({
      answer,
      model: 'gemini-helium',
      groundedSources: Array.from(sourcesMap.values()),
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();
    let status = 502;
    let userMsg = `Copilot request failed: ${msg}`;
    if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
      status = 403;
      userMsg = 'Please verify your Gemini API key in Settings > Secrets.';
    } else if (lower.includes('429') || lower.includes('resource_exhausted')) {
      status = 429;
      userMsg = 'API quota reached. Please try again shortly or check Settings > Secrets.';
    }
    res.status(status).json({ error: userMsg });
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
