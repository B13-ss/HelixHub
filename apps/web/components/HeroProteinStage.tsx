"use client";

import { ProteinViewer3D } from "@/components/ProteinViewer3D";
import { PROTEIN_PRESETS } from "@/lib/biophysics-engine";

export function HeroProteinStage() {
  const ubq = PROTEIN_PRESETS[1];
  return (
    <ProteinViewer3D
      pdbData={null}
      sequence={ubq.fasta}
      mutations={ubq.suggestedMutations}
      label="Ubiquitin · P0CG48"
      height={468}
      mode="hero"
    />
  );
}
