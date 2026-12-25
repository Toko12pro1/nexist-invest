import type { Metadata } from "next";
import type { ReactNode } from "react";

// The page itself is a client component, so its <title> lives here (French, like the server HTML).
export const metadata: Metadata = {
  title: "Créer un compte",
  description:
    "Ouvrez un compte Nexis Invest avec votre numéro de téléphone. Dépôts par Mobile Money, montants en FCFA. Investir comporte des risques.",
};

export default function RegisterLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
