import Link from "next/link";
import { AnalysisWorkspace } from "@/components/AnalysisWorkspace";

export default function WorkspacePage() {
  return (
    <main className="shell">
      <nav className="nav">
        <Link className="brand" href="/">
          <span className="brand-mark">H</span> helixhub
        </Link>
        <div className="nav-links">
          <Link href="/">Home</Link>
          <Link href="/workspace" style={{ color: "var(--cyan)" }}>
            Workspace
          </Link>
          <a href="http://localhost:8000/docs" target="_blank" rel="noreferrer">
            API ↗
          </a>
        </div>
      </nav>

      <header className="wb-header">
        <div>
          <div className="eyebrow">Interactive analysis workbench</div>
          <h1>Protein Analysis Workspace</h1>
          <p className="muted">
            Pre-flight validation, SHA-256 MSA cache lookup, point mutation staging, and worker-ready visualization slots.
          </p>
        </div>
        <span className="pill">v0.1 · API connected</span>
      </header>

      <AnalysisWorkspace />

      <footer className="footer">
        <span>HELIXHUB · PROTEIN BIOINFORMATICS</span>
        <span>Open science, careful engineering.</span>
      </footer>
    </main>
  );
}
