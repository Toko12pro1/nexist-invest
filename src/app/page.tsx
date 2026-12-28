import SkipLink from "@/components/SkipLink";
import ClosingCta from "@/components/landing/ClosingCta";
import { getActiveMachines, getSupportContact } from "@/components/landing/data";
import EarnMore from "@/components/landing/EarnMore";
import Faq from "@/components/landing/Faq";
import Footer from "@/components/landing/Footer";
import Header from "@/components/landing/Header";
import Hero from "@/components/landing/Hero";
import Machines from "@/components/landing/Machines";
import MoneyFlow from "@/components/landing/MoneyFlow";
import RenewableEnergy from "@/components/landing/RenewableEnergy";
import Simulator from "@/components/landing/Simulator";
import TrustStrip from "@/components/landing/TrustStrip";
import { PUBLIC_VIEWPORT } from "@/lib/theme-color";

export const revalidate = 300;

export const viewport = PUBLIC_VIEWPORT;

export default async function HomePage() {
  const [machines, supportContact] = await Promise.all([getActiveMachines(), getSupportContact()]);

  return (
    <div className="theme-light theme-public min-h-screen overflow-x-clip">
      <SkipLink />
      <Header />
      <main id="main">
        <Hero />
        <TrustStrip />
        <MoneyFlow />
        <Machines machines={machines} />
        <Simulator machines={machines} />
        <RenewableEnergy example={machines[0]} />
        <EarnMore />
        <Faq />
        <ClosingCta />
      </main>
      <Footer supportContact={supportContact} />
    </div>
  );
}
