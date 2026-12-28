import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PUBLIC_VIEWPORT } from "@/lib/theme-color";

// The page itself is a client component, so its <title> lives here (French, like the server HTML).
export const metadata: Metadata = {
  title: "Connexion",
  description: "Connectez-vous à Nexis Invest avec votre numéro de téléphone et votre mot de passe.",
};

export const viewport = PUBLIC_VIEWPORT;

export default function LoginLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
