import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, CircleHelp, Cpu, FlaskConical, Play, RefreshCw } from 'lucide-react';
import {
  DatasetValidation,
  helixApi,
  TrainerStatus,
  TrainingJob,
  TrainingRow,
} from '../lib/helixApi';

const DEMO_ROWS: TrainingRow[] = Array.from({ length: 32 }, (_, index) => {
  const alanines = index + 3;
  const sequence = `${'A'.repeat(alanines)}${'G'.repeat(19 - index % 8)}${'V'.repeat(index % 7 + 2)}`;
  return {
    sequence,
    target: Number((alanines * 0.18 - (index % 5) * 0.07).toFixed(3)),
  };
});

function parseCsv(text: string): TrainingRow[] {
  const records: string[][] = [];
  let record: string[] = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"' && quoted && text[index + 1] === '"') {
      value += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === ',' && !quoted) {
      record.push(value.trim());
      value = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      record.push(value.trim());
      if (record.some((cell) => cell !== '')) records.push(record);
      record = [];
      value = '';
    } else {
      value += character;
    }
  }
  if (quoted) throw new Error('CSV contains an unclosed quoted field.');
  record.push(value.trim());
  if (record.some((cell) => cell !== '')) records.push(record);
  if (records.length < 2) throw new Error('CSV needs a header row and at least one data row.');
  const headers = records[0].map((header) => header.trim());
  return records.slice(1).map((cells) => {
    const row: Record<string, string | number> = {};
    headers.forEach((header, index) => {
      const cell = cells[index]?.trim() ?? '';
      if (!cell) return;
      if (header === 'target') {
        const target = Number(cell);
        if (!Number.isFinite(target)) throw new Error('CSV target values must be finite numbers.');
        row[header] = target;
      } else {
        row[header] = cell;
      }
    });
    return row as TrainingRow;
  });
}

function parseDataset(text: string, name: string): TrainingRow[] {
  if (name.toLowerCase().endsWith('.csv')) return parseCsv(text);
  const parsed: unknown = JSON.parse(text);
  const rows = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && 'rows' in parsed
      ? (parsed as { rows: unknown }).rows
      : null;
  if (!Array.isArray(rows)) throw new Error('JSON must be an array of rows or an object containing a rows array.');
  return rows as TrainingRow[];
}

function pretty(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(4) : '—';
}

function lossPoints(
  history: TrainingJob['history'],
  key: 'train_loss' | 'validation_loss',
  min: number,
  max: number,
): Array<{ x: number; y: number }> {
  if (!history.length) return [];
  const values = history.map((point) => point[key]);
  const range = max - min || 1;
  return values
    .map((value, index) => ({
      x: values.length === 1 ? 300 : (index / (values.length - 1)) * 600,
      y: 130 - ((value - min) / range) * 110,
    }))
}

