import type { Namespace } from "../dictionaries";

/**
 * Public landing page copy, one group per section.
 *
 * Financial and legal wording is load-bearing: "capital is at risk", "not
 * guaranteed" and "an estimate, not a promise" must keep the same force in
 * every locale. Never soften them, and never add a claim, figure or partner
 * that is not already in the English source.
 *
 * Formal register everywhere (fr vous, de Sie, es usted, it lei).
 * FCFA, Mobile Money and Nexis Invest stay untranslated.
 */
export const landing: Namespace = {
  en: {
    header: {
      homeAria: "Nexis Invest, home",
      navMain: "Main",
      navMobile: "Mobile",
      openMenu: "Open menu",
      closeMenu: "Close menu",
    },

    /** Cycle wording, shared by the machine cards and the payout example. */
    cycle: {
      daily: "every day",
      every: "every {days} days",
      one: "{count} cycle",
      other: "{count} cycles",
    },

    hero: {
      eyebrow: "Renewable-energy investing, in FCFA",
      title: "Your money, well managed and invested.",
      lede: "Each Nexis machine is a stake in a company that funds solar, wind, hydro and biogas projects. Those projects’ earnings pay your machine cycle after cycle, and every franc is recorded on your ledger.",
      seeHow: "See how it works",
      badgeDeposits: "Deposits by Mobile Money",
      badgePaid: "Paid in FCFA",
      badgeLedger: "Every franc on your ledger",
      imageAlt: "A large array of solar panels in full sun",
      figcaption: "Account screens shown for illustration only.",
      card: {
        payoutCredited: "Payout credited",
        onInvested: "on {amount} invested",
        machineCycle: "Solar machine · cycle {cycle}",
        onLedger: "On ledger",
        windMachine: "Wind machine",
        termProgress: "Term progress",
        cycleOf: "Cycle {current} of {total}",
        nextPayout: "Next payout in {days} days",
        active: "Active",
      },
    },

    trust: {
      aria: "Our commitments",
      deposits: {
        title: "Mobile Money & bank deposits",
        text: "Fund your wallet the way you already pay. Each deposit is checked and confirmed by our team.",
      },
      fees: {
        title: "Fees shown before you confirm",
        text: "Any withdrawal fee is calculated and displayed before you commit, never discovered afterwards.",
      },
      ledger: {
        title: "A full ledger of every transaction",
        text: "Deposits, purchases, payouts and withdrawals each leave a dated line with your balance after it.",
      },
      review: {
        title: "Withdrawals reviewed by a person",
        text: "A member of our team reviews every withdrawal request before the money is sent to you.",
      },
      zone: "Built for the franc CFA zone",
      countries: {
        cameroon: "Cameroon",
        ivoryCoast: "Côte d’Ivoire",
        senegal: "Senegal",
        benin: "Benin",
        burkinaFaso: "Burkina Faso",
        mali: "Mali",
        niger: "Niger",
        togo: "Togo",
        guineaBissau: "Guinea-Bissau",
        gabon: "Gabon",
        congo: "Congo",
        chad: "Chad",
        centralAfricanRepublic: "Central African Republic",
        equatorialGuinea: "Equatorial Guinea",
      },
    },

    flow: {
      eyebrow: "How your money works",
      title: "From your wallet to a solar field, and back to you.",
      intro: "Five steps, each one visible from your account. Nothing happens to your money that you can’t follow.",
      stepLabel: "Step ",
      steps: {
        deposit: {
          title: "You deposit FCFA",
          text: "By Mobile Money or bank transfer. Once our team confirms it, the amount lands in your wallet.",
        },
        choose: {
          title: "You choose a machine",
          text: "Each machine is a stake in a company (a société) dedicated to one kind of renewable energy.",
        },
        fund: {
          title: "It funds real projects",
          text: "The company puts the capital to work in solar, wind, hydro or biogas installations.",
        },
        payout: {
          title: "Projects earn, you’re paid",
          text: "At the end of every cycle, a payout is calculated, authorised by our team and credited to you.",
        },
        term: {
          title: "End of term: your capital comes back",
          text: "With the final payout, the amount you invested returns to your wallet. Withdraw on clear terms.",
        },
      },
      ledgerNote: {
        strong: "Every movement of your money is on your ledger",
        rest: " — the deposit, the purchase, each payout and each withdrawal, with your balance after it.",
      },
    },

    machines: {
      title: "Choose the company your money works in.",
      intro: "A machine is your stake in a company that funds one kind of renewable energy. Each shows its price, its rate per cycle and its term before you buy.",
      openAccountToInvest: "Open an account to invest",
      price: "Price",
      annual: "≈ {rate}% per year — an estimate, not a promise",
      termCapital: "· your capital is returned with the last payout",
      choose: "Choose {name}",
      chooseAria: "Open an account to choose {name}",
      maxPerPerson: "Up to {count} per person",
      preparing: "Machines and their terms are being prepared. Open an account and you’ll see them as soon as they open.",
      riskNote: "Rates are set per machine and recorded when you buy. They are not guaranteed: payouts, and the return of your capital at the end of the term, depend on how the underlying projects perform.",
      readRisks: "Read about the risks",
    },

    categories: {
      solar: {
        label: "Solar",
        companies: "Solar companies",
        blurb: "Solar home systems, rooftop arrays and village mini-grids that turn daylight into dependable power.",
        alt: "Solar energy installation",
      },
      wind: {
        label: "Wind",
        companies: "Wind companies",
        blurb: "Turbines on sites with steady wind, supplying communities and businesses beyond the reach of the grid.",
        alt: "Wind turbines on open land",
      },
      hydro: {
        label: "Hydro",
        companies: "Hydro companies",
        blurb: "Run-of-river micro-hydro plants that draw steady power from flowing water, day and night.",
        alt: "Hydroelectric installation on a river",
      },
      biogas: {
        label: "Biogas",
        companies: "Biogas companies",
        blurb: "Digesters that turn farm and food waste into gas for cooking, heat and electricity.",
        alt: "Biogas installation",
      },
    },

    energy: {
      title: "Why we invest in energy, and how we manage it.",
      intro: "Your money is not left idle or scattered. It goes to companies building the power the region needs, under rules you can read and a ledger you can check.",
      imageAlt: "A team of professionals reviewing work together around a table",
      points: {
        demand: {
          title: "Energy is essential, and demand keeps growing",
          text: "Homes, farms, clinics and workshops need power every day. Across much of the region, reliable electricity is still out of reach for many. Projects that close that gap meet a need that does not go away, which suits patient, long-term money.",
        },
        spread: {
          title: "Capital is spread across project types",
          text: "Machines are organised by technology — solar, wind, hydro and biogas — so capital is not tied to a single kind of installation, and you decide where your share goes.",
        },
        authorised: {
          title: "Payouts are calculated per cycle and authorised by people",
          text: "At the end of each cycle, payouts are calculated from each machine’s rate. Our team previews the whole run, checks it and authorises it before anything is credited.",
        },
        ledger: {
          title: "Every movement appears on your ledger",
          text: "Each deposit, purchase, payout, bonus and withdrawal is a dated line in your account, with your balance after it.",
        },
      },
      example: {
        eyebrow: "How a payout is calculated",
        formulaStart: "Each cycle: amount invested",
        formulaEnd: "the machine’s rate",
        returnedAfter: "After {cycles}, the {amount} invested is returned with the last payout. ",
        returnedAtEnd: "At the end of the term, the amount invested is returned with the last payout. ",
        basedOnTerms: "Based on current terms; not a guarantee.",
        noGuarantee: "Not a guarantee: both depend on how the projects perform.",
      },
    },

    earn: {
      eyebrow: "Earn a little more",
      title: "Small bonus rewards, alongside your machines.",
      imageAlt: "A person checking their account on a smartphone",
      videos: {
        title: "Watch short videos",
        text: "Watch a video to the end and a small reward is credited to your wallet, within a daily limit.",
      },
      tasks: {
        title: "Complete simple tasks",
        text: "Finish tasks posted by our team for a one-off bonus, recorded on your ledger like everything else.",
      },
      note: "These are small extras. Your machines remain the heart of your investment.",
      cta: "Get started",
    },

    faq: {
      eyebrow: "Questions",
      title: "Straight answers before you invest.",
      intro: "What people ask most before they open an account, including the risks.",
      items: {
        where: {
          q: "Where does my money go?",
          a: "When you buy a machine, your money becomes a stake in a company (a société) that funds one kind of renewable-energy project: solar, wind, hydro or biogas. Each machine shows which kind it is before you buy. The earnings of those projects are what pay the machine’s payouts.",
        },
        payouts: {
          q: "How are payouts calculated?",
          a: "Each cycle pays the machine’s rate on the amount you invested. After the final cycle of the term, your invested amount is returned together with that last payout. Rates and terms are set per machine and shown before you buy. Our team reviews and authorises every payout run before it is credited to your wallet and written to your ledger.",
        },
        deposit: {
          q: "How do I deposit?",
          a: "Open an account, start a deposit and pay by Mobile Money or bank transfer using the reference you are given. Once our team confirms the payment, the amount is credited to your wallet in FCFA and recorded on your ledger.",
        },
        withdraw: {
          q: "When can I withdraw, and what does it cost?",
          a: "You can request a withdrawal from your wallet balance. The fee, the minimum and maximum amounts and any conditions, such as the days withdrawals are open, are set out in your account, and the exact fee is shown before you confirm. A member of our team reviews each request before the money is sent.",
        },
        guarantee: {
          q: "Is my capital guaranteed?",
          a: "No. Like any investment, buying a machine puts your capital at risk. Payouts, and the return of your capital at the end of the term, depend on how the underlying renewable-energy projects perform; a rate is not a promise of future results. You could lose some or all of the money you invest. Only invest what you can afford to leave invested for the long term.",
        },
        follow: {
          q: "How do I follow my investment?",
          a: "Your account shows each machine you hold, where it is in its current cycle and when the next payout is due, along with your wallet balance. The ledger lists every movement — deposits, purchases, payouts, bonuses and withdrawals — with your balance after each one.",
        },
      },
    },

    closing: {
      title: "Put your money to work in the energy Africa needs.",
      text: "Open an account, read every machine’s terms, and invest only when you’re ready. Deposit by Mobile Money; follow every franc on your ledger.",
    },

    footer: {
      blurb: "Machines that fund renewable-energy companies, for savers across the franc CFA zone. Deposits by Mobile Money, payouts in FCFA, every franc on your ledger.",
      navAria: "Footer",
      explore: "Explore",
      account: "Account",
      contact: "Contact",
      contactPlaceholder: "Support contact details will be published here.",
      riskTitle: "Risk disclosure",
      riskBody: "Investing involves risk. Buying a machine puts your capital at risk: payouts, and the return of your capital at the end of a machine’s term, depend on the performance of the underlying renewable-energy projects and are not guaranteed. Rates and annual estimates shown are not a promise of future results, and past payouts do not predict future ones. You could lose some or all of the money you invest. Only invest money you can afford to leave invested for the long term. Bonus rewards for videos and tasks are small and subject to limits. Nothing on this page is personal financial advice.",
      copyright: "© {year} Nexis Invest. All amounts in FCFA.",
    },
  },

  fr: {
    header: {
      homeAria: "Nexis Invest, accueil",
      navMain: "Principal",
      navMobile: "Mobile",
      openMenu: "Ouvrir le menu",
      closeMenu: "Fermer le menu",
    },

    cycle: {
      daily: "chaque jour",
      every: "tous les {days} jours",
      one: "{count} cycle",
      other: "{count} cycles",
    },

    hero: {
      eyebrow: "Investir dans les énergies renouvelables, en FCFA",
      title: "Votre argent, bien géré et bien investi.",
      lede: "Chaque machine Nexis est une participation dans une société qui finance des projets solaires, éoliens, hydroélectriques et de biogaz. Les revenus de ces projets rémunèrent votre machine cycle après cycle, et chaque franc est inscrit sur votre registre.",
      seeHow: "Voir comment ça marche",
      badgeDeposits: "Dépôts par Mobile Money",
      badgePaid: "Payé en FCFA",
      badgeLedger: "Chaque franc sur votre registre",
      imageAlt: "Un grand champ de panneaux solaires en plein soleil",
      figcaption: "Écrans de compte présentés à titre d’illustration uniquement.",
      card: {
        payoutCredited: "Versement crédité",
        onInvested: "sur {amount} investis",
        machineCycle: "Machine solaire · cycle {cycle}",
        onLedger: "Sur le registre",
        windMachine: "Machine éolienne",
        termProgress: "Avancement du terme",
        cycleOf: "Cycle {current} sur {total}",
        nextPayout: "Prochain versement dans {days} jours",
        active: "Active",
      },
    },

    trust: {
      aria: "Nos engagements",
      deposits: {
        title: "Dépôts par Mobile Money et virement bancaire",
        text: "Alimentez votre portefeuille comme vous payez déjà. Chaque dépôt est vérifié et confirmé par notre équipe.",
      },
      fees: {
        title: "Des frais affichés avant votre confirmation",
        text: "Tout frais de retrait est calculé et affiché avant que vous ne validiez, jamais découvert après coup.",
      },
      ledger: {
        title: "Un registre complet de chaque opération",
        text: "Dépôts, achats, versements et retraits laissent chacun une ligne datée, avec votre solde après l’opération.",
      },
      review: {
        title: "Des retraits examinés par une personne",
        text: "Un membre de notre équipe examine chaque demande de retrait avant que l’argent ne vous soit envoyé.",
      },
      zone: "Conçu pour la zone franc CFA",
      countries: {
        cameroon: "Cameroun",
        ivoryCoast: "Côte d’Ivoire",
        senegal: "Sénégal",
        benin: "Bénin",
        burkinaFaso: "Burkina Faso",
        mali: "Mali",
        niger: "Niger",
        togo: "Togo",
        guineaBissau: "Guinée-Bissau",
        gabon: "Gabon",
        congo: "Congo",
        chad: "Tchad",
        centralAfricanRepublic: "République centrafricaine",
        equatorialGuinea: "Guinée équatoriale",
      },
    },

    flow: {
      eyebrow: "Comment votre argent travaille",
      title: "De votre portefeuille à un champ solaire, et retour vers vous.",
      intro: "Cinq étapes, toutes visibles depuis votre compte. Rien n’arrive à votre argent sans que vous puissiez le suivre.",
      stepLabel: "Étape ",
      steps: {
        deposit: {
          title: "Vous déposez des FCFA",
          text: "Par Mobile Money ou virement bancaire. Dès que notre équipe le confirme, le montant arrive dans votre portefeuille.",
        },
        choose: {
          title: "Vous choisissez une machine",
          text: "Chaque machine est une participation dans une société dédiée à un type d’énergie renouvelable.",
        },
        fund: {
          title: "Elle finance de vrais projets",
          text: "La société met le capital au travail dans des installations solaires, éoliennes, hydroélectriques ou de biogaz.",
        },
        payout: {
          title: "Les projets produisent, vous êtes payé",
          text: "À la fin de chaque cycle, un versement est calculé, autorisé par notre équipe, puis crédité sur votre compte.",
        },
        term: {
          title: "Fin du terme : votre capital revient",
          text: "Avec le dernier versement, le montant investi retourne dans votre portefeuille. Retirez selon des conditions claires.",
        },
      },
      ledgerNote: {
        strong: "Chaque mouvement de votre argent figure sur votre registre",
        rest: " — le dépôt, l’achat, chaque versement et chaque retrait, avec votre solde après l’opération.",
      },
    },

    machines: {
      title: "Choisissez la société dans laquelle votre argent travaille.",
      intro: "Une machine est votre participation dans une société qui finance un type d’énergie renouvelable. Chacune affiche son prix, son taux par cycle et son terme avant l’achat.",
      openAccountToInvest: "Ouvrir un compte pour investir",
      price: "Prix",
      annual: "≈ {rate} % par an — une estimation, pas une promesse",
      termCapital: "· votre capital vous est restitué avec le dernier versement",
      choose: "Choisir {name}",
      chooseAria: "Ouvrir un compte pour choisir {name}",
      maxPerPerson: "Jusqu’à {count} par personne",
      preparing: "Les machines et leurs conditions sont en préparation. Ouvrez un compte et vous les verrez dès leur ouverture.",
      riskNote: "Les taux sont fixés par machine et enregistrés au moment de votre achat. Ils ne sont pas garantis : les versements, ainsi que la restitution de votre capital à la fin du terme, dépendent de la performance des projets sous-jacents.",
      readRisks: "Lire les risques",
    },

    categories: {
      solar: {
        label: "Solaire",
        companies: "Sociétés solaires",
        blurb: "Kits solaires domestiques, installations en toiture et mini-réseaux de village qui transforment la lumière du jour en électricité fiable.",
        alt: "Installation d’énergie solaire",
      },
      wind: {
        label: "Éolien",
        companies: "Sociétés éoliennes",
        blurb: "Des éoliennes sur des sites au vent régulier, qui alimentent des communautés et des entreprises hors de portée du réseau.",
        alt: "Éoliennes en terrain dégagé",
      },
      hydro: {
        label: "Hydraulique",
        companies: "Sociétés hydroélectriques",
        blurb: "Des micro-centrales au fil de l’eau qui tirent une énergie régulière des cours d’eau, jour et nuit.",
        alt: "Installation hydroélectrique sur une rivière",
      },
      biogas: {
        label: "Biogaz",
        companies: "Sociétés de biogaz",
        blurb: "Des digesteurs qui transforment les déchets agricoles et alimentaires en gaz pour la cuisson, la chaleur et l’électricité.",
        alt: "Installation de biogaz",
      },
    },

    energy: {
      title: "Pourquoi nous investissons dans l’énergie, et comment nous la gérons.",
      intro: "Votre argent ne dort pas et n’est pas dispersé. Il va à des sociétés qui construisent l’électricité dont la région a besoin, selon des règles que vous pouvez lire et un registre que vous pouvez vérifier.",
      imageAlt: "Une équipe de professionnels examinant un travail ensemble autour d’une table",
      points: {
        demand: {
          title: "L’énergie est essentielle, et la demande ne cesse de croître",
          text: "Les foyers, les exploitations agricoles, les cliniques et les ateliers ont besoin d’électricité chaque jour. Dans une grande partie de la région, une électricité fiable reste hors de portée pour beaucoup. Les projets qui comblent cet écart répondent à un besoin durable, ce qui convient à un argent patient, placé sur le long terme.",
        },
        spread: {
          title: "Le capital est réparti entre plusieurs types de projets",
          text: "Les machines sont organisées par technologie — solaire, éolien, hydroélectrique et biogaz — afin que le capital ne soit pas lié à un seul type d’installation, et c’est vous qui décidez où va votre part.",
        },
        authorised: {
          title: "Les versements sont calculés par cycle et autorisés par des personnes",
          text: "À la fin de chaque cycle, les versements sont calculés à partir du taux de chaque machine. Notre équipe examine l’ensemble du traitement, le contrôle et l’autorise avant tout crédit.",
        },
        ledger: {
          title: "Chaque mouvement apparaît sur votre registre",
          text: "Chaque dépôt, achat, versement, bonus et retrait est une ligne datée dans votre compte, avec votre solde après l’opération.",
        },
      },
      example: {
        eyebrow: "Comment un versement est calculé",
        formulaStart: "Chaque cycle : montant investi",
        formulaEnd: "le taux de la machine",
        returnedAfter: "Après {cycles}, les {amount} investis vous sont restitués avec le dernier versement. ",
        returnedAtEnd: "À la fin du terme, le montant investi est restitué avec le dernier versement. ",
        basedOnTerms: "Sur la base des conditions actuelles ; ce n’est pas une garantie.",
        noGuarantee: "Ce n’est pas une garantie : les deux dépendent de la performance des projets.",
      },
    },

    earn: {
      eyebrow: "Gagner un peu plus",
      title: "De petites récompenses bonus, en complément de vos machines.",
      imageAlt: "Une personne consultant son compte sur un smartphone",
      videos: {
        title: "Regarder de courtes vidéos",
        text: "Regardez une vidéo jusqu’au bout et une petite récompense est créditée sur votre portefeuille, dans la limite d’un plafond quotidien.",
      },
      tasks: {
        title: "Accomplir des tâches simples",
        text: "Terminez les tâches publiées par notre équipe pour un bonus ponctuel, inscrit sur votre registre comme tout le reste.",
      },
      note: "Ce ne sont que de petits compléments. Vos machines restent le cœur de votre investissement.",
      cta: "Commencer",
    },

    faq: {
      eyebrow: "Questions",
      title: "Des réponses claires avant d’investir.",
      intro: "Ce que l’on nous demande le plus avant d’ouvrir un compte, y compris sur les risques.",
      items: {
        where: {
          q: "Où va mon argent ?",
          a: "Lorsque vous achetez une machine, votre argent devient une participation dans une société qui finance un type de projet d’énergie renouvelable : solaire, éolien, hydroélectrique ou biogaz. Chaque machine indique lequel avant l’achat. Ce sont les revenus de ces projets qui financent les versements de la machine.",
        },
        payouts: {
          q: "Comment les versements sont-ils calculés ?",
          a: "Chaque cycle verse le taux de la machine sur le montant que vous avez investi. Après le dernier cycle du terme, le montant investi vous est restitué avec ce dernier versement. Les taux et les termes sont fixés par machine et affichés avant l’achat. Notre équipe examine et autorise chaque traitement de versements avant qu’il ne soit crédité sur votre portefeuille et inscrit sur votre registre.",
        },
        deposit: {
          q: "Comment déposer de l’argent ?",
          a: "Ouvrez un compte, lancez un dépôt et payez par Mobile Money ou virement bancaire en utilisant la référence qui vous est communiquée. Dès que notre équipe confirme le paiement, le montant est crédité sur votre portefeuille en FCFA et inscrit sur votre registre.",
        },
        withdraw: {
          q: "Quand puis-je retirer, et à quel coût ?",
          a: "Vous pouvez demander un retrait sur le solde de votre portefeuille. Les frais, les montants minimum et maximum ainsi que toutes les conditions, comme les jours d’ouverture des retraits, sont précisés dans votre compte, et le montant exact des frais est affiché avant votre confirmation. Un membre de notre équipe examine chaque demande avant l’envoi de l’argent.",
        },
        guarantee: {
          q: "Mon capital est-il garanti ?",
          a: "Non. Comme tout investissement, l’achat d’une machine expose votre capital à un risque. Les versements, ainsi que la restitution de votre capital à la fin du terme, dépendent de la performance des projets d’énergie renouvelable sous-jacents ; un taux n’est pas une promesse de résultats futurs. Vous pourriez perdre tout ou partie de l’argent que vous investissez. N’investissez que ce que vous pouvez vous permettre de laisser investi sur le long terme.",
        },
        follow: {
          q: "Comment suivre mon investissement ?",
          a: "Votre compte affiche chaque machine que vous détenez, où elle en est dans son cycle en cours et la date du prochain versement, ainsi que le solde de votre portefeuille. Le registre liste chaque mouvement — dépôts, achats, versements, bonus et retraits — avec votre solde après chacun.",
        },
      },
    },

    closing: {
      title: "Mettez votre argent au service de l’énergie dont l’Afrique a besoin.",
      text: "Ouvrez un compte, lisez les conditions de chaque machine, et n’investissez que lorsque vous êtes prêt. Déposez par Mobile Money ; suivez chaque franc sur votre registre.",
    },

    footer: {
      blurb: "Des machines qui financent des sociétés d’énergie renouvelable, pour les épargnants de la zone franc CFA. Dépôts par Mobile Money, versements en FCFA, chaque franc sur votre registre.",
      navAria: "Pied de page",
      explore: "Explorer",
      account: "Compte",
      contact: "Contact",
      contactPlaceholder: "Les coordonnées du support seront publiées ici.",
      riskTitle: "Avertissement sur les risques",
      riskBody: "Investir comporte des risques. L’achat d’une machine expose votre capital à un risque : les versements, ainsi que la restitution de votre capital à la fin du terme d’une machine, dépendent de la performance des projets d’énergie renouvelable sous-jacents et ne sont pas garantis. Les taux et les estimations annuelles affichés ne constituent pas une promesse de résultats futurs, et les versements passés ne préjugent pas des versements futurs. Vous pourriez perdre tout ou partie de l’argent que vous investissez. N’investissez que de l’argent que vous pouvez vous permettre de laisser investi sur le long terme. Les récompenses bonus pour les vidéos et les tâches sont modestes et soumises à des plafonds. Rien sur cette page ne constitue un conseil financier personnalisé.",
      copyright: "© {year} Nexis Invest. Tous les montants en FCFA.",
    },
  },

  es: {
    header: {
      homeAria: "Nexis Invest, inicio",
      navMain: "Principal",
      navMobile: "Móvil",
      openMenu: "Abrir el menú",
      closeMenu: "Cerrar el menú",
    },

    cycle: {
      daily: "cada día",
      every: "cada {days} días",
      one: "{count} ciclo",
      other: "{count} ciclos",
    },

    hero: {
      eyebrow: "Inversión en energías renovables, en FCFA",
      title: "Su dinero, bien gestionado e invertido.",
      lede: "Cada máquina Nexis es una participación en una empresa que financia proyectos solares, eólicos, hidroeléctricos y de biogás. Los ingresos de esos proyectos remuneran su máquina ciclo tras ciclo, y cada franco queda anotado en su registro.",
      seeHow: "Ver cómo funciona",
      badgeDeposits: "Depósitos por Mobile Money",
      badgePaid: "Pagado en FCFA",
      badgeLedger: "Cada franco en su registro",
      imageAlt: "Un gran conjunto de paneles solares a pleno sol",
      figcaption: "Pantallas de cuenta mostradas solo a modo ilustrativo.",
      card: {
        payoutCredited: "Pago abonado",
        onInvested: "sobre {amount} invertidos",
        machineCycle: "Máquina solar · ciclo {cycle}",
        onLedger: "En el registro",
        windMachine: "Máquina eólica",
        termProgress: "Avance del plazo",
        cycleOf: "Ciclo {current} de {total}",
        nextPayout: "Próximo pago en {days} días",
        active: "Activa",
      },
    },

    trust: {
      aria: "Nuestros compromisos",
      deposits: {
        title: "Depósitos por Mobile Money y transferencia bancaria",
        text: "Recargue su cartera como ya paga habitualmente. Cada depósito es verificado y confirmado por nuestro equipo.",
      },
      fees: {
        title: "Comisiones mostradas antes de confirmar",
        text: "Cualquier comisión de retiro se calcula y se muestra antes de que usted confirme, nunca se descubre después.",
      },
      ledger: {
        title: "Un registro completo de cada operación",
        text: "Depósitos, compras, pagos y retiros dejan cada uno una línea fechada, con su saldo posterior.",
      },
      review: {
        title: "Retiros revisados por una persona",
        text: "Un miembro de nuestro equipo revisa cada solicitud de retiro antes de que se le envíe el dinero.",
      },
      zone: "Diseñado para la zona del franco CFA",
      countries: {
        cameroon: "Camerún",
        ivoryCoast: "Costa de Marfil",
        senegal: "Senegal",
        benin: "Benín",
        burkinaFaso: "Burkina Faso",
        mali: "Malí",
        niger: "Níger",
        togo: "Togo",
        guineaBissau: "Guinea-Bisáu",
        gabon: "Gabón",
        congo: "Congo",
        chad: "Chad",
        centralAfricanRepublic: "República Centroafricana",
        equatorialGuinea: "Guinea Ecuatorial",
      },
    },

    flow: {
      eyebrow: "Cómo trabaja su dinero",
      title: "De su cartera a un campo solar, y de vuelta a usted.",
      intro: "Cinco pasos, todos visibles desde su cuenta. Nada le ocurre a su dinero sin que usted pueda seguirlo.",
      stepLabel: "Paso ",
      steps: {
        deposit: {
          title: "Usted deposita FCFA",
          text: "Por Mobile Money o transferencia bancaria. En cuanto nuestro equipo lo confirma, el importe llega a su cartera.",
        },
        choose: {
          title: "Usted elige una máquina",
          text: "Cada máquina es una participación en una empresa dedicada a un tipo de energía renovable.",
        },
        fund: {
          title: "Financia proyectos reales",
          text: "La empresa pone el capital a trabajar en instalaciones solares, eólicas, hidroeléctricas o de biogás.",
        },
        payout: {
          title: "Los proyectos generan, usted cobra",
          text: "Al final de cada ciclo se calcula un pago, nuestro equipo lo autoriza y se le abona.",
        },
        term: {
          title: "Fin del plazo: su capital vuelve",
          text: "Con el último pago, el importe invertido regresa a su cartera. Retire con condiciones claras.",
        },
      },
      ledgerNote: {
        strong: "Cada movimiento de su dinero queda en su registro",
        rest: " — el depósito, la compra, cada pago y cada retiro, con su saldo posterior.",
      },
    },

    machines: {
      title: "Elija la empresa en la que trabaja su dinero.",
      intro: "Una máquina es su participación en una empresa que financia un tipo de energía renovable. Cada una muestra su precio, su tasa por ciclo y su plazo antes de comprar.",
      openAccountToInvest: "Abrir una cuenta para invertir",
      price: "Precio",
      annual: "≈ {rate}% anual — una estimación, no una promesa",
      termCapital: "· su capital se devuelve con el último pago",
      choose: "Elegir {name}",
      chooseAria: "Abrir una cuenta para elegir {name}",
      maxPerPerson: "Hasta {count} por persona",
      preparing: "Las máquinas y sus condiciones se están preparando. Abra una cuenta y las verá en cuanto estén disponibles.",
      riskNote: "Las tasas se fijan por máquina y quedan registradas en el momento de la compra. No están garantizadas: los pagos, y la devolución de su capital al final del plazo, dependen del rendimiento de los proyectos subyacentes.",
      readRisks: "Leer sobre los riesgos",
    },

    categories: {
      solar: {
        label: "Solar",
        companies: "Empresas solares",
        blurb: "Sistemas solares domésticos, instalaciones en cubierta y minirredes rurales que convierten la luz del día en electricidad fiable.",
        alt: "Instalación de energía solar",
      },
      wind: {
        label: "Eólica",
        companies: "Empresas eólicas",
        blurb: "Turbinas en emplazamientos con viento constante, que abastecen a comunidades y negocios fuera del alcance de la red.",
        alt: "Aerogeneradores en campo abierto",
      },
      hydro: {
        label: "Hidráulica",
        companies: "Empresas hidroeléctricas",
        blurb: "Minicentrales de agua fluyente que obtienen energía constante del caudal de los ríos, de día y de noche.",
        alt: "Instalación hidroeléctrica en un río",
      },
      biogas: {
        label: "Biogás",
        companies: "Empresas de biogás",
        blurb: "Digestores que convierten residuos agrícolas y alimentarios en gas para cocinar, calor y electricidad.",
        alt: "Instalación de biogás",
      },
    },

    energy: {
      title: "Por qué invertimos en energía y cómo la gestionamos.",
      intro: "Su dinero no queda parado ni disperso. Va a empresas que construyen la electricidad que la región necesita, con reglas que usted puede leer y un registro que puede comprobar.",
      imageAlt: "Un equipo de profesionales revisando su trabajo en torno a una mesa",
      points: {
        demand: {
          title: "La energía es esencial y la demanda no deja de crecer",
          text: "Hogares, explotaciones agrícolas, clínicas y talleres necesitan electricidad cada día. En buena parte de la región, una electricidad fiable sigue fuera del alcance de muchos. Los proyectos que cierran esa brecha atienden una necesidad que no desaparece, algo que encaja con un dinero paciente y a largo plazo.",
        },
        spread: {
          title: "El capital se reparte entre distintos tipos de proyecto",
          text: "Las máquinas se organizan por tecnología —solar, eólica, hidroeléctrica y biogás— de modo que el capital no queda atado a un único tipo de instalación, y usted decide dónde va su parte.",
        },
        authorised: {
          title: "Los pagos se calculan por ciclo y los autorizan personas",
          text: "Al final de cada ciclo, los pagos se calculan a partir de la tasa de cada máquina. Nuestro equipo revisa todo el proceso, lo comprueba y lo autoriza antes de abonar nada.",
        },
        ledger: {
          title: "Cada movimiento aparece en su registro",
          text: "Cada depósito, compra, pago, bonificación y retiro es una línea fechada en su cuenta, con su saldo posterior.",
        },
      },
      example: {
        eyebrow: "Cómo se calcula un pago",
        formulaStart: "Cada ciclo: importe invertido",
        formulaEnd: "la tasa de la máquina",
        returnedAfter: "Tras {cycles}, los {amount} invertidos se devuelven con el último pago. ",
        returnedAtEnd: "Al final del plazo, el importe invertido se devuelve con el último pago. ",
        basedOnTerms: "Según las condiciones actuales; no es una garantía.",
        noGuarantee: "No es una garantía: ambas cosas dependen del rendimiento de los proyectos.",
      },
    },

    earn: {
      eyebrow: "Gane un poco más",
      title: "Pequeñas recompensas, junto a sus máquinas.",
      imageAlt: "Una persona consultando su cuenta en un teléfono móvil",
      videos: {
        title: "Ver vídeos cortos",
        text: "Vea un vídeo hasta el final y se abonará una pequeña recompensa en su cartera, dentro de un límite diario.",
      },
      tasks: {
        title: "Completar tareas sencillas",
        text: "Termine las tareas publicadas por nuestro equipo y reciba una bonificación puntual, anotada en su registro como todo lo demás.",
      },
      note: "Son pequeños extras. Sus máquinas siguen siendo el centro de su inversión.",
      cta: "Empezar",
    },

    faq: {
      eyebrow: "Preguntas",
      title: "Respuestas claras antes de invertir.",
      intro: "Lo que más se pregunta antes de abrir una cuenta, incluidos los riesgos.",
      items: {
        where: {
          q: "¿Adónde va mi dinero?",
          a: "Cuando compra una máquina, su dinero se convierte en una participación en una empresa que financia un tipo de proyecto de energía renovable: solar, eólica, hidroeléctrica o biogás. Cada máquina indica cuál antes de la compra. Los ingresos de esos proyectos son los que pagan los abonos de la máquina.",
        },
        payouts: {
          q: "¿Cómo se calculan los pagos?",
          a: "Cada ciclo paga la tasa de la máquina sobre el importe que usted invirtió. Tras el último ciclo del plazo, el importe invertido se devuelve junto con ese último pago. Las tasas y los plazos se fijan por máquina y se muestran antes de comprar. Nuestro equipo revisa y autoriza cada ronda de pagos antes de que se abone en su cartera y se anote en su registro.",
        },
        deposit: {
          q: "¿Cómo hago un depósito?",
          a: "Abra una cuenta, inicie un depósito y pague por Mobile Money o transferencia bancaria usando la referencia que se le indique. En cuanto nuestro equipo confirme el pago, el importe se abona en su cartera en FCFA y queda anotado en su registro.",
        },
        withdraw: {
          q: "¿Cuándo puedo retirar y cuánto cuesta?",
          a: "Puede solicitar un retiro del saldo de su cartera. La comisión, los importes mínimo y máximo y cualquier condición, como los días en que los retiros están abiertos, se detallan en su cuenta, y la comisión exacta se muestra antes de que usted confirme. Un miembro de nuestro equipo revisa cada solicitud antes de enviar el dinero.",
        },
        guarantee: {
          q: "¿Está garantizado mi capital?",
          a: "No. Como en cualquier inversión, comprar una máquina pone su capital en riesgo. Los pagos, y la devolución de su capital al final del plazo, dependen del rendimiento de los proyectos de energía renovable subyacentes; una tasa no es una promesa de resultados futuros. Podría perder parte o la totalidad del dinero que invierta. Invierta solo lo que pueda permitirse dejar invertido a largo plazo.",
        },
        follow: {
          q: "¿Cómo sigo mi inversión?",
          a: "Su cuenta muestra cada máquina que posee, en qué punto está de su ciclo actual y cuándo vence el próximo pago, junto con el saldo de su cartera. El registro enumera cada movimiento —depósitos, compras, pagos, bonificaciones y retiros— con su saldo después de cada uno.",
        },
      },
    },

    closing: {
      title: "Ponga su dinero a trabajar en la energía que África necesita.",
      text: "Abra una cuenta, lea las condiciones de cada máquina e invierta solo cuando esté preparado. Deposite por Mobile Money; siga cada franco en su registro.",
    },

    footer: {
      blurb: "Máquinas que financian empresas de energía renovable, para ahorradores de toda la zona del franco CFA. Depósitos por Mobile Money, pagos en FCFA, cada franco en su registro.",
      navAria: "Pie de página",
      explore: "Explorar",
      account: "Cuenta",
      contact: "Contacto",
      contactPlaceholder: "Los datos de contacto del soporte se publicarán aquí.",
      riskTitle: "Advertencia de riesgo",
      riskBody: "Invertir conlleva riesgos. Comprar una máquina pone su capital en riesgo: los pagos, y la devolución de su capital al final del plazo de una máquina, dependen del rendimiento de los proyectos de energía renovable subyacentes y no están garantizados. Las tasas y las estimaciones anuales mostradas no son una promesa de resultados futuros, y los pagos pasados no predicen los futuros. Podría perder parte o la totalidad del dinero que invierta. Invierta solo dinero que pueda permitirse dejar invertido a largo plazo. Las recompensas por vídeos y tareas son pequeñas y están sujetas a límites. Nada de lo que figura en esta página constituye asesoramiento financiero personalizado.",
      copyright: "© {year} Nexis Invest. Todos los importes en FCFA.",
    },
  },

  de: {
    header: {
      homeAria: "Nexis Invest, Startseite",
      navMain: "Hauptnavigation",
      navMobile: "Mobile Navigation",
      openMenu: "Menü öffnen",
      closeMenu: "Menü schließen",
    },

    cycle: {
      daily: "jeden Tag",
      every: "alle {days} Tage",
      one: "{count} Zyklus",
      other: "{count} Zyklen",
    },

    hero: {
      eyebrow: "Investieren in erneuerbare Energien, in FCFA",
      title: "Ihr Geld, gut verwaltet und investiert.",
      lede: "Jede Nexis-Maschine ist eine Beteiligung an einem Unternehmen, das Solar-, Wind-, Wasserkraft- und Biogasprojekte finanziert. Die Erträge dieser Projekte vergüten Ihre Maschine Zyklus für Zyklus, und jeder Franc wird in Ihrem Kontobuch festgehalten.",
      seeHow: "Sehen Sie, wie es funktioniert",
      badgeDeposits: "Einzahlungen per Mobile Money",
      badgePaid: "Auszahlung in FCFA",
      badgeLedger: "Jeder Franc in Ihrem Kontobuch",
      imageAlt: "Eine große Solaranlage in voller Sonne",
      figcaption: "Kontoansichten dienen nur zur Veranschaulichung.",
      card: {
        payoutCredited: "Auszahlung gutgeschrieben",
        onInvested: "auf {amount} investiert",
        machineCycle: "Solarmaschine · Zyklus {cycle}",
        onLedger: "Im Kontobuch",
        windMachine: "Windmaschine",
        termProgress: "Laufzeitfortschritt",
        cycleOf: "Zyklus {current} von {total}",
        nextPayout: "Nächste Auszahlung in {days} Tagen",
        active: "Aktiv",
      },
    },

    trust: {
      aria: "Unsere Zusagen",
      deposits: {
        title: "Einzahlungen per Mobile Money und Banküberweisung",
        text: "Laden Sie Ihr Guthaben so auf, wie Sie ohnehin bezahlen. Jede Einzahlung wird von unserem Team geprüft und bestätigt.",
      },
      fees: {
        title: "Gebühren werden vor der Bestätigung angezeigt",
        text: "Jede Auszahlungsgebühr wird berechnet und angezeigt, bevor Sie zustimmen – nie erst hinterher.",
      },
      ledger: {
        title: "Ein vollständiges Kontobuch über jede Transaktion",
        text: "Einzahlungen, Käufe, Auszahlungen und Abhebungen hinterlassen jeweils eine datierte Zeile mit Ihrem Saldo danach.",
      },
      review: {
        title: "Auszahlungen werden von einem Menschen geprüft",
        text: "Ein Mitglied unseres Teams prüft jeden Auszahlungsantrag, bevor das Geld an Sie gesendet wird.",
      },
      zone: "Gemacht für die Franc-CFA-Zone",
      countries: {
        cameroon: "Kamerun",
        ivoryCoast: "Côte d’Ivoire",
        senegal: "Senegal",
        benin: "Benin",
        burkinaFaso: "Burkina Faso",
        mali: "Mali",
        niger: "Niger",
        togo: "Togo",
        guineaBissau: "Guinea-Bissau",
        gabon: "Gabun",
        congo: "Kongo",
        chad: "Tschad",
        centralAfricanRepublic: "Zentralafrikanische Republik",
        equatorialGuinea: "Äquatorialguinea",
      },
    },

    flow: {
      eyebrow: "So arbeitet Ihr Geld",
      title: "Von Ihrem Guthaben zum Solarfeld – und zurück zu Ihnen.",
      intro: "Fünf Schritte, jeder davon in Ihrem Konto sichtbar. Mit Ihrem Geld geschieht nichts, was Sie nicht nachvollziehen können.",
      stepLabel: "Schritt ",
      steps: {
        deposit: {
          title: "Sie zahlen FCFA ein",
          text: "Per Mobile Money oder Banküberweisung. Sobald unser Team die Zahlung bestätigt, erscheint der Betrag in Ihrem Guthaben.",
        },
        choose: {
          title: "Sie wählen eine Maschine",
          text: "Jede Maschine ist eine Beteiligung an einem Unternehmen, das sich einer Art erneuerbarer Energie widmet.",
        },
        fund: {
          title: "Sie finanziert echte Projekte",
          text: "Das Unternehmen setzt das Kapital in Solar-, Wind-, Wasserkraft- oder Biogasanlagen ein.",
        },
        payout: {
          title: "Die Projekte erwirtschaften, Sie werden ausgezahlt",
          text: "Am Ende jedes Zyklus wird eine Auszahlung berechnet, von unserem Team freigegeben und Ihnen gutgeschrieben.",
        },
        term: {
          title: "Ende der Laufzeit: Ihr Kapital kommt zurück",
          text: "Mit der letzten Auszahlung kehrt der investierte Betrag in Ihr Guthaben zurück. Auszahlung zu klaren Bedingungen.",
        },
      },
      ledgerNote: {
        strong: "Jede Bewegung Ihres Geldes steht in Ihrem Kontobuch",
        rest: " – die Einzahlung, der Kauf, jede Auszahlung und jede Abhebung, mit Ihrem Saldo danach.",
      },
    },

    machines: {
      title: "Wählen Sie das Unternehmen, in dem Ihr Geld arbeitet.",
      intro: "Eine Maschine ist Ihre Beteiligung an einem Unternehmen, das eine Art erneuerbarer Energie finanziert. Jede zeigt Preis, Satz je Zyklus und Laufzeit, bevor Sie kaufen.",
      openAccountToInvest: "Konto eröffnen und investieren",
      price: "Preis",
      annual: "≈ {rate} % pro Jahr – eine Schätzung, kein Versprechen",
      termCapital: "· Ihr Kapital wird mit der letzten Auszahlung zurückgezahlt",
      choose: "{name} wählen",
      chooseAria: "Konto eröffnen, um {name} zu wählen",
      maxPerPerson: "Bis zu {count} pro Person",
      preparing: "Die Maschinen und ihre Bedingungen werden vorbereitet. Eröffnen Sie ein Konto und Sie sehen sie, sobald sie verfügbar sind.",
      riskNote: "Die Sätze werden je Maschine festgelegt und beim Kauf festgehalten. Sie sind nicht garantiert: Die Auszahlungen und die Rückzahlung Ihres Kapitals am Ende der Laufzeit hängen davon ab, wie sich die zugrunde liegenden Projekte entwickeln.",
      readRisks: "Mehr zu den Risiken",
    },

    categories: {
      solar: {
        label: "Solar",
        companies: "Solarunternehmen",
        blurb: "Solar-Hausanlagen, Dachanlagen und Dorf-Mininetze, die Tageslicht in verlässlichen Strom verwandeln.",
        alt: "Solarenergieanlage",
      },
      wind: {
        label: "Wind",
        companies: "Windunternehmen",
        blurb: "Turbinen an Standorten mit beständigem Wind, die Gemeinden und Betriebe jenseits des Netzes versorgen.",
        alt: "Windturbinen in offener Landschaft",
      },
      hydro: {
        label: "Wasserkraft",
        companies: "Wasserkraftunternehmen",
        blurb: "Laufwasser-Kleinkraftwerke, die Tag und Nacht beständige Energie aus fließendem Wasser gewinnen.",
        alt: "Wasserkraftanlage an einem Fluss",
      },
      biogas: {
        label: "Biogas",
        companies: "Biogasunternehmen",
        blurb: "Fermenter, die Abfälle aus Landwirtschaft und Küche in Gas zum Kochen, Heizen und für Strom verwandeln.",
        alt: "Biogasanlage",
      },
    },

    energy: {
      title: "Warum wir in Energie investieren – und wie wir sie verwalten.",
      intro: "Ihr Geld liegt nicht brach und wird nicht verstreut. Es geht an Unternehmen, die den Strom bauen, den die Region braucht – nach Regeln, die Sie nachlesen, und mit einem Kontobuch, das Sie prüfen können.",
      imageAlt: "Ein Team von Fachleuten bespricht seine Arbeit gemeinsam an einem Tisch",
      points: {
        demand: {
          title: "Energie ist unverzichtbar, und die Nachfrage wächst weiter",
          text: "Haushalte, Betriebe, Kliniken und Werkstätten brauchen jeden Tag Strom. In weiten Teilen der Region ist eine verlässliche Stromversorgung für viele noch unerreichbar. Projekte, die diese Lücke schließen, decken einen Bedarf, der nicht verschwindet – das passt zu geduldigem, langfristigem Kapital.",
        },
        spread: {
          title: "Das Kapital verteilt sich auf verschiedene Projektarten",
          text: "Die Maschinen sind nach Technologie gegliedert – Solar, Wind, Wasserkraft und Biogas –, sodass das Kapital nicht an eine einzige Anlagenart gebunden ist und Sie entscheiden, wohin Ihr Anteil fließt.",
        },
        authorised: {
          title: "Auszahlungen werden je Zyklus berechnet und von Menschen freigegeben",
          text: "Am Ende jedes Zyklus werden die Auszahlungen aus dem Satz jeder Maschine berechnet. Unser Team sieht den gesamten Lauf vorab ein, prüft ihn und gibt ihn frei, bevor etwas gutgeschrieben wird.",
        },
        ledger: {
          title: "Jede Bewegung erscheint in Ihrem Kontobuch",
          text: "Jede Einzahlung, jeder Kauf, jede Auszahlung, jeder Bonus und jede Abhebung ist eine datierte Zeile in Ihrem Konto, mit Ihrem Saldo danach.",
        },
      },
      example: {
        eyebrow: "So wird eine Auszahlung berechnet",
        formulaStart: "Pro Zyklus: investierter Betrag",
        formulaEnd: "Satz der Maschine",
        returnedAfter: "Nach {cycles} werden die investierten {amount} mit der letzten Auszahlung zurückgezahlt. ",
        returnedAtEnd: "Am Ende der Laufzeit wird der investierte Betrag mit der letzten Auszahlung zurückgezahlt. ",
        basedOnTerms: "Auf Grundlage der aktuellen Bedingungen; keine Garantie.",
        noGuarantee: "Keine Garantie: Beides hängt davon ab, wie sich die Projekte entwickeln.",
      },
    },

    earn: {
      eyebrow: "Etwas mehr verdienen",
      title: "Kleine Bonusprämien, ergänzend zu Ihren Maschinen.",
      imageAlt: "Eine Person prüft ihr Konto auf dem Smartphone",
      videos: {
        title: "Kurze Videos ansehen",
        text: "Sehen Sie ein Video bis zum Ende und eine kleine Prämie wird Ihrem Guthaben gutgeschrieben – im Rahmen eines Tageslimits.",
      },
      tasks: {
        title: "Einfache Aufgaben erledigen",
        text: "Erledigen Sie von unserem Team veröffentlichte Aufgaben für einen einmaligen Bonus, der wie alles andere in Ihrem Kontobuch steht.",
      },
      note: "Das sind kleine Extras. Ihre Maschinen bleiben der Kern Ihrer Investition.",
      cta: "Loslegen",
    },

    faq: {
      eyebrow: "Fragen",
      title: "Klare Antworten, bevor Sie investieren.",
      intro: "Was vor der Kontoeröffnung am häufigsten gefragt wird – einschließlich der Risiken.",
      items: {
        where: {
          q: "Wohin geht mein Geld?",
          a: "Wenn Sie eine Maschine kaufen, wird Ihr Geld zu einer Beteiligung an einem Unternehmen, das eine Art von Projekt für erneuerbare Energie finanziert: Solar, Wind, Wasserkraft oder Biogas. Jede Maschine zeigt vor dem Kauf, um welche Art es sich handelt. Die Erträge dieser Projekte finanzieren die Auszahlungen der Maschine.",
        },
        payouts: {
          q: "Wie werden die Auszahlungen berechnet?",
          a: "Jeder Zyklus zahlt den Satz der Maschine auf den von Ihnen investierten Betrag. Nach dem letzten Zyklus der Laufzeit wird Ihr investierter Betrag zusammen mit dieser letzten Auszahlung zurückgezahlt. Sätze und Laufzeiten werden je Maschine festgelegt und vor dem Kauf angezeigt. Unser Team prüft und genehmigt jeden Auszahlungslauf, bevor er Ihrem Guthaben gutgeschrieben und in Ihr Kontobuch geschrieben wird.",
        },
        deposit: {
          q: "Wie zahle ich ein?",
          a: "Eröffnen Sie ein Konto, starten Sie eine Einzahlung und zahlen Sie per Mobile Money oder Banküberweisung mit der Referenz, die Sie erhalten. Sobald unser Team die Zahlung bestätigt, wird der Betrag in FCFA Ihrem Guthaben gutgeschrieben und in Ihrem Kontobuch erfasst.",
        },
        withdraw: {
          q: "Wann kann ich auszahlen lassen, und was kostet es?",
          a: "Sie können eine Auszahlung aus Ihrem Guthaben beantragen. Die Gebühr, der Mindest- und Höchstbetrag sowie alle Bedingungen, etwa die Tage, an denen Auszahlungen möglich sind, sind in Ihrem Konto festgehalten, und die genaue Gebühr wird vor Ihrer Bestätigung angezeigt. Ein Mitglied unseres Teams prüft jeden Antrag, bevor das Geld gesendet wird.",
        },
        guarantee: {
          q: "Ist mein Kapital garantiert?",
          a: "Nein. Wie bei jeder Investition setzt der Kauf einer Maschine Ihr Kapital einem Risiko aus. Die Auszahlungen und die Rückzahlung Ihres Kapitals am Ende der Laufzeit hängen davon ab, wie sich die zugrunde liegenden Projekte für erneuerbare Energie entwickeln; ein Satz ist kein Versprechen künftiger Ergebnisse. Sie könnten einen Teil oder das gesamte investierte Geld verlieren. Investieren Sie nur, was Sie es sich leisten können, langfristig investiert zu lassen.",
        },
        follow: {
          q: "Wie verfolge ich meine Investition?",
          a: "Ihr Konto zeigt jede Maschine, die Sie halten, wo sie im aktuellen Zyklus steht und wann die nächste Auszahlung fällig ist, zusammen mit Ihrem Guthaben. Das Kontobuch listet jede Bewegung auf – Einzahlungen, Käufe, Auszahlungen, Boni und Abhebungen – mit Ihrem Saldo nach jeder einzelnen.",
        },
      },
    },

    closing: {
      title: "Lassen Sie Ihr Geld in der Energie arbeiten, die Afrika braucht.",
      text: "Eröffnen Sie ein Konto, lesen Sie die Bedingungen jeder Maschine und investieren Sie erst, wenn Sie bereit sind. Zahlen Sie per Mobile Money ein; verfolgen Sie jeden Franc in Ihrem Kontobuch.",
    },

    footer: {
      blurb: "Maschinen, die Unternehmen für erneuerbare Energie finanzieren – für Sparerinnen und Sparer in der Franc-CFA-Zone. Einzahlungen per Mobile Money, Auszahlungen in FCFA, jeder Franc in Ihrem Kontobuch.",
      navAria: "Fußzeile",
      explore: "Entdecken",
      account: "Konto",
      contact: "Kontakt",
      contactPlaceholder: "Die Kontaktdaten des Supports werden hier veröffentlicht.",
      riskTitle: "Risikohinweis",
      riskBody: "Investitionen sind mit Risiken verbunden. Der Kauf einer Maschine setzt Ihr Kapital einem Risiko aus: Die Auszahlungen und die Rückzahlung Ihres Kapitals am Ende der Laufzeit einer Maschine hängen von der Entwicklung der zugrunde liegenden Projekte für erneuerbare Energie ab und sind nicht garantiert. Die angezeigten Sätze und Jahresschätzungen sind kein Versprechen künftiger Ergebnisse, und vergangene Auszahlungen lassen keinen Schluss auf künftige zu. Sie könnten einen Teil oder das gesamte investierte Geld verlieren. Investieren Sie nur Geld, das Sie es sich leisten können, langfristig investiert zu lassen. Bonusprämien für Videos und Aufgaben sind gering und unterliegen Limits. Nichts auf dieser Seite ist eine persönliche Finanzberatung.",
      copyright: "© {year} Nexis Invest. Alle Beträge in FCFA.",
    },
  },

  it: {
    header: {
      homeAria: "Nexis Invest, home",
      navMain: "Principale",
      navMobile: "Mobile",
      openMenu: "Apri il menu",
      closeMenu: "Chiudi il menu",
    },

    cycle: {
      daily: "ogni giorno",
      every: "ogni {days} giorni",
      one: "{count} ciclo",
      other: "{count} cicli",
    },

    hero: {
      eyebrow: "Investire nelle energie rinnovabili, in FCFA",
      title: "Il suo denaro, ben gestito e investito.",
      lede: "Ogni macchina Nexis è una partecipazione in una società che finanzia progetti solari, eolici, idroelettrici e di biogas. I ricavi di questi progetti remunerano la sua macchina ciclo dopo ciclo, e ogni franco viene annotato nel suo registro.",
      seeHow: "Scopra come funziona",
      badgeDeposits: "Depositi con Mobile Money",
      badgePaid: "Pagato in FCFA",
      badgeLedger: "Ogni franco nel suo registro",
      imageAlt: "Un grande impianto di pannelli solari in pieno sole",
      figcaption: "Schermate del conto mostrate solo a scopo illustrativo.",
      card: {
        payoutCredited: "Pagamento accreditato",
        onInvested: "su {amount} investiti",
        machineCycle: "Macchina solare · ciclo {cycle}",
        onLedger: "Nel registro",
        windMachine: "Macchina eolica",
        termProgress: "Avanzamento della durata",
        cycleOf: "Ciclo {current} di {total}",
        nextPayout: "Prossimo pagamento tra {days} giorni",
        active: "Attiva",
      },
    },

    trust: {
      aria: "I nostri impegni",
      deposits: {
        title: "Depositi con Mobile Money e bonifico bancario",
        text: "Ricarichi il suo portafoglio come già paga di solito. Ogni deposito viene verificato e confermato dal nostro team.",
      },
      fees: {
        title: "Commissioni mostrate prima della conferma",
        text: "Ogni commissione di prelievo viene calcolata e mostrata prima che lei confermi, mai scoperta dopo.",
      },
      ledger: {
        title: "Un registro completo di ogni operazione",
        text: "Depositi, acquisti, pagamenti e prelievi lasciano ciascuno una riga datata, con il saldo successivo.",
      },
      review: {
        title: "Prelievi verificati da una persona",
        text: "Un membro del nostro team esamina ogni richiesta di prelievo prima che il denaro le venga inviato.",
      },
      zone: "Pensato per la zona del franco CFA",
      countries: {
        cameroon: "Camerun",
        ivoryCoast: "Costa d’Avorio",
        senegal: "Senegal",
        benin: "Benin",
        burkinaFaso: "Burkina Faso",
        mali: "Mali",
        niger: "Niger",
        togo: "Togo",
        guineaBissau: "Guinea-Bissau",
        gabon: "Gabon",
        congo: "Congo",
        chad: "Ciad",
        centralAfricanRepublic: "Repubblica Centrafricana",
        equatorialGuinea: "Guinea Equatoriale",
      },
    },

    flow: {
      eyebrow: "Come lavora il suo denaro",
      title: "Dal suo portafoglio a un campo solare, e ritorno.",
      intro: "Cinque passaggi, tutti visibili dal suo conto. Al suo denaro non accade nulla che lei non possa seguire.",
      stepLabel: "Passaggio ",
      steps: {
        deposit: {
          title: "Lei deposita FCFA",
          text: "Con Mobile Money o bonifico bancario. Appena il nostro team lo conferma, l’importo arriva nel suo portafoglio.",
        },
        choose: {
          title: "Lei sceglie una macchina",
          text: "Ogni macchina è una partecipazione in una società dedicata a un tipo di energia rinnovabile.",
        },
        fund: {
          title: "Finanzia progetti reali",
          text: "La società impiega il capitale in impianti solari, eolici, idroelettrici o di biogas.",
        },
        payout: {
          title: "I progetti rendono, lei viene pagato",
          text: "Alla fine di ogni ciclo viene calcolato un pagamento, autorizzato dal nostro team e accreditato a lei.",
        },
        term: {
          title: "Fine della durata: il suo capitale torna",
          text: "Con l’ultimo pagamento, l’importo investito torna nel suo portafoglio. Prelevi a condizioni chiare.",
        },
      },
      ledgerNote: {
        strong: "Ogni movimento del suo denaro è nel suo registro",
        rest: " — il deposito, l’acquisto, ogni pagamento e ogni prelievo, con il saldo successivo.",
      },
    },

    machines: {
      title: "Scelga la società in cui lavora il suo denaro.",
      intro: "Una macchina è la sua partecipazione in una società che finanzia un tipo di energia rinnovabile. Ciascuna mostra prezzo, tasso per ciclo e durata prima dell’acquisto.",
      openAccountToInvest: "Apra un conto per investire",
      price: "Prezzo",
      annual: "≈ {rate}% all’anno — una stima, non una promessa",
      termCapital: "· il suo capitale viene restituito con l’ultimo pagamento",
      choose: "Scelga {name}",
      chooseAria: "Apra un conto per scegliere {name}",
      maxPerPerson: "Fino a {count} per persona",
      preparing: "Le macchine e le loro condizioni sono in preparazione. Apra un conto e le vedrà non appena saranno disponibili.",
      riskNote: "I tassi sono stabiliti per ogni macchina e registrati al momento dell’acquisto. Non sono garantiti: i pagamenti, e la restituzione del suo capitale al termine della durata, dipendono dall’andamento dei progetti sottostanti.",
      readRisks: "Legga i rischi",
    },

    categories: {
      solar: {
        label: "Solare",
        companies: "Società solari",
        blurb: "Sistemi solari domestici, impianti sui tetti e mini-reti di villaggio che trasformano la luce del giorno in elettricità affidabile.",
        alt: "Impianto di energia solare",
      },
      wind: {
        label: "Eolico",
        companies: "Società eoliche",
        blurb: "Turbine in siti con vento costante, che alimentano comunità e imprese fuori dalla portata della rete.",
        alt: "Turbine eoliche in campo aperto",
      },
      hydro: {
        label: "Idroelettrico",
        companies: "Società idroelettriche",
        blurb: "Micro-centrali ad acqua fluente che ricavano energia costante dall’acqua corrente, giorno e notte.",
        alt: "Impianto idroelettrico su un fiume",
      },
      biogas: {
        label: "Biogas",
        companies: "Società di biogas",
        blurb: "Digestori che trasformano i rifiuti agricoli e alimentari in gas per cucinare, riscaldare e produrre elettricità.",
        alt: "Impianto di biogas",
      },
    },

    energy: {
      title: "Perché investiamo nell’energia e come la gestiamo.",
      intro: "Il suo denaro non resta fermo né viene disperso. Va a società che costruiscono l’elettricità di cui la regione ha bisogno, secondo regole che può leggere e un registro che può controllare.",
      imageAlt: "Un gruppo di professionisti esamina il lavoro insieme attorno a un tavolo",
      points: {
        demand: {
          title: "L’energia è essenziale e la domanda continua a crescere",
          text: "Case, aziende agricole, cliniche e officine hanno bisogno di elettricità ogni giorno. In gran parte della regione un’elettricità affidabile resta fuori portata per molti. I progetti che colmano questo divario rispondono a un bisogno destinato a durare, e questo si addice a un capitale paziente, di lungo periodo.",
        },
        spread: {
          title: "Il capitale è distribuito tra più tipi di progetto",
          text: "Le macchine sono organizzate per tecnologia — solare, eolico, idroelettrico e biogas — così il capitale non resta legato a un solo tipo di impianto, ed è lei a decidere dove va la sua quota.",
        },
        authorised: {
          title: "I pagamenti sono calcolati per ciclo e autorizzati da persone",
          text: "Alla fine di ogni ciclo i pagamenti sono calcolati sul tasso di ciascuna macchina. Il nostro team esamina l’intera elaborazione, la verifica e la autorizza prima di qualsiasi accredito.",
        },
        ledger: {
          title: "Ogni movimento compare nel suo registro",
          text: "Ogni deposito, acquisto, pagamento, bonus e prelievo è una riga datata nel suo conto, con il saldo successivo.",
        },
      },
      example: {
        eyebrow: "Come si calcola un pagamento",
        formulaStart: "Ogni ciclo: importo investito",
        formulaEnd: "il tasso della macchina",
        returnedAfter: "Dopo {cycles}, i {amount} investiti vengono restituiti con l’ultimo pagamento. ",
        returnedAtEnd: "Al termine della durata, l’importo investito viene restituito con l’ultimo pagamento. ",
        basedOnTerms: "In base alle condizioni attuali; non è una garanzia.",
        noGuarantee: "Non è una garanzia: entrambi dipendono dall’andamento dei progetti.",
      },
    },

    earn: {
      eyebrow: "Guadagnare qualcosa in più",
      title: "Piccoli premi bonus, accanto alle sue macchine.",
      imageAlt: "Una persona controlla il proprio conto sullo smartphone",
      videos: {
        title: "Guardare brevi video",
        text: "Guardi un video fino alla fine e un piccolo premio viene accreditato sul suo portafoglio, entro un limite giornaliero.",
      },
      tasks: {
        title: "Completare attività semplici",
        text: "Completi le attività pubblicate dal nostro team per un bonus una tantum, annotato nel suo registro come tutto il resto.",
      },
      note: "Sono piccoli extra. Le sue macchine restano il cuore del suo investimento.",
      cta: "Inizi ora",
    },

    faq: {
      eyebrow: "Domande",
      title: "Risposte chiare prima di investire.",
      intro: "Ciò che si chiede più spesso prima di aprire un conto, rischi compresi.",
      items: {
        where: {
          q: "Dove va il mio denaro?",
          a: "Quando acquista una macchina, il suo denaro diventa una partecipazione in una società che finanzia un tipo di progetto di energia rinnovabile: solare, eolico, idroelettrico o biogas. Ogni macchina indica quale prima dell’acquisto. Sono i ricavi di questi progetti a finanziare i pagamenti della macchina.",
        },
        payouts: {
          q: "Come vengono calcolati i pagamenti?",
          a: "Ogni ciclo paga il tasso della macchina sull’importo che lei ha investito. Dopo l’ultimo ciclo della durata, l’importo investito viene restituito insieme a quell’ultimo pagamento. Tassi e durate sono stabiliti per ogni macchina e mostrati prima dell’acquisto. Il nostro team esamina e autorizza ogni elaborazione dei pagamenti prima che venga accreditata sul suo portafoglio e scritta nel suo registro.",
        },
        deposit: {
          q: "Come effettuo un deposito?",
          a: "Apra un conto, avvii un deposito e paghi con Mobile Money o bonifico bancario usando il riferimento che le viene fornito. Appena il nostro team conferma il pagamento, l’importo viene accreditato sul suo portafoglio in FCFA e registrato nel suo registro.",
        },
        withdraw: {
          q: "Quando posso prelevare e quanto costa?",
          a: "Può richiedere un prelievo dal saldo del suo portafoglio. La commissione, gli importi minimo e massimo e ogni condizione, come i giorni in cui i prelievi sono aperti, sono indicati nel suo conto, e la commissione esatta è mostrata prima della conferma. Un membro del nostro team esamina ogni richiesta prima che il denaro venga inviato.",
        },
        guarantee: {
          q: "Il mio capitale è garantito?",
          a: "No. Come in ogni investimento, acquistare una macchina espone il suo capitale a un rischio. I pagamenti, e la restituzione del suo capitale al termine della durata, dipendono dall’andamento dei progetti di energia rinnovabile sottostanti; un tasso non è una promessa di risultati futuri. Potrebbe perdere una parte o la totalità del denaro investito. Investa solo ciò che può permettersi di lasciare investito a lungo termine.",
        },
        follow: {
          q: "Come seguo il mio investimento?",
          a: "Il suo conto mostra ogni macchina che possiede, a che punto è del ciclo in corso e quando è previsto il prossimo pagamento, insieme al saldo del portafoglio. Il registro elenca ogni movimento — depositi, acquisti, pagamenti, bonus e prelievi — con il saldo dopo ciascuno.",
        },
      },
    },

    closing: {
      title: "Metta il suo denaro al servizio dell’energia di cui l’Africa ha bisogno.",
      text: "Apra un conto, legga le condizioni di ogni macchina e investa solo quando si sente pronto. Depositi con Mobile Money; segua ogni franco nel suo registro.",
    },

    footer: {
      blurb: "Macchine che finanziano società di energia rinnovabile, per i risparmiatori della zona del franco CFA. Depositi con Mobile Money, pagamenti in FCFA, ogni franco nel suo registro.",
      navAria: "Piè di pagina",
      explore: "Esplora",
      account: "Conto",
      contact: "Contatti",
      contactPlaceholder: "I contatti dell’assistenza saranno pubblicati qui.",
      riskTitle: "Avvertenza sui rischi",
      riskBody: "Investire comporta dei rischi. L’acquisto di una macchina espone il suo capitale a un rischio: i pagamenti, e la restituzione del suo capitale al termine della durata di una macchina, dipendono dall’andamento dei progetti di energia rinnovabile sottostanti e non sono garantiti. I tassi e le stime annue mostrate non sono una promessa di risultati futuri, e i pagamenti passati non predicono quelli futuri. Potrebbe perdere una parte o la totalità del denaro investito. Investa solo denaro che può permettersi di lasciare investito a lungo termine. I premi bonus per video e attività sono modesti e soggetti a limiti. Nulla in questa pagina costituisce una consulenza finanziaria personalizzata.",
      copyright: "© {year} Nexis Invest. Tutti gli importi in FCFA.",
    },
  },
};
