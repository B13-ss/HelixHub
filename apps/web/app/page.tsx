import Link from "next/link";
import { getModels } from "@/lib/api";
import { SequenceValidator } from "@/components/SequenceValidator";

export default async function Home() {
  const models = await getModels();
  return <main className="shell">
    <nav className="nav">
      <Link className="brand" href="/"><span className="brand-mark">H</span> helixhub</Link>
      <div className="nav-links"><a href="#models">Models</a><a href="#datasets">Datasets</a><Link href="/workspace">Workspace</Link><a href="http://localhost:8000/docs" target="_blank" rel="noreferrer">API ↗</a></div>
    </nav>
    <section className="hero" id="top">
      <div className="eyebrow">The open ecosystem for protein intelligence</div>
      <h1>Biology is complex.<br/><span className="gradient">Your workflow</span><br/>shouldn’t be.</h1>
      <p className="lead">A unified home for protein models, biological datasets, and reproducible computational research. Explore the tools, validate sequences, and build on an open scientific foundation.</p>
      <div className="actions"><Link className="btn primary" href="/workspace">Open workspace →</Link><a className="btn" href="http://localhost:8000/docs" target="_blank" rel="noreferrer">Explore API docs ↗</a></div>
    </section>
    <div className="stats">
      <div className="stat"><strong>01 / PROTEIN</strong><span>Initial scientific focus</span></div>
      <div className="stat"><strong>OPEN CORE</strong><span>Reproducible by design</span></div>
      <div className="stat"><strong>API FIRST</strong><span>Python + web workflows</span></div>
    </div>
    <section>
      <div className="section-head"><div><div className="eyebrow">Platform modules</div><h2>One connected research stack</h2></div><span className="muted">Foundation release · v0.1</span></div>
      <div className="features">
        <article className="feature"><div className="glyph">⌘ / 01</div><h3>helix-py SDK</h3><p>Read FASTA records, normalize sequences, validate inputs, and call the HelixHub API from Python.</p></article>
        <article className="feature" id="models"><div className="glyph">◈ / 02</div><h3>Bio-Models Hub</h3><p>Discover protein language and structure models with task metadata and explicit integration status.</p></article>
        <article className="feature" id="datasets"><div className="glyph">▤ / 03</div><h3>Curated datasets</h3><p>A planned home for versioned datasets, checksums, provenance, citations, and access controls.</p></article>
      </div>
    </section>
    <section id="workbench">
      <div className="section-head"><div><div className="eyebrow">Try the foundation</div><h2>Protein workbench</h2></div><span className="pill">API connected</span></div>
      <div className="workspace">
        <SequenceValidator />
        <div className="panel"><span className="eyebrow">Model catalog / 02</span><h3 style={{ marginTop: 12 }}>Available model entries</h3><p className="muted">Catalog entries are not yet executable inference services.</p>
          {models.length ? models.map(model => <div className="model" key={model.id}><div><strong>{model.name}</strong><small>{model.family} · {model.task}</small></div><span className="pill">Catalog only</span></div>) : <div className="result">Could not reach the API. Start the backend to load the catalog.</div>}
          <p className="muted" style={{ marginTop: 18 }}>Model weights and inference workers will be integrated only after license, hardware, and reproducibility checks.</p>
        </div>
      </div>
    </section>
    <footer className="footer"><span>HELIXHUB · PROTEIN BIOINFORMATICS</span><span>Open science, careful engineering.</span></footer>
  </main>;
}
