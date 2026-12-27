import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import type { RuntimeStatusPayload } from '../../server/modelRuntime';

export function ModelLibraryView() {
  const [status, setStatus] = useState<RuntimeStatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/runtime/status');
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
      setStatus(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to query runtime status.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-6 max-w-[1200px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#F7F7F8]">
            Model Library &amp; Runtime
          </h1>
          <p className="text-sm text-neutral-400 mt-1">
            Truthful capability registry separating validated CPU engines from foundation model adapters that require a Python/PyTorch worker and weights.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#2C2F34] text-xs text-neutral-200 hover:bg-[#17191D]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh hardware probe
        </button>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-md bg-rose-950/50 border border-rose-800/70 px-4 py-3 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {status && (
        <>
          {/* Real Hardware Probe */}
          <div className="grid grid-cols-2 md:grid-cols-4 border border-[#1F2124] rounded-lg bg-[#0D0E10] divide-y md:divide-y-0 md:divide-x divide-[#1F2124]">
            <div className="p-4">
              <div className="text-xs text-neutral-500">Runtime / Arch</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#F7F7F8]">
                Node {status.hardware.nodeVersion}
              </div>
              <div className="text-xs text-neutral-400 font-mono">{status.hardware.platform} · {status.hardware.arch}</div>
            </div>
            <div className="p-4">
              <div className="text-xs text-neutral-500">CPU Cores</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#D1FE17] tabular-nums">
                {status.hardware.cpuCount}
              </div>
              <div className="text-xs text-neutral-400 truncate">{status.hardware.cpuModel}</div>
            </div>
            <div className="p-4">
              <div className="text-xs text-neutral-500">Host Memory (Free / Total)</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#F7F7F8] tabular-nums">
                {status.hardware.freeMemoryGB} / {status.hardware.totalMemoryGB} GB
              </div>
              <div className="text-xs text-neutral-400">Live OS probe</div>
            </div>
            <div className="p-4">
              <div className="text-xs text-neutral-500">GPU Acceleration</div>
              <div className="mt-1 font-mono text-lg font-semibold text-amber-300">
                {status.hardware.gpuAvailable ? 'Detected' : 'CPU-only'}
              </div>
              <div className="text-xs text-neutral-400">No PyTorch CUDA sidecar</div>
            </div>
          </div>

          {/* Model Adapters */}
          <div className="space-y-3">
            {status.adapters.map((adapter) => {
              const isAvail = adapter.status === 'available';
              return (
                <div
                  key={adapter.id}
                  className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 grid grid-cols-1 lg:grid-cols-12 gap-4"
                >
                  <div className="lg:col-span-5 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h2 className="text-sm font-semibold text-[#F7F7F8]">{adapter.name}</h2>
                      <span className={`inline-flex items-center gap-1 text-xs font-mono ${isAvail ? 'text-[#D1FE17]' : 'text-amber-300/90'}`}>
                        {isAvail ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                        {isAvail ? 'Available' : 'Unavailable (worker required)'}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-neutral-500">
                      {adapter.family} · v{adapter.version} · {adapter.license}
                    </div>
                    <p className="text-xs text-neutral-400 leading-relaxed pt-1">{adapter.reason}</p>
                  </div>

                  <div className="lg:col-span-4 space-y-1 text-xs">
                    <div className="text-neutral-500 font-medium">Registered Capabilities</div>
                    <ul className="space-y-0.5 text-neutral-300 list-disc pl-4">
                      {adapter.capabilities.map((c) => <li key={c}>{c}</li>)}
                    </ul>
                  </div>

                  <div className="lg:col-span-3 space-y-1 text-xs font-mono text-neutral-400">
                    <div><span className="text-neutral-500">Target:</span> <span className="font-sans text-neutral-300">{adapter.executionTarget}</span></div>
                    <div><span className="text-neutral-500">Scale:</span> <span className="text-neutral-300">{adapter.parameters}</span></div>
                    <div><span className="text-neutral-500">Memory:</span> <span className="text-neutral-300">{adapter.memoryRequirement}</span></div>
                    <div className="truncate"><span className="text-neutral-500">Source:</span> <span className="text-[#D1FE17]/80">{adapter.upstream}</span></div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
