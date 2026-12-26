import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HelixHub — Computational Protein Intelligence",
  description:
    "Deterministic sequence biophysics, interactive 3D molecular inspection, and reproducible protein engineering workflows.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
