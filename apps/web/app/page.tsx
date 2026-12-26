import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { listModels } from "@/lib/server/helix";
import { SequenceValidator } from "@/components/SequenceValidator";
import { HeroProteinStage } from "@/components/HeroProteinStage";

export const dynamic = "force-dynamic";

export default async function Home() {
  const models = listModels();

  return (
    <main className="shell">
      <header className="topbar">
        <Link className="brand" href="/">
          HelixHub
        </Link>
        <nav className="nav-links" aria-label="Primary navigation">
          <a href="#workbench">Pre-Flight</a>
          <a href="#models">Models</a>
          <a href="#capabilities">Capabilities</a>
          <a href="/api/v1/models" target="_blank" rel="noreferrer">
            API
          </a>
        </nav>
        <Link className="btn btn-primary" href="/workspace">
          Open Workspace
        </Link>
      </header>

      <section className="hero-split">
        <div className="hero-copy">
          <div className="kicker">Open Computational Protein Engineering</div>
          <h1>Precision biophysics meets live 3D molecular inspection.</h1>
          <p className="hero-lead">
            Validate FASTA sequences instantly in the browser, compute exact physicochemical deltas
            and hydropathy profiles, inspect empirical AlphaFold DB coordinates in a hardware-accelerated
            Three.js viewport, and stage point mutations with honest model-adapter reporting.
          </p>
          <div className="hero-actions">
            <Link className="btn btn-primary" href="/workspace">
              Launch 3D Workspace <ArrowRight size={15} />
            </Link>
            <a className="btn" href="#workbench">
              Try Pre-Flight Engine
            </a>
          </div>
          <div className="hero-note">
            <span>Zero-GPU deterministic engine</span>
            <span aria-hidden="true">·</span>
            <span>No synthetic neural scores</span>
            <span aria-hidden="true">·</span>
            <span>MIT License</span>
          </div>
        </div>

        <div className="hero-stage">
          <HeroProteinStage />
        </div>
      </section>

      <section className="metrics-strip" aria-label="Platform specifications">
        <div className="metric-cell">
          <div className="metric-value">
            &lt;1<span className="metric-unit">ms</span>
          </div>
          <div className="metric-label">Client-side validation &amp; biophysics</div>
        </div>
        <div className="metric-cell">
          <div className="metric-value">
            {models.length}<span className="metric-unit">models</span>
          </div>
          <div className="metric-label">Indexed in open registry catalog</div>
        </div>
        <div className="metric-cell">
          <div className="metric-value">
            60<span className="metric-unit">fps</span>
          </div>
          <div className="metric-label">Instanced PBR Three.js molecular stage</div>
        </div>
        <div className="metric-cell">
          <div className="metric-value">
            SHA-256
          </div>
          <div className="metric-label">Content-addressed MSA cache keying</div>
        </div>
      </section>

      <section className="section" id="workbench">
        <div className="section-head">
          <h2>Interactive Pre-Flight &amp; Hydropathy</h2>
          <span className="section-meta">Live deterministic calculation · Kyte-Doolittle &amp; EMBOSS pKa</span>
        </div>
        <SequenceValidator />
      </section>

      <section className="section" id="models">
        <div className="section-head">
          <h2>Model Registry Catalog</h2>
          <span className="section-meta">
            Explicit runtime status · Weights remain unmounted in this environment
          </span>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Model</th>
                <th>Family</th>
                <th>Scale</th>
                <th>License</th>
                <th>Hardware</th>
                <th>Runtime Status</th>
              </tr>
            </thead>
            <tbody>
              {models.map((model) => (
                <tr key={model.id}>
                  <td>
                    <div style={{ fontWeight: 600, color: "var(--text)" }}>{model.name}</div>
                    <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>
                      {model.provider}
                    </div>
                  </td>
                  <td style={{ textTransform: "capitalize" }}>
                    {model.family.replace(/-/g, " ")}
                  </td>
                  <td className="mono-num">{model.parameter_count}</td>
                  <td>{model.license}</td>
                  <td style={{ fontSize: 12.5, color: "var(--muted)" }}>
                    {model.hardware_requirements}
                  </td>
                  <td className="status-warn" style={{ fontSize: 12, whiteSpace: "nowrap" }}>
                    ▲ Weights not mounted
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section" id="capabilities">
        <div className="section-head">
          <h2>Core Architecture</h2>
          <span className="section-meta">Strict separation of deterministic vs. neural evidence</span>
        </div>
        <div className="cap-grid">
          <article className="cap-item">
            <h3>01. Sequence &amp; Biophysics</h3>
            <p>
              Real-time alphabet verification, SHA-256 content addressing, molecular weight,
              isoelectric point bisection, net charge at pH 7, GRAVY, Shannon entropy, and
              exact BLOSUM62 substitution scoring.
            </p>
          </article>
          <article className="cap-item">
            <h3>02. Studio 3D Inspection</h3>
            <p>
              Zero-CDN Three.js PBR rendering with instanced peptide backbones, CPK volume
              spheres, translucent molecular envelopes, spatial Cα contact networks, and
              click-to-stage residue raycasting.
            </p>
          </article>
          <article className="cap-item">
            <h3>03. Scientific Integrity</h3>
            <p>
              Every job separates exact analytical descriptors from computational predictions.
              When neural weights are absent, endpoints report{" "}
              <code>adapter_configured: false</code> with zero synthetic scores.
            </p>
          </article>
        </div>
      </section>

      <footer className="footer">
        <span>HelixHub · Computational Protein Intelligence</span>
        <div className="footer-links">
          <Link href="/workspace">Workspace</Link>
          <a href="/api/v1/models" target="_blank" rel="noreferrer">
            Models JSON
          </a>
          <a href="/api/health" target="_blank" rel="noreferrer">
            Health
          </a>
        </div>
      </footer>
    </main>
  );
}
