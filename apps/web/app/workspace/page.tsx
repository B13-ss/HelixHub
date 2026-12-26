import Link from "next/link";
import { AnalysisWorkspace } from "@/components/AnalysisWorkspace";

export default function WorkspacePage() {
  return (
    <main className="shell-wide">
      <header className="topbar">
        <Link className="brand" href="/">
          HelixHub
        </Link>
        <nav className="nav-links" aria-label="Primary navigation">
          <Link href="/">Overview</Link>
          <Link href="/#models">Models</Link>
          <Link href="/workspace" className="active">
            Workspace
          </Link>
          <a href="/api/v1/models" target="_blank" rel="noreferrer">
            API
          </a>
        </nav>
        <Link className="btn btn-sm" href="/">
          Back to Overview
        </Link>
      </header>

      <AnalysisWorkspace />

      <footer className="footer">
        <span>HelixHub · Computational Protein Intelligence</span>
        <div className="footer-links">
          <Link href="/">Overview</Link>
          <a href="/api/v1/models" target="_blank" rel="noreferrer">
            Model Registry JSON
          </a>
          <a href="/api/health" target="_blank" rel="noreferrer">
            Health
          </a>
        </div>
      </footer>
    </main>
  );
}
