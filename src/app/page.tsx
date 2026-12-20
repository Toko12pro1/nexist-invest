import Link from "next/link";

function Nav() {
  return (
    <nav className="fixed top-0 left-0 right-0 z-50 border-b border-navy-800/80 bg-navy-950/80 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-emerald-600 flex items-center justify-center">
            <span className="text-navy-950 font-heading font-extrabold text-sm">N</span>
          </div>
          <span className="font-heading font-bold text-lg text-white">Nexis<span className="text-emerald-400">Invest</span></span>
        </Link>
        <div className="hidden md:flex items-center gap-8 text-sm text-navy-300">
          <a href="#how-it-works" className="hover:text-white transition-colors">How It Works</a>
          <a href="#machines" className="hover:text-white transition-colors">Machines</a>
          <a href="#earn" className="hover:text-white transition-colors">Earn</a>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/login" className="text-sm font-medium text-navy-200 hover:text-white transition-colors px-4 py-2">
            Sign In
          </Link>
          <Link href="/register" className="btn-primary !py-2 !px-5 text-sm">
            Get Started
          </Link>
        </div>
      </div>
    </nav>
  );
}

function Hero() {
  return (
    <section className="relative pt-32 pb-20 sm:pt-40 sm:pb-28 overflow-hidden">
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 -right-40 w-[600px] h-[600px] rounded-full bg-emerald-500/5 blur-3xl" />
        <div className="absolute top-60 -left-40 w-[500px] h-[500px] rounded-full bg-gold-500/5 blur-3xl" />
      </div>
      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-full px-3 py-1 mb-6">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Platform actively managed
          </div>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-heading font-extrabold text-white leading-[1.1] tracking-tight">
            Put your capital{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-emerald-500">to work</span>
          </h1>
          <p className="mt-6 text-lg sm:text-xl text-navy-300 leading-relaxed max-w-2xl">
            Deploy funds into investment machines with admin-defined returns.
            Track your portfolio, earn through tasks, and withdraw on your terms.
          </p>
          <div className="mt-10 flex flex-col sm:flex-row gap-4">
            <Link href="/register" className="btn-primary text-center text-base">
              Create Your Account
            </Link>
            <a href="#how-it-works" className="btn-secondary text-center text-base">
              See How It Works
            </a>
          </div>
          <div className="mt-12 flex items-center gap-8 text-sm text-navy-400">
            <div className="flex items-center gap-2">
              <svg className="w-4 h-4 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>
              Admin-verified payouts
            </div>
            <div className="flex items-center gap-2">
              <svg className="w-4 h-4 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              Transparent ledger
            </div>
            <div className="hidden sm:flex items-center gap-2">
              <svg className="w-4 h-4 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" /></svg>
              Multiple earning channels
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    {
      number: "01",
      title: "Create & Fund",
      desc: "Register your account, complete verification, and deposit funds through available payment methods.",
      icon: (
        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
    },
    {
      number: "02",
      title: "Pick a Machine",
      desc: "Browse investment machines with different rates, periods, and price tiers set by the platform administrator.",
      icon: (
        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 14.25h13.5m-13.5 0a3 3 0 01-3-3m3 3a3 3 0 100 6h13.5a3 3 0 100-6m-16.5-3a3 3 0 013-3h13.5a3 3 0 013 3m-19.5 0a4.5 4.5 0 01.9-2.7L5.737 5.1a3.375 3.375 0 012.7-1.35h7.126c1.062 0 2.062.5 2.7 1.35l2.587 3.45a4.5 4.5 0 01.9 2.7m0 0a3 3 0 01-3 3m0 3h.008v.008h-.008v-.008zm0-6h.008v.008h-.008v-.008zm-3 6h.008v.008h-.008v-.008zm0-6h.008v.008h-.008v-.008z" />
        </svg>
      ),
    },
    {
      number: "03",
      title: "Earn Returns",
      desc: "Your machine generates returns at the configured rate. Payouts are calculated and authorized by the admin on schedule.",
      icon: (
        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941" />
        </svg>
      ),
    },
    {
      number: "04",
      title: "Withdraw",
      desc: "Request a withdrawal anytime within platform rules. Fees, limits, and conditions are displayed before you confirm.",
      icon: (
        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z" />
        </svg>
      ),
    },
  ];

  return (
    <section id="how-it-works" className="py-20 sm:py-28 border-t border-navy-800/50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-3xl sm:text-4xl font-heading font-bold text-white">How It Works</h2>
          <p className="mt-4 text-navy-300 max-w-xl mx-auto">Four straightforward steps from account creation to your first return.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {steps.map((step) => (
            <div key={step.number} className="card group">
              <div className="flex items-center justify-between mb-6">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                  {step.icon}
                </div>
                <span className="text-sm font-heading font-bold text-navy-600">{step.number}</span>
              </div>
              <h3 className="text-lg font-heading font-bold text-white mb-2">{step.title}</h3>
              <p className="text-sm text-navy-300 leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function MachinePreview() {
  const tiers = [
    { name: "Starter Engine", price: "25 000 FCFA", rate: "2.5%", period: "7 days", accent: "emerald" },
    { name: "Growth Turbine", price: "100 000 FCFA", rate: "4.0%", period: "14 days", accent: "gold" },
    { name: "Elite Reactor", price: "500 000 FCFA", rate: "6.5%", period: "30 days", accent: "emerald" },
  ];

  return (
    <section id="machines" className="py-20 sm:py-28 border-t border-navy-800/50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-3xl sm:text-4xl font-heading font-bold text-white">Investment Machines</h2>
          <p className="mt-4 text-navy-300 max-w-xl mx-auto">Each machine runs at a rate and period defined by the platform. Returns are credited to your wallet after admin-authorized payout.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {tiers.map((tier) => (
            <div key={tier.name} className="card-hover flex flex-col">
              <div className="flex items-center gap-3 mb-6">
                <div className={`w-3 h-3 rounded-full ${tier.accent === "gold" ? "bg-gold-500" : "bg-emerald-500"}`} />
                <h3 className="font-heading font-bold text-white">{tier.name}</h3>
              </div>
              <div className="flex-1 space-y-4">
                <div className="flex justify-between text-sm">
                  <span className="text-navy-400">Price</span>
                  <span className="text-white font-semibold">{tier.price}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-navy-400">Return Rate</span>
                  <span className={tier.accent === "gold" ? "text-gold-400 font-semibold" : "text-emerald-400 font-semibold"}>{tier.rate}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-navy-400">Period</span>
                  <span className="text-white font-semibold">{tier.period}</span>
                </div>
              </div>
              <div className="mt-6 pt-6 border-t border-navy-700/50">
                <p className="text-xs text-navy-400">Rates set by administrator. Past performance is not indicative of future results.</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function EarnSection() {
  return (
    <section id="earn" className="py-20 sm:py-28 border-t border-navy-800/50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-3xl sm:text-4xl font-heading font-bold text-white">More Ways to Earn</h2>
          <p className="mt-4 text-navy-300 max-w-xl mx-auto">Beyond investment machines, grow your balance through tasks, videos, referrals, and provably fair games.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            { title: "Watch & Earn", desc: "View short videos and receive rewards credited directly to your wallet.", icon: "▶" },
            { title: "Complete Tasks", desc: "Finish simple tasks published by the admin and collect your bonus.", icon: "✓" },
            { title: "Refer Friends", desc: "Share your promo code. When someone joins, the code may waive their withdrawal fees.", icon: "→" },
            { title: "Casino Games", desc: "Try provably fair dice and more. All results are verifiable on-chain seeds.", icon: "◇" },
          ].map((item) => (
            <div key={item.title} className="card-hover text-center">
              <div className="w-12 h-12 mx-auto rounded-xl bg-navy-800 border border-navy-600 flex items-center justify-center text-gold-400 text-lg mb-4">
                {item.icon}
              </div>
              <h3 className="font-heading font-bold text-white mb-2">{item.title}</h3>
              <p className="text-sm text-navy-300">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-navy-800/50 py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-emerald-500 to-emerald-600 flex items-center justify-center">
              <span className="text-navy-950 font-heading font-extrabold text-xs">N</span>
            </div>
            <span className="font-heading font-bold text-white">Nexis<span className="text-emerald-400">Invest</span></span>
          </div>
          <p className="text-xs text-navy-500 text-center">
            Investment involves risk. Returns are not guaranteed and depend on platform operations. Please invest responsibly.
          </p>
          <p className="text-xs text-navy-500">© {new Date().getFullYear()} Nexis Invest</p>
        </div>
      </div>
    </footer>
  );
}

export default function LandingPage() {
  return (
    <main>
      <Nav />
      <Hero />
      <HowItWorks />
      <MachinePreview />
      <EarnSection />
      <Footer />
    </main>
  );
}
