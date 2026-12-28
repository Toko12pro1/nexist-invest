import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PUBLIC_VIEWPORT } from "@/lib/theme-color";

// The page itself is a client component, so its <title> lives here (French, like the server HTML).
export const metadata: Metadata = {
  title: "Politique de confidentialité",
  description:
    "Quelles données Nexis Invest collecte, pourquoi, qui les traite, combien de temps elles sont conservées et comment exercer vos droits.",
};

export const viewport = PUBLIC_VIEWPORT;

export default function PrivacyLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
