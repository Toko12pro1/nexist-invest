import type { Metadata } from "next";
import { Cinzel, IBM_Plex_Sans } from "next/font/google";
import { LanguageProvider } from "@/i18n/LanguageProvider";
import "./globals.css";

const plex = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex",
  display: "swap",
});

const cinzel = Cinzel({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-cinzel",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Nexis Invest — Your money, well managed and invested",
  description:
    "Invest in machines: stakes in companies that fund renewable energy projects across Africa. Deposit by Mobile Money, track every franc, withdraw on clear terms.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // lang is set to the chosen locale on the client by LanguageProvider.
    <html lang="fr" className={`${plex.variable} ${cinzel.variable}`}>
      <body>
        <LanguageProvider>{children}</LanguageProvider>
      </body>
    </html>
  );
}