export function TrainingLabView() {
  const [apiKey, setApiKey] = useState('');
  const [trainers, setTrainers] = useState<TrainerStatus[]>([]);
  const [models, setModels] = useState<TrainingJob[]>([]);
  const [rows, setRows] = useState<TrainingRow[]>([]);
  const [datasetName, setDatasetName] = useState('');
  const [validation, setValidation] = useState<DatasetValidation | null>(null);
  const [job, setJob] = useState<TrainingJob | null>(null);
  const [selectedModel, setSelectedModel] = useState('');
  const [task, setTask] = useState<'regression' | 'classification'>('regression');
  const [trainerId, setTrainerId] = useState('ridge_cpu');
  const [splitStrategy, setSplitStrategy] = useState<'random' | 'group'>('random');
  const [groupColumn, setGroupColumn] = useState('sequence_identity_cluster');
  const [seed, setSeed] = useState(17);
  const [l2, setL2] = useState(1);
  const [epochs, setEpochs] = useState(100);
  const [learningRate, setLearningRate] = useState(0.05);
  const [predictionInput, setPredictionInput] = useState('');
  const [predictionKind, setPredictionKind] = useState<'sequence' | 'mutation'>('sequence');
  const [predictionResult, setPredictionResult] = useState<number | null>(null);
  const [predictionWarnings, setPredictionWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState('');
  const [message, setMessage] = useState('');

  const refresh = useCallback(async () => {
    setApiError('');
    try {
      const [trainerResult, modelResult] = await Promise.all([
        helixApi.trainingTrainers(apiKey),
        helixApi.trainingModels(apiKey),
      ]);
      setTrainers(trainerResult.items);
      setModels(modelResult.items);
      setSelectedModel((previous) => previous || modelResult.items[0]?.id || '');
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'FastAPI is unavailable.');
    }
  }, [apiKey]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!job || !['queued', 'running'].includes(job.status)) return;
    const timer = window.setInterval(() => {
      void helixApi.trainingJob(job.id, apiKey)
        .then((updated) => {
          setJob(updated);
          if (['completed', 'failed', 'unavailable'].includes(updated.status)) {
            void refresh();
          }
        })
        .catch((error: unknown) => {
          setApiError(error instanceof Error ? error.message : 'Could not poll training job.');
        });
    }, 1800);
    return () => window.clearInterval(timer);
  }, [job?.id, job?.status, apiKey, refresh]);

  const selectedTrainer = trainers.find((trainer) => trainer.id === trainerId);
  const selectedModelJob = models.find((model) => model.id === selectedModel);
  const resultMetrics = job?.metrics as Record<string, Record<string, number | null>> | undefined;
  const plot = useMemo(() => {
    if (!job?.history.length) return null;
    const values = job.history.flatMap((point) => [point.train_loss, point.validation_loss]);
    const min = Math.min(...values);
    const max = Math.max(...values);
    return {
      train: lossPoints(job.history, 'train_loss', min, max),
      validation: lossPoints(job.history, 'validation_loss', min, max),
    };
  }, [job]);

  async function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setMessage('');
    setValidation(null);
    try {
      const parsedRows = parseDataset(await file.text(), file.name);
      const result = await helixApi.validateTrainingFile(file, apiKey);
      setRows(parsedRows);
      setDatasetName(file.name);
      setValidation(result);
      setMessage(result.valid ? 'Dataset validated; its parsed rows are ready to train.' : 'Dataset validation found issues.');
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Dataset validation failed.');
    } finally {
      setBusy(false);
      event.target.value = '';
    }
  }

  function loadDemo() {
    setRows(DEMO_ROWS);
    setDatasetName('synthetic-demo-sequences.json');
    setValidation(null);
    setMessage('Loaded deterministic synthetic demo data. Targets are illustrative, not experimental measurements.');
  }

  async function launchTraining() {
    setBusy(true);
    setApiError('');
    setMessage('');
    try {
      const created = await helixApi.createTrainingJob({
        dataset: { name: datasetName || 'uploaded dataset', rows },
        config: {
          task,
          trainer_id: trainerId,
          split: {
            strategy: splitStrategy,
            seed,
            group_column: splitStrategy === 'group' ? groupColumn : null,
          },
          l2,
          epochs,
          learning_rate: learningRate,
        },
      }, apiKey);
      setJob(created);
      setMessage('Training job queued. Progress appears only after the worker reports real training steps.');
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Could not create training job.');
    } finally {
      setBusy(false);
    }
  }

  async function runPrediction() {
    if (!selectedModelJob || !predictionInput.trim()) return;
    setBusy(true);
    setApiError('');
    try {
      const row: TrainingRow = predictionKind === 'sequence'
        ? { sequence: predictionInput.trim() }
        : {
            wt_seq: predictionInput.split(/\s+/)[0],
            mutation: predictionInput.split(/\s+/)[1],
          };
      const response = await helixApi.predictWithTrainingModel(selectedModel, [row], apiKey);
      setPredictionResult(response.predictions[0]?.prediction ?? null);
      setPredictionWarnings(response.predictions[0]?.warnings ?? []);
      if (response.predictions[0]?.out_of_distribution) {
        setPredictionWarnings((warnings) => [...warnings, 'Out-of-distribution range warning.']);
      }
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Model prediction failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1240px] space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono uppercase tracking-wide text-[#D1FE17]">Computational prediction</div>
          <h1 className="mt-1 text-2xl font-display font-bold text-[#F7F7F8]">Training Lab</h1>
          <p className="mt-2 max-w-3xl text-sm text-neutral-400">
            Fit CPU models to uploaded protein or mutation datasets. Metrics are computed from this dataset and split;
            they are not experimental evidence or a claim of biological validity.
          </p>
        </div>
        <button type="button" onClick={() => void refresh()} className="inline-flex items-center gap-2 rounded-md border border-[#2C2F34] px-3 py-2 text-xs text-neutral-300 hover:border-[#D1FE17]">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh API status
        </button>
      </header>

      <label className="block max-w-sm text-xs text-neutral-400">
        API key (optional when the local API allows unauthenticated access)
        <input type="password" autoComplete="off" value={apiKey} onChange={(event) => setApiKey(event.target.value)} className="mt-1 w-full rounded-md border border-[#2C2F34] bg-[#0D0E10] px-3 py-2 text-sm text-white" />
      </label>

      {apiError && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-900 bg-red-950/30 p-3 text-sm text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div><strong>FastAPI request failed.</strong> {apiError}</div>
        </div>
      )}
      {message && <p role="status" className="text-sm text-neutral-300">{message}</p>}

      <section className="rounded-xl border border-[#1F2124] bg-[#0D0E10] p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold"><Cpu className="h-4 w-4 text-[#D1FE17]" /> Trainers &amp; Hardware Status</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {trainers.map((trainer) => (
            <div key={trainer.id} className="rounded-lg border border-[#25282C] p-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">{trainer.id === 'ridge_cpu' ? 'Ridge CPU' : 'Frozen ESM-2 probe'}</span>
                <span className={`rounded-full px-2 py-1 text-[11px] ${trainer.available ? 'bg-emerald-950 text-emerald-300' : 'bg-neutral-800 text-neutral-400'}`}>
                  {trainer.status}
                </span>
              </div>
              <p className="mt-1 text-xs text-neutral-400">
                {trainer.available ? 'CPU runtime available.' : trainer.missing_requirements.join('; ')}
              </p>
            </div>
          ))}
          {!trainers.length && !apiError && <p className="text-xs text-neutral-500">Checking API runtime status…</p>}
        </div>
      </section>

      <section className="rounded-xl border border-[#1F2124] bg-[#0D0E10] p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold"><FlaskConical className="h-4 w-4 text-[#D1FE17]" /> Dataset Upload &amp; Validation</h2>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <input type="file" accept=".csv,.json,application/json,text/csv" onChange={(event) => void handleUpload(event)} className="max-w-full text-xs text-neutral-300 file:mr-3 file:rounded-md file:border-0 file:bg-[#D1FE17] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-black" />
          <button type="button" onClick={loadDemo} className="rounded-md border border-[#2C2F34] px-3 py-2 text-xs hover:border-[#D1FE17]">Load synthetic demo dataset</button>
          <span className="text-xs text-neutral-500">{rows.length ? `${rows.length} rows · ${datasetName}` : 'CSV or JSON · max 10,000 rows'}</span>
        </div>
        {datasetName.includes('synthetic-demo') && (
          <p className="mt-3 rounded-md bg-amber-950/40 p-3 text-xs text-amber-200">
            Synthetic demonstration only. Targets are generated illustrative values, not measured protein properties or experimental evidence.
          </p>
        )}
        {validation && (
          <div className="mt-4 rounded-lg border border-[#25282C] p-3 text-xs">
            <div className="flex items-center gap-2">
              {validation.valid ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <AlertCircle className="h-4 w-4 text-amber-400" />}
              <strong>{validation.valid ? 'Validation passed' : 'Validation issues'} · {validation.row_count} rows · {validation.dataset_kind ?? 'unknown dataset type'}</strong>
            </div>
            <p className="mt-1 break-all font-mono text-neutral-500">SHA-256 {validation.dataset_sha256}</p>
            <p className="mt-1 text-neutral-400">Suggested split: {validation.suggested_split}</p>
            {Object.keys(validation.class_balance).length > 0 && (
              <p className="mt-1 text-neutral-400">Binary class balance: {JSON.stringify(validation.class_balance)}</p>
            )}
            {validation.issues.map((issue) => <p key={issue} className="mt-1 text-amber-300">{issue}</p>)}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-[#1F2124] bg-[#0D0E10] p-5">
        <h2 className="text-base font-semibold">Configure &amp; Launch Training</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs text-neutral-400">Trainer
            <select value={trainerId} onChange={(event) => setTrainerId(event.target.value)} className="mt-1 w-full rounded border border-[#2C2F34] bg-[#08090B] p-2 text-white">
              {trainers.map((trainer) => <option key={trainer.id} value={trainer.id}>{trainer.id}</option>)}
            </select>
          </label>
          <label className="text-xs text-neutral-400">Task
            <select value={task} onChange={(event) => setTask(event.target.value as 'regression' | 'classification')} className="mt-1 w-full rounded border border-[#2C2F34] bg-[#08090B] p-2 text-white">
              <option value="regression">Regression</option><option value="classification">Binary classification</option>
            </select>
          </label>
          <label className="text-xs text-neutral-400">Split strategy
            <select value={splitStrategy} onChange={(event) => setSplitStrategy(event.target.value as 'random' | 'group')} className="mt-1 w-full rounded border border-[#2C2F34] bg-[#08090B] p-2 text-white">
              <option value="random">Seeded random / stratified</option><option value="group">Group (homology-aware)</option>
            </select>
          </label>
          {splitStrategy === 'group' && (
            <label className="text-xs text-neutral-400">Group column
              <select value={groupColumn} onChange={(event) => setGroupColumn(event.target.value)} className="mt-1 w-full rounded border border-[#2C2F34] bg-[#08090B] p-2 text-white">
                <option value="sequence_identity_cluster">Sequence identity cluster</option><option value="parent_sequence">Parent sequence</option><option value="uniprot_id">UniProt ID</option>
              </select>
            </label>
          )}
          <label className="text-xs text-neutral-400">Seed
            <input type="number" min="0" value={seed} onChange={(event) => setSeed(Number(event.target.value))} className="mt-1 w-full rounded border border-[#2C2F34] bg-[#08090B] p-2 text-white" />
          </label>
          <label className="text-xs text-neutral-400">L2 regularization
            <input type="number" min="0" step="0.1" value={l2} onChange={(event) => setL2(Number(event.target.value))} className="mt-1 w-full rounded border border-[#2C2F34] bg-[#08090B] p-2 text-white" />
          </label>
          <label className="text-xs text-neutral-400">Max epochs (logistic)
            <input type="number" min="1" max="2000" value={epochs} onChange={(event) => setEpochs(Number(event.target.value))} className="mt-1 w-full rounded border border-[#2C2F34] bg-[#08090B] p-2 text-white" />
          </label>
          <label className="text-xs text-neutral-400">Learning rate
            <input type="number" min="0.0001" max="1" step="0.01" value={learningRate} onChange={(event) => setLearningRate(Number(event.target.value))} className="mt-1 w-full rounded border border-[#2C2F34] bg-[#08090B] p-2 text-white" />
          </label>
        </div>
        {selectedTrainer && !selectedTrainer.available && <p className="mt-3 text-xs text-amber-300">Unavailable: {selectedTrainer.missing_requirements.join('; ')}</p>}
        <button type="button" disabled={busy || !rows.length || !selectedTrainer?.available || Boolean(validation && !validation.valid)} onClick={() => void launchTraining()} className="mt-4 inline-flex items-center gap-2 rounded-md bg-[#D1FE17] px-4 py-2 text-sm font-bold text-black disabled:cursor-not-allowed disabled:opacity-40">
          <Play className="h-4 w-4" /> Launch training job
        </button>
      </section>

      <section className="rounded-xl border border-[#1F2124] bg-[#0D0E10] p-5">
        <h2 className="text-base font-semibold">Training Curve &amp; Held-Out Metrics</h2>
        {job && (
          <>
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-neutral-400">
              <span>Job {job.id}</span><span>Status: {job.status}</span><span>{job.message}</span>
            </div>
            {job.error_message && <p className="mt-2 text-xs text-amber-300">{job.error_message}</p>}
            {job.history.length > 0 && plot && (
              <div className="mt-4">
                <svg viewBox="0 0 600 145" role="img" aria-label="Observed training and validation loss by actual epoch" className="h-40 w-full rounded bg-[#08090B]">
                  <polyline points={plot.train.map((point) => `${point.x},${point.y}`).join(' ')} fill="none" stroke="#D1FE17" strokeWidth="2" />
                  <polyline points={plot.validation.map((point) => `${point.x},${point.y}`).join(' ')} fill="none" stroke="#58A6FF" strokeWidth="2" />
                  {plot.train.map((point, index) => <circle key={`train-${index}`} cx={point.x} cy={point.y} r="3" fill="#D1FE17" />)}
                  {plot.validation.map((point, index) => <circle key={`validation-${index}`} cx={point.x} cy={point.y} r="3" fill="#58A6FF" />)}
                </svg>
                <p className="mt-1 text-xs text-neutral-500"><span className="text-[#D1FE17]">Train</span> · <span className="text-blue-400">Validation</span> · Actual worker-reported epochs only</p>
              </div>
            )}
            {resultMetrics && (
              <div className="mt-4 grid gap-3 md:grid-cols-3">
                {(['train', 'validation', 'test', 'test_baseline'] as const).map((partition) => {
                  const metrics = resultMetrics[partition];
                  if (!metrics) return null;
                  return (
                    <div key={partition} className="rounded-lg border border-[#25282C] p-3">
                      <h3 className="text-xs font-semibold uppercase text-neutral-400">{partition === 'test_baseline' ? 'Constant baseline · test' : `${partition} metrics`}</h3>
                      <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                        {Object.entries(metrics).map(([name, value]) => <div key={name}><span className="text-neutral-500">{name}</span><div className="font-mono text-neutral-200">{pretty(value)}</div></div>)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="mt-3 inline-flex items-center gap-1 text-xs text-amber-300"><CircleHelp className="h-3.5 w-3.5" /> These are dataset-split computational metrics, not experimental evidence or external validation.</p>
          </>
        )}
        {!job && <p className="mt-3 text-xs text-neutral-500">No training job launched in this session.</p>}
      </section>

      <section className="rounded-xl border border-[#1F2124] bg-[#0D0E10] p-5">
        <h2 className="text-base font-semibold">Model Registry &amp; Live Inference</h2>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <select value={selectedModel} onChange={(event) => setSelectedModel(event.target.value)} className="min-w-[220px] rounded border border-[#2C2F34] bg-[#08090B] p-2 text-sm text-white">
            <option value="">Select a completed model</option>
            {models.map((model) => <option key={model.id} value={model.id}>{model.trainer_id} · {model.id.slice(0, 8)}</option>)}
          </select>
          <span className="text-xs text-neutral-500">{models.length} completed model(s)</span>
        </div>
        {selectedModelJob && (
          <>
            <p className="mt-3 break-all font-mono text-xs text-neutral-400">Artifact SHA-256: {selectedModelJob.artifact_sha256 ?? 'unavailable'}</p>
            <pre className="mt-2 max-h-40 overflow-auto rounded bg-[#08090B] p-3 text-[11px] text-neutral-400">{JSON.stringify(selectedModelJob.provenance, null, 2)}</pre>
            <div className="mt-3 flex flex-wrap gap-2">
              <select value={predictionKind} onChange={(event) => setPredictionKind(event.target.value as 'sequence' | 'mutation')} className="rounded border border-[#2C2F34] bg-[#08090B] p-2 text-xs text-white">
                <option value="sequence">Sequence</option><option value="mutation">Mutation probe</option>
              </select>
              <input value={predictionInput} onChange={(event) => setPredictionInput(event.target.value)} placeholder={predictionKind === 'sequence' ? 'Enter protein sequence' : 'WT sequence, then mutation (e.g. ACDE A2V)'} className="min-w-[240px] flex-1 rounded border border-[#2C2F34] bg-[#08090B] p-2 text-xs text-white" />
              <button type="button" disabled={busy || !predictionInput.trim()} onClick={() => void runPrediction()} className="rounded-md border border-[#2C2F34] px-3 py-2 text-xs hover:border-[#D1FE17] disabled:opacity-40">Predict</button>
            </div>
            {predictionResult !== null && <p className="mt-3 text-sm">Prediction: <strong className="font-mono text-[#D1FE17]">{predictionResult.toFixed(5)}</strong> <span className="text-xs text-neutral-500">computational_prediction</span></p>}
            {predictionWarnings.map((warning) => <p key={warning} className="mt-1 text-xs text-amber-300">{warning}</p>)}
          </>
        )}
        {!models.length && <p className="mt-3 text-xs text-neutral-500">Completed models appear here after the API worker trains and persists an artifact.</p>}
      </section>
    </div>
  );
}
