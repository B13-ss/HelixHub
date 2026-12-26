import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HelixHub — Protein Intelligence",
  description: "An open ecosystem for protein bioinformatics and biological AI.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
