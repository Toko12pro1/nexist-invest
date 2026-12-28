import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PUBLIC_VIEWPORT } from "@/lib/theme-color";

// The page itself is a client component, so its <title> lives here (French, like the server HTML).
export const metadata: Metadata = {
  title: "Risques et conditions d’investissement",
  description:
    "Votre capital est exposé à un risque de perte. Les rendements ne sont pas garantis. Frais, règles de retrait, durée d’engagement et jeux d’argent chez Nexis Invest.",
};

export const viewport = PUBLIC_VIEWPORT;

export default function RisksLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
