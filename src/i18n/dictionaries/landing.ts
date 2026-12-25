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
      eyebrow: "Multi-sector investing, in FCFA",
      title: "Your money, invested in tangible businesses.",
      lede: "Each Nexis machine is a stake in a company working in renewable energy (our flagship sector), Bitcoin mining, agriculture or real estate. The company’s earnings pay your machine cycle after cycle, and every franc is recorded on your ledger.",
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
        title: "Mobile Money deposits",
        text: "Pay with MTN MoMo or Orange Money. Each payment is matched to your account and recorded on your ledger.",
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
      zone: "Built for Africa’s growth",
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
      title: "From your wallet to a working business, and back to you.",
      intro: "Five steps, each one visible from your account. Nothing happens to your money that you can’t follow.",
      stepLabel: "Step ",
      steps: {
        deposit: {
          title: "You deposit FCFA",
          text: "By MTN MoMo or Orange Money. Your payment is matched to your account and the amount lands in your wallet.",
        },
        choose: {
          title: "You choose a machine",
          text: "Each machine is a stake in a company (a société) devoted to a single activity, shown before you buy.",
        },
        fund: {
          title: "It funds real projects",
          text: "The company puts the capital to work in energy installations, Bitcoin mining machines, farms or property.",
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
      intro: "A machine is your stake in a company that runs one kind of activity: renewable energy, agriculture, real estate or Bitcoin mining. Each shows its price, its rate per cycle and its term before you buy.",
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
      /** "How a mining machine works" explainer inside the machines section. */
      mining: {
        eyebrow: "Bitcoin mining",
        title: "How a mining machine works",
        steps: {
          fund: {
            title: "Your stake buys mining power",
            text: "It helps pay for Bitcoin mining machines: specialised computers that process transactions on the Bitcoin network and are rewarded in bitcoin.",
          },
          run: {
            title: "It pays for the electricity",
            text: "Mining machines run day and night. Your money also covers their electricity and upkeep: cooling, maintenance and repairs.",
          },
          earn: {
            title: "What is earned funds the payouts",
            text: "The bitcoin the machines earn, minus those running costs, is what pays the machine’s payouts.",
          },
        },
        riskTitle: "The risk",
        risk: "Mining income depends on the bitcoin price, on mining difficulty (which rises as more machines compete worldwide) and on the cost of electricity. It can fall sharply or stop altogether, and your capital is at risk. Payouts are not guaranteed.",
        details: "Each mining machine’s description says what equipment it funds. Read it before you buy.",
      },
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
      mining: {
        label: "Bitcoin mining",
        companies: "Bitcoin mining companies",
        blurb: "Your stake helps fund Bitcoin mining machines and the electricity and upkeep they need. Income depends on the bitcoin price, mining difficulty and power costs, so it can fall sharply or stop.",
        alt: "Rows of Bitcoin mining machines in a warehouse",
      },
      agriculture: {
        label: "Agriculture",
        companies: "Agricultural companies",
        blurb: "Farms that grow and sell crops, from planting to harvest. Income depends on weather, crop disease and market prices, so a poor season can cut or delay payouts.",
        alt: "A tea plantation on terraced green hills",
      },
      real_estate: {
        label: "Real estate",
        companies: "Real-estate companies",
        blurb: "Homes and buildings that earn rent or are sold on. Income depends on tenants, local property prices and building costs, and property can be slow to sell.",
        alt: "A two-storey residential building",
      },
    },

    energy: {
      title: "Why energy comes first, and how we manage your money.",
      intro: "Your money is not left idle. Our flagship is energy: companies building the power the region needs. Bitcoin mining, agriculture and real estate complete the range, under rules you can read and a ledger you can check.",
      imageAlt: "A technician cleaning solar panels on a solar farm",
      points: {
        demand: {
          title: "Energy is essential, and demand keeps growing",
          text: "Homes, farms, clinics and workshops need power every day. Across much of the region, reliable electricity is still out of reach for many. Projects that close that gap meet a need that does not go away, which suits patient, long-term money.",
        },
        spread: {
          title: "Capital is spread across several sectors",
          text: "Machines are organised by category — solar, wind, hydro and biogas, as well as Bitcoin mining, agriculture and real estate — so capital is not tied to a single activity, and you decide where your share goes. Spreading it does not remove risk.",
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
          a: "When you buy a machine, your money becomes a stake in a company (a société) that runs one kind of activity: renewable energy (solar, wind, hydro or biogas), agriculture, real estate or Bitcoin mining. Each machine shows its category and a description before you buy. The income from that activity is what pays the machine’s payouts. For a mining machine, your money helps pay for the mining equipment and the electricity and upkeep it needs.",
        },
        payouts: {
          q: "How are payouts calculated?",
          a: "Each cycle pays the machine’s rate on the amount you invested. After the final cycle of the term, your invested amount is returned together with that last payout. Rates and terms are set per machine and shown before you buy. Our team reviews and authorises every payout run before it is credited to your wallet and written to your ledger.",
        },
        deposit: {
          q: "How do I deposit?",
          a: "Open an account, start a deposit on the Deposit page and send the amount by MTN MoMo or Orange Money. If you pay from the number registered on your account, the payment is credited automatically when it arrives; from another number, you confirm it with the transaction ID from your SMS. The amount is credited to your wallet in FCFA and recorded on your ledger.",
        },
        withdraw: {
          q: "When can I withdraw, and what does it cost?",
          a: "You can request a withdrawal from your wallet balance. The fee, the minimum and maximum amounts and any conditions, such as the days withdrawals are open, are set out in your account, and the exact fee is shown before you confirm. A member of our team reviews each request before the money is sent.",
        },
        guarantee: {
          q: "Is my capital guaranteed?",
          a: "No. Like any investment, buying a machine puts your capital at risk. Payouts, and the return of your capital at the end of the term, depend on how the underlying business performs — energy projects, farms, property or Bitcoin mining; a rate is not a promise of future results. You could lose some or all of the money you invest. Only invest what you can afford to leave invested for the long term.",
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
      blurb: "Machines that fund companies in renewable energy, Bitcoin mining, agriculture and real estate, for savers who want to take part in Africa’s growth. Deposits by Mobile Money, payouts in FCFA, every franc on your ledger.",
      navAria: "Footer",
      explore: "Explore",
      account: "Account",
      contact: "Contact",
      contactPlaceholder: "Support contact details will be published here.",
      riskTitle: "Risk disclosure",
      riskBody: "Investing involves risk. Buying a machine puts your capital at risk: payouts, and the return of your capital at the end of a machine’s term, depend on the performance of the underlying activity — renewable energy, Bitcoin mining, agriculture or real estate — and are not guaranteed. For mining machines, income also depends on the bitcoin price, which is volatile and can fall sharply in a short time. Rates and annual estimates shown are not a promise of future results, and past payouts do not predict future ones. You could lose some or all of the money you invest. Only invest money you can afford to leave invested for the long term. Bonus rewards for videos and tasks are small and subject to limits. Nothing on this page is personal financial advice.",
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
      eyebrow: "Investissement multisectoriel, en FCFA",
      title: "Votre argent, investi dans des activités concrètes.",
      lede: "Chaque machine Nexis est une participation dans une société active dans l’énergie renouvelable (notre secteur phare), le minage de Bitcoin, l’agriculture ou l’immobilier. Ses revenus rémunèrent votre machine cycle après cycle, et chaque franc est inscrit sur votre registre.",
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
        title: "Dépôts par Mobile Money",
        text: "Payez par MTN MoMo ou Orange Money. Chaque paiement est rattaché à votre compte et inscrit sur votre registre.",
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
      zone: "Conçu pour la croissance de l’Afrique",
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
      title: "De votre portefeuille à une activité concrète, et retour vers vous.",
      intro: "Cinq étapes, toutes visibles depuis votre compte. Rien n’arrive à votre argent sans que vous puissiez le suivre.",
      stepLabel: "Étape ",
      steps: {
        deposit: {
          title: "Vous déposez des FCFA",
          text: "Par MTN MoMo ou Orange Money. Votre paiement est rattaché à votre compte et le montant arrive dans votre portefeuille.",
        },
        choose: {
          title: "Vous choisissez une machine",
          text: "Chaque machine est une participation dans une société dédiée à une seule activité, indiquée avant l’achat.",
        },
        fund: {
          title: "Elle finance de vrais projets",
          text: "La société met le capital au travail : installations d’énergie, machines de minage de Bitcoin, exploitations agricoles ou immobilier.",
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
      intro: "Une machine est votre participation dans une société qui exerce un type d’activité : énergie renouvelable, agriculture, immobilier ou minage de Bitcoin. Chacune affiche son prix, son taux par cycle et son terme avant l’achat.",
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
      mining: {
        eyebrow: "Minage de Bitcoin",
        title: "Comment fonctionne une machine de minage",
        steps: {
          fund: {
            title: "Votre participation finance de la puissance de minage",
            text: "Elle contribue à payer des machines de minage de Bitcoin : des ordinateurs spécialisés qui traitent les transactions du réseau Bitcoin et sont rémunérés en bitcoins.",
          },
          run: {
            title: "Elle paie l’électricité",
            text: "Les machines de minage tournent jour et nuit. Votre argent couvre aussi leur électricité et leur entretien : refroidissement, maintenance et réparations.",
          },
          earn: {
            title: "Ce qui est gagné finance les versements",
            text: "Les bitcoins gagnés par les machines, moins ces frais de fonctionnement, servent à payer les versements de la machine.",
          },
        },
        riskTitle: "Le risque",
        risk: "Les revenus du minage dépendent du cours du bitcoin, de la difficulté de minage (qui augmente lorsque davantage de machines sont en concurrence dans le monde) et du coût de l’électricité. Ils peuvent chuter fortement ou s’arrêter complètement, et votre capital est exposé à un risque. Les versements ne sont pas garantis.",
        details: "La description de chaque machine de minage indique l’équipement qu’elle finance. Lisez-la avant d’acheter.",
      },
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
      mining: {
        label: "Minage Bitcoin",
        companies: "Sociétés de minage de Bitcoin",
        blurb: "Votre participation contribue à financer des machines de minage de Bitcoin ainsi que l’électricité et l’entretien dont elles ont besoin. Les revenus dépendent du cours du bitcoin, de la difficulté de minage et du coût de l’électricité : ils peuvent chuter fortement ou s’arrêter.",
        alt: "Rangées de machines de minage de Bitcoin dans un entrepôt",
      },
      agriculture: {
        label: "Agriculture",
        companies: "Sociétés agricoles",
        blurb: "Des exploitations qui cultivent et vendent leurs récoltes, des semis à la moisson. Les revenus dépendent de la météo, des maladies des cultures et des prix du marché : une mauvaise saison peut réduire ou retarder les versements.",
        alt: "Une plantation de thé sur des collines verdoyantes en terrasses",
      },
      real_estate: {
        label: "Immobilier",
        companies: "Sociétés immobilières",
        blurb: "Des logements et des bâtiments qui rapportent des loyers ou sont revendus. Les revenus dépendent des locataires, des prix de l’immobilier local et des coûts de construction, et un bien peut mettre du temps à se vendre.",
        alt: "Un immeuble résidentiel de deux étages",
      },
    },

    energy: {
      title: "Pourquoi l’énergie passe en premier, et comment nous gérons votre argent.",
      intro: "Votre argent ne dort pas. Notre secteur phare est l’énergie : des sociétés qui produisent l’électricité dont la région a besoin. Le minage de Bitcoin, l’agriculture et l’immobilier complètent l’offre, selon des règles que vous pouvez lire et un registre que vous pouvez vérifier.",
      imageAlt: "Un technicien nettoie des panneaux solaires sur une centrale solaire",
      points: {
        demand: {
          title: "L’énergie est essentielle, et la demande ne cesse de croître",
          text: "Les foyers, les exploitations agricoles, les cliniques et les ateliers ont besoin d’électricité chaque jour. Dans une grande partie de la région, une électricité fiable reste hors de portée pour beaucoup. Les projets qui comblent cet écart répondent à un besoin durable, ce qui convient à un argent patient, placé sur le long terme.",
        },
        spread: {
          title: "Le capital est réparti entre plusieurs secteurs",
          text: "Les machines sont organisées par catégorie — solaire, éolien, hydroélectrique et biogaz, mais aussi minage de Bitcoin, agriculture et immobilier — afin que le capital ne soit pas lié à une seule activité, et c’est vous qui décidez où va votre part. Cette répartition ne supprime pas le risque.",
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
          a: "Lorsque vous achetez une machine, votre argent devient une participation dans une société qui exerce un type d’activité : énergie renouvelable (solaire, éolien, hydroélectrique ou biogaz), agriculture, immobilier ou minage de Bitcoin. Chaque machine indique sa catégorie et sa description avant l’achat. Ce sont les revenus de cette activité qui financent les versements de la machine. Pour une machine de minage, votre argent contribue à payer l’équipement de minage ainsi que l’électricité et l’entretien dont il a besoin.",
        },
        payouts: {
          q: "Comment les versements sont-ils calculés ?",
          a: "Chaque cycle verse le taux de la machine sur le montant que vous avez investi. Après le dernier cycle du terme, le montant investi vous est restitué avec ce dernier versement. Les taux et les termes sont fixés par machine et affichés avant l’achat. Notre équipe examine et autorise chaque traitement de versements avant qu’il ne soit crédité sur votre portefeuille et inscrit sur votre registre.",
        },
        deposit: {
          q: "Comment déposer de l’argent ?",
          a: "Ouvrez un compte, lancez un dépôt depuis la page Dépôt et envoyez le montant par MTN MoMo ou Orange Money. Si vous payez depuis le numéro enregistré sur votre compte, le paiement est crédité automatiquement dès son arrivée ; depuis un autre numéro, vous le confirmez avec l’ID de transaction reçu par SMS. Le montant est crédité sur votre portefeuille en FCFA et inscrit sur votre registre.",
        },
        withdraw: {
          q: "Quand puis-je retirer, et à quel coût ?",
          a: "Vous pouvez demander un retrait sur le solde de votre portefeuille. Les frais, les montants minimum et maximum ainsi que toutes les conditions, comme les jours d’ouverture des retraits, sont précisés dans votre compte, et le montant exact des frais est affiché avant votre confirmation. Un membre de notre équipe examine chaque demande avant l’envoi de l’argent.",
        },
        guarantee: {
          q: "Mon capital est-il garanti ?",
          a: "Non. Comme tout investissement, l’achat d’une machine expose votre capital à un risque. Les versements, ainsi que la restitution de votre capital à la fin du terme, dépendent de la performance de l’activité sous-jacente — projets énergétiques, exploitations agricoles, immobilier ou minage de Bitcoin ; un taux n’est pas une promesse de résultats futurs. Vous pourriez perdre tout ou partie de l’argent que vous investissez. N’investissez que ce que vous pouvez vous permettre de laisser investi sur le long terme.",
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
      blurb: "Des machines qui financent des sociétés d’énergie renouvelable, de minage de Bitcoin, d’agriculture et d’immobilier, pour les épargnants qui veulent prendre part à la croissance de l’Afrique. Dépôts par Mobile Money, versements en FCFA, chaque franc sur votre registre.",
      navAria: "Pied de page",
      explore: "Explorer",
      account: "Compte",
      contact: "Contact",
      contactPlaceholder: "Les coordonnées du support seront publiées ici.",
      riskTitle: "Avertissement sur les risques",
      riskBody: "Investir comporte des risques. L’achat d’une machine expose votre capital à un risque : les versements, ainsi que la restitution de votre capital à la fin du terme d’une machine, dépendent de la performance de l’activité sous-jacente — énergie renouvelable, minage de Bitcoin, agriculture ou immobilier — et ne sont pas garantis. Pour les machines de minage, les revenus dépendent aussi du cours du bitcoin, qui est volatil et peut chuter fortement en peu de temps. Les taux et les estimations annuelles affichés ne constituent pas une promesse de résultats futurs, et les versements passés ne préjugent pas des versements futurs. Vous pourriez perdre tout ou partie de l’argent que vous investissez. N’investissez que de l’argent que vous pouvez vous permettre de laisser investi sur le long terme. Les récompenses bonus pour les vidéos et les tâches sont modestes et soumises à des plafonds. Rien sur cette page ne constitue un conseil financier personnalisé.",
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
      eyebrow: "Inversión multisectorial, en FCFA",
      title: "Su dinero, invertido en actividades concretas.",
      lede: "Cada máquina Nexis es una participación en una empresa que opera en energía renovable (nuestro sector insignia), minería de Bitcoin, agricultura o sector inmobiliario. Los ingresos de esa empresa remuneran su máquina ciclo tras ciclo, y cada franco queda anotado en su registro.",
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
        title: "Depósitos por Mobile Money",
        text: "Pague con MTN MoMo u Orange Money. Cada pago se asocia a su cuenta y queda anotado en su registro.",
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
      zone: "Pensado para el crecimiento de África",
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
      title: "De su cartera a una actividad concreta, y de vuelta a usted.",
      intro: "Cinco pasos, todos visibles desde su cuenta. Nada le ocurre a su dinero sin que usted pueda seguirlo.",
      stepLabel: "Paso ",
      steps: {
        deposit: {
          title: "Usted deposita FCFA",
          text: "Por MTN MoMo u Orange Money. Su pago se asocia a su cuenta y el importe llega a su cartera.",
        },
        choose: {
          title: "Usted elige una máquina",
          text: "Cada máquina es una participación en una empresa dedicada a una sola actividad, indicada antes de comprar.",
        },
        fund: {
          title: "Financia proyectos reales",
          text: "La empresa pone el capital a trabajar: instalaciones de energía, máquinas de minería de Bitcoin, explotaciones agrícolas o inmuebles.",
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
      intro: "Una máquina es su participación en una empresa que desarrolla un tipo de actividad: energía renovable, agricultura, sector inmobiliario o minería de Bitcoin. Cada una muestra su precio, su tasa por ciclo y su plazo antes de comprar.",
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
      mining: {
        eyebrow: "Minería de Bitcoin",
        title: "Cómo funciona una máquina de minería",
        steps: {
          fund: {
            title: "Su participación financia potencia de minería",
            text: "Ayuda a pagar máquinas de minería de Bitcoin: ordenadores especializados que procesan las transacciones de la red Bitcoin y reciben a cambio bitcoins.",
          },
          run: {
            title: "Paga la electricidad",
            text: "Las máquinas de minería funcionan día y noche. Su dinero cubre también su electricidad y su mantenimiento: refrigeración, revisiones y reparaciones.",
          },
          earn: {
            title: "Lo que se gana financia los pagos",
            text: "Los bitcoins que ganan las máquinas, menos esos costes de funcionamiento, son los que pagan los abonos de la máquina.",
          },
        },
        riskTitle: "El riesgo",
        risk: "Los ingresos de la minería dependen del precio del bitcoin, de la dificultad de minería (que aumenta cuando más máquinas compiten en todo el mundo) y del coste de la electricidad. Pueden caer bruscamente o detenerse por completo, y su capital está en riesgo. Los pagos no están garantizados.",
        details: "La descripción de cada máquina de minería indica qué equipo financia. Léala antes de comprar.",
      },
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
      mining: {
        label: "Minería de Bitcoin",
        companies: "Empresas de minería de Bitcoin",
        blurb: "Su participación ayuda a financiar máquinas de minería de Bitcoin y la electricidad y el mantenimiento que necesitan. Los ingresos dependen del precio del bitcoin, de la dificultad de minería y del coste de la energía, por lo que pueden caer bruscamente o detenerse.",
        alt: "Filas de máquinas de minería de Bitcoin en un almacén",
      },
      agriculture: {
        label: "Agricultura",
        companies: "Empresas agrícolas",
        blurb: "Explotaciones que cultivan y venden sus cosechas, desde la siembra hasta la recolección. Los ingresos dependen del clima, de las plagas y de los precios de mercado, por lo que una mala temporada puede reducir o retrasar los pagos.",
        alt: "Una plantación de té en colinas verdes escalonadas",
      },
      real_estate: {
        label: "Inmobiliario",
        companies: "Empresas inmobiliarias",
        blurb: "Viviendas y edificios que generan alquileres o se revenden. Los ingresos dependen de los inquilinos, de los precios inmobiliarios locales y de los costes de construcción, y un inmueble puede tardar en venderse.",
        alt: "Un edificio residencial de dos plantas",
      },
    },

    energy: {
      title: "Por qué la energía va primero y cómo gestionamos su dinero.",
      intro: "Su dinero no queda parado. Nuestro sector insignia es la energía: empresas que producen la electricidad que la región necesita. La minería de Bitcoin, la agricultura y el sector inmobiliario completan la oferta, con reglas que usted puede leer y un registro que puede comprobar.",
      imageAlt: "Un técnico limpia paneles solares en una planta solar",
      points: {
        demand: {
          title: "La energía es esencial y la demanda no deja de crecer",
          text: "Hogares, explotaciones agrícolas, clínicas y talleres necesitan electricidad cada día. En buena parte de la región, una electricidad fiable sigue fuera del alcance de muchos. Los proyectos que cierran esa brecha atienden una necesidad que no desaparece, algo que encaja con un dinero paciente y a largo plazo.",
        },
        spread: {
          title: "El capital se reparte entre varios sectores",
          text: "Las máquinas se organizan por categoría —solar, eólica, hidroeléctrica y biogás, además de minería de Bitcoin, agricultura e inmobiliario— de modo que el capital no queda atado a una sola actividad, y usted decide dónde va su parte. Repartirlo no elimina el riesgo.",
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
          a: "Cuando compra una máquina, su dinero se convierte en una participación en una empresa que desarrolla un tipo de actividad: energía renovable (solar, eólica, hidroeléctrica o biogás), agricultura, sector inmobiliario o minería de Bitcoin. Cada máquina indica su categoría y su descripción antes de la compra. Los ingresos de esa actividad son los que pagan los abonos de la máquina. En una máquina de minería, su dinero ayuda a pagar el equipo de minería y la electricidad y el mantenimiento que necesita.",
        },
        payouts: {
          q: "¿Cómo se calculan los pagos?",
          a: "Cada ciclo paga la tasa de la máquina sobre el importe que usted invirtió. Tras el último ciclo del plazo, el importe invertido se devuelve junto con ese último pago. Las tasas y los plazos se fijan por máquina y se muestran antes de comprar. Nuestro equipo revisa y autoriza cada ronda de pagos antes de que se abone en su cartera y se anote en su registro.",
        },
        deposit: {
          q: "¿Cómo hago un depósito?",
          a: "Abra una cuenta, inicie un depósito en la página Depósito y envíe el importe por MTN MoMo u Orange Money. Si paga desde el número registrado en su cuenta, el pago se abona automáticamente en cuanto llega; desde otro número, lo confirma con el ID de transacción de su SMS. El importe se abona en su cartera en FCFA y queda anotado en su registro.",
        },
        withdraw: {
          q: "¿Cuándo puedo retirar y cuánto cuesta?",
          a: "Puede solicitar un retiro del saldo de su cartera. La comisión, los importes mínimo y máximo y cualquier condición, como los días en que los retiros están abiertos, se detallan en su cuenta, y la comisión exacta se muestra antes de que usted confirme. Un miembro de nuestro equipo revisa cada solicitud antes de enviar el dinero.",
        },
        guarantee: {
          q: "¿Está garantizado mi capital?",
          a: "No. Como en cualquier inversión, comprar una máquina pone su capital en riesgo. Los pagos, y la devolución de su capital al final del plazo, dependen del rendimiento de la actividad subyacente —proyectos energéticos, explotaciones agrícolas, inmuebles o minería de Bitcoin—; una tasa no es una promesa de resultados futuros. Podría perder parte o la totalidad del dinero que invierta. Invierta solo lo que pueda permitirse dejar invertido a largo plazo.",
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
      blurb: "Máquinas que financian empresas de energía renovable, minería de Bitcoin, agricultura e inmobiliario, para ahorradores que quieren participar en el crecimiento de África. Depósitos por Mobile Money, pagos en FCFA, cada franco en su registro.",
      navAria: "Pie de página",
      explore: "Explorar",
      account: "Cuenta",
      contact: "Contacto",
      contactPlaceholder: "Los datos de contacto del soporte se publicarán aquí.",
      riskTitle: "Advertencia de riesgo",
      riskBody: "Invertir conlleva riesgos. Comprar una máquina pone su capital en riesgo: los pagos, y la devolución de su capital al final del plazo de una máquina, dependen del rendimiento de la actividad subyacente —energía renovable, minería de Bitcoin, agricultura o sector inmobiliario— y no están garantizados. En las máquinas de minería, los ingresos dependen además del precio del bitcoin, que es volátil y puede caer bruscamente en poco tiempo. Las tasas y las estimaciones anuales mostradas no son una promesa de resultados futuros, y los pagos pasados no predicen los futuros. Podría perder parte o la totalidad del dinero que invierta. Invierta solo dinero que pueda permitirse dejar invertido a largo plazo. Las recompensas por vídeos y tareas son pequeñas y están sujetas a límites. Nada de lo que figura en esta página constituye asesoramiento financiero personalizado.",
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
      eyebrow: "Branchenübergreifend investieren, in FCFA",
      title: "Ihr Geld, investiert in reale Unternehmen.",
      lede: "Jede Nexis-Maschine ist eine Beteiligung an einem Unternehmen aus einem der Bereiche erneuerbare Energie (unser Schwerpunkt), Bitcoin-Mining, Landwirtschaft oder Immobilien. Die Erträge dieses Unternehmens vergüten Ihre Maschine Zyklus für Zyklus, und jeder Franc wird in Ihrem Kontobuch festgehalten.",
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
        title: "Einzahlungen per Mobile Money",
        text: "Zahlen Sie mit MTN MoMo oder Orange Money. Jede Zahlung wird Ihrem Konto zugeordnet und in Ihrem Kontobuch erfasst.",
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
      zone: "Gemacht für Afrikas Wachstum",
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
      title: "Von Ihrem Guthaben in ein reales Unternehmen – und zurück zu Ihnen.",
      intro: "Fünf Schritte, jeder davon in Ihrem Konto sichtbar. Mit Ihrem Geld geschieht nichts, was Sie nicht nachvollziehen können.",
      stepLabel: "Schritt ",
      steps: {
        deposit: {
          title: "Sie zahlen FCFA ein",
          text: "Per MTN MoMo oder Orange Money. Ihre Zahlung wird Ihrem Konto zugeordnet und der Betrag erscheint in Ihrem Guthaben.",
        },
        choose: {
          title: "Sie wählen eine Maschine",
          text: "Jede Maschine ist eine Beteiligung an einem Unternehmen mit einer einzigen Tätigkeit, die vor dem Kauf angezeigt wird.",
        },
        fund: {
          title: "Sie finanziert echte Projekte",
          text: "Das Unternehmen setzt das Kapital ein: Energieanlagen, Bitcoin-Mining-Maschinen, landwirtschaftliche Betriebe oder Immobilien.",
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
      intro: "Eine Maschine ist Ihre Beteiligung an einem Unternehmen, das eine bestimmte Tätigkeit ausübt: erneuerbare Energie, Landwirtschaft, Immobilien oder Bitcoin-Mining. Jede zeigt Preis, Satz je Zyklus und Laufzeit, bevor Sie kaufen.",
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
      mining: {
        eyebrow: "Bitcoin-Mining",
        title: "So funktioniert eine Mining-Maschine",
        steps: {
          fund: {
            title: "Ihre Beteiligung finanziert Rechenleistung",
            text: "Sie trägt zur Bezahlung von Bitcoin-Mining-Maschinen bei: spezialisierte Computer, die Transaktionen im Bitcoin-Netzwerk verarbeiten und dafür in Bitcoin entlohnt werden.",
          },
          run: {
            title: "Sie bezahlt den Strom",
            text: "Mining-Maschinen laufen Tag und Nacht. Ihr Geld deckt auch deren Strom und Unterhalt – Kühlung, Wartung und Reparaturen.",
          },
          earn: {
            title: "Was erwirtschaftet wird, finanziert die Auszahlungen",
            text: "Die Bitcoin, die die Maschinen erwirtschaften, abzüglich dieser Betriebskosten, finanzieren die Auszahlungen der Maschine.",
          },
        },
        riskTitle: "Das Risiko",
        risk: "Die Mining-Erträge hängen vom Bitcoin-Kurs, von der Mining-Schwierigkeit (die steigt, wenn weltweit mehr Maschinen konkurrieren) und von den Stromkosten ab. Sie können stark sinken oder ganz ausbleiben, und Ihr Kapital ist einem Risiko ausgesetzt. Die Auszahlungen sind nicht garantiert.",
        details: "Die Beschreibung jeder Mining-Maschine nennt die Ausrüstung, die sie finanziert. Lesen Sie sie vor dem Kauf.",
      },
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
      mining: {
        label: "Bitcoin-Mining",
        companies: "Bitcoin-Mining-Unternehmen",
        blurb: "Ihre Beteiligung hilft, Bitcoin-Mining-Maschinen sowie den Strom und Unterhalt, den sie brauchen, zu finanzieren. Die Erträge hängen vom Bitcoin-Kurs, von der Mining-Schwierigkeit und von den Stromkosten ab und können daher stark sinken oder ganz ausbleiben.",
        alt: "Reihen von Bitcoin-Mining-Maschinen in einer Halle",
      },
      agriculture: {
        label: "Landwirtschaft",
        companies: "Landwirtschaftsunternehmen",
        blurb: "Betriebe, die Feldfrüchte anbauen und verkaufen – von der Aussaat bis zur Ernte. Die Erträge hängen von Wetter, Pflanzenkrankheiten und Marktpreisen ab; eine schlechte Saison kann Auszahlungen verringern oder verzögern.",
        alt: "Eine Teeplantage auf grünen Terrassenhügeln",
      },
      real_estate: {
        label: "Immobilien",
        companies: "Immobilienunternehmen",
        blurb: "Wohnungen und Gebäude, die Miete einbringen oder weiterverkauft werden. Die Erträge hängen von Mietern, den örtlichen Immobilienpreisen und den Baukosten ab, und Immobilien lassen sich oft nur langsam verkaufen.",
        alt: "Ein zweistöckiges Wohngebäude",
      },
    },

    energy: {
      title: "Warum Energie an erster Stelle steht – und wie wir Ihr Geld verwalten.",
      intro: "Ihr Geld liegt nicht brach. Unser Schwerpunkt ist Energie: Unternehmen, die den Strom erzeugen, den die Region braucht. Bitcoin-Mining, Landwirtschaft und Immobilien ergänzen das Angebot – nach Regeln, die Sie nachlesen, und mit einem Kontobuch, das Sie prüfen können.",
      imageAlt: "Ein Techniker reinigt Solarmodule in einem Solarpark",
      points: {
        demand: {
          title: "Energie ist unverzichtbar, und die Nachfrage wächst weiter",
          text: "Haushalte, Betriebe, Kliniken und Werkstätten brauchen jeden Tag Strom. In weiten Teilen der Region ist eine verlässliche Stromversorgung für viele noch unerreichbar. Projekte, die diese Lücke schließen, decken einen Bedarf, der nicht verschwindet – das passt zu geduldigem, langfristigem Kapital.",
        },
        spread: {
          title: "Das Kapital verteilt sich auf mehrere Branchen",
          text: "Die Maschinen sind nach Kategorie gegliedert – Solar, Wind, Wasserkraft und Biogas sowie Bitcoin-Mining, Landwirtschaft und Immobilien –, sodass das Kapital nicht an eine einzige Tätigkeit gebunden ist und Sie entscheiden, wohin Ihr Anteil fließt. Diese Streuung beseitigt das Risiko nicht.",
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
          a: "Wenn Sie eine Maschine kaufen, wird Ihr Geld zu einer Beteiligung an einem Unternehmen, das eine bestimmte Tätigkeit ausübt: erneuerbare Energie (Solar, Wind, Wasserkraft oder Biogas), Landwirtschaft, Immobilien oder Bitcoin-Mining. Jede Maschine zeigt vor dem Kauf ihre Kategorie und eine Beschreibung. Die Erträge dieser Tätigkeit finanzieren die Auszahlungen der Maschine. Bei einer Mining-Maschine hilft Ihr Geld, die Mining-Ausrüstung sowie deren Strom und Unterhalt zu bezahlen.",
        },
        payouts: {
          q: "Wie werden die Auszahlungen berechnet?",
          a: "Jeder Zyklus zahlt den Satz der Maschine auf den von Ihnen investierten Betrag. Nach dem letzten Zyklus der Laufzeit wird Ihr investierter Betrag zusammen mit dieser letzten Auszahlung zurückgezahlt. Sätze und Laufzeiten werden je Maschine festgelegt und vor dem Kauf angezeigt. Unser Team prüft und genehmigt jeden Auszahlungslauf, bevor er Ihrem Guthaben gutgeschrieben und in Ihr Kontobuch geschrieben wird.",
        },
        deposit: {
          q: "Wie zahle ich ein?",
          a: "Eröffnen Sie ein Konto, starten Sie auf der Einzahlungsseite eine Einzahlung und senden Sie den Betrag per MTN MoMo oder Orange Money. Zahlen Sie von der in Ihrem Konto hinterlegten Nummer, wird die Zahlung bei Eingang automatisch gutgeschrieben; von einer anderen Nummer bestätigen Sie sie mit der Transaktions-ID aus Ihrer SMS. Der Betrag wird in FCFA Ihrem Guthaben gutgeschrieben und in Ihrem Kontobuch erfasst.",
        },
        withdraw: {
          q: "Wann kann ich auszahlen lassen, und was kostet es?",
          a: "Sie können eine Auszahlung aus Ihrem Guthaben beantragen. Die Gebühr, der Mindest- und Höchstbetrag sowie alle Bedingungen, etwa die Tage, an denen Auszahlungen möglich sind, sind in Ihrem Konto festgehalten, und die genaue Gebühr wird vor Ihrer Bestätigung angezeigt. Ein Mitglied unseres Teams prüft jeden Antrag, bevor das Geld gesendet wird.",
        },
        guarantee: {
          q: "Ist mein Kapital garantiert?",
          a: "Nein. Wie bei jeder Investition setzt der Kauf einer Maschine Ihr Kapital einem Risiko aus. Die Auszahlungen und die Rückzahlung Ihres Kapitals am Ende der Laufzeit hängen davon ab, wie sich die zugrunde liegende Tätigkeit entwickelt – Energieprojekte, landwirtschaftliche Betriebe, Immobilien oder Bitcoin-Mining; ein Satz ist kein Versprechen künftiger Ergebnisse. Sie könnten einen Teil oder das gesamte investierte Geld verlieren. Investieren Sie nur so viel, wie Sie es sich leisten können, langfristig investiert zu lassen.",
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
      blurb: "Maschinen, die Unternehmen aus erneuerbarer Energie, Bitcoin-Mining, Landwirtschaft und Immobilien finanzieren – für Sparerinnen und Sparer, die am Wachstum Afrikas teilhaben wollen. Einzahlungen per Mobile Money, Auszahlungen in FCFA, jeder Franc in Ihrem Kontobuch.",
      navAria: "Fußzeile",
      explore: "Entdecken",
      account: "Konto",
      contact: "Kontakt",
      contactPlaceholder: "Die Kontaktdaten des Supports werden hier veröffentlicht.",
      riskTitle: "Risikohinweis",
      riskBody: "Investitionen sind mit Risiken verbunden. Der Kauf einer Maschine setzt Ihr Kapital einem Risiko aus: Die Auszahlungen und die Rückzahlung Ihres Kapitals am Ende der Laufzeit einer Maschine hängen von der Entwicklung der zugrunde liegenden Tätigkeit ab – erneuerbare Energie, Bitcoin-Mining, Landwirtschaft oder Immobilien – und sind nicht garantiert. Bei Mining-Maschinen hängen die Erträge zudem vom Bitcoin-Kurs ab, der stark schwankt und in kurzer Zeit deutlich fallen kann. Die angezeigten Sätze und Jahresschätzungen sind kein Versprechen künftiger Ergebnisse, und vergangene Auszahlungen lassen keinen Schluss auf künftige zu. Sie könnten einen Teil oder das gesamte investierte Geld verlieren. Investieren Sie nur Geld, das Sie es sich leisten können, langfristig investiert zu lassen. Bonusprämien für Videos und Aufgaben sind gering und unterliegen Limits. Nichts auf dieser Seite ist eine persönliche Finanzberatung.",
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
      eyebrow: "Investimento multisettoriale, in FCFA",
      title: "Il suo denaro, investito in attività concrete.",
      lede: "Ogni macchina Nexis è una partecipazione in una società attiva nelle energie rinnovabili (il nostro settore di punta), nel mining di Bitcoin, nell’agricoltura o nell’immobiliare. I ricavi della società remunerano la sua macchina ciclo dopo ciclo, e ogni franco viene annotato nel suo registro.",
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
        title: "Depositi con Mobile Money",
        text: "Paghi con MTN MoMo o Orange Money. Ogni pagamento viene associato al suo conto e registrato nel suo registro.",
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
      zone: "Pensato per la crescita dell’Africa",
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
      title: "Dal suo portafoglio a un’attività concreta, e ritorno.",
      intro: "Cinque passaggi, tutti visibili dal suo conto. Al suo denaro non accade nulla che lei non possa seguire.",
      stepLabel: "Passaggio ",
      steps: {
        deposit: {
          title: "Lei deposita FCFA",
          text: "Con MTN MoMo o Orange Money. Il suo pagamento viene associato al suo conto e l’importo arriva nel suo portafoglio.",
        },
        choose: {
          title: "Lei sceglie una macchina",
          text: "Ogni macchina è una partecipazione in una società dedicata a una sola attività, indicata prima dell’acquisto.",
        },
        fund: {
          title: "Finanzia progetti reali",
          text: "La società impiega il capitale: impianti energetici, macchine per il mining di Bitcoin, aziende agricole o immobili.",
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
      intro: "Una macchina è la sua partecipazione in una società che svolge un tipo di attività: energia rinnovabile, agricoltura, immobiliare o mining di Bitcoin. Ciascuna mostra prezzo, tasso per ciclo e durata prima dell’acquisto.",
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
      mining: {
        eyebrow: "Mining di Bitcoin",
        title: "Come funziona una macchina di mining",
        steps: {
          fund: {
            title: "La sua partecipazione finanzia potenza di calcolo",
            text: "Contribuisce a pagare macchine per il mining di Bitcoin: computer specializzati che elaborano le transazioni della rete Bitcoin e vengono ricompensati in bitcoin.",
          },
          run: {
            title: "Paga l’elettricità",
            text: "Le macchine di mining funzionano giorno e notte. Il suo denaro copre anche l’elettricità e la manutenzione: raffreddamento, assistenza e riparazioni.",
          },
          earn: {
            title: "Ciò che si guadagna finanzia i pagamenti",
            text: "I bitcoin guadagnati dalle macchine, al netto di questi costi di funzionamento, finanziano i pagamenti della macchina.",
          },
        },
        riskTitle: "Il rischio",
        risk: "I ricavi del mining dipendono dal prezzo del bitcoin, dalla difficoltà di mining (che aumenta quando più macchine competono nel mondo) e dal costo dell’elettricità. Possono calare bruscamente o fermarsi del tutto, e il suo capitale è a rischio. I pagamenti non sono garantiti.",
        details: "La descrizione di ogni macchina di mining indica quale attrezzatura finanzia. La legga prima dell’acquisto.",
      },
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
      mining: {
        label: "Mining di Bitcoin",
        companies: "Società di mining di Bitcoin",
        blurb: "La sua partecipazione contribuisce a finanziare macchine per il mining di Bitcoin e l’elettricità e la manutenzione di cui hanno bisogno. I ricavi dipendono dal prezzo del bitcoin, dalla difficoltà di mining e dal costo dell’energia, quindi possono calare bruscamente o fermarsi.",
        alt: "File di macchine per il mining di Bitcoin in un capannone",
      },
      agriculture: {
        label: "Agricoltura",
        companies: "Società agricole",
        blurb: "Aziende che coltivano e vendono i loro raccolti, dalla semina alla raccolta. I ricavi dipendono dal meteo, dalle malattie delle colture e dai prezzi di mercato, quindi una cattiva stagione può ridurre o ritardare i pagamenti.",
        alt: "Una piantagione di tè su verdi colline terrazzate",
      },
      real_estate: {
        label: "Immobiliare",
        companies: "Società immobiliari",
        blurb: "Abitazioni ed edifici che rendono affitti o vengono rivenduti. I ricavi dipendono dagli inquilini, dai prezzi immobiliari locali e dai costi di costruzione, e un immobile può richiedere tempo per essere venduto.",
        alt: "Un edificio residenziale di due piani",
      },
    },

    energy: {
      title: "Perché l’energia viene prima e come gestiamo il suo denaro.",
      intro: "Il suo denaro non resta fermo. Il nostro settore di punta è l’energia: società che producono l’elettricità di cui la regione ha bisogno. Mining di Bitcoin, agricoltura e immobiliare completano l’offerta, secondo regole che può leggere e un registro che può controllare.",
      imageAlt: "Un tecnico pulisce i pannelli solari in un impianto solare",
      points: {
        demand: {
          title: "L’energia è essenziale e la domanda continua a crescere",
          text: "Case, aziende agricole, cliniche e officine hanno bisogno di elettricità ogni giorno. In gran parte della regione un’elettricità affidabile resta fuori portata per molti. I progetti che colmano questo divario rispondono a un bisogno destinato a durare, e questo si addice a un capitale paziente, di lungo periodo.",
        },
        spread: {
          title: "Il capitale è distribuito tra più settori",
          text: "Le macchine sono organizzate per categoria — solare, eolico, idroelettrico e biogas, oltre a mining di Bitcoin, agricoltura e immobiliare — così il capitale non resta legato a una sola attività, ed è lei a decidere dove va la sua quota. Questa ripartizione non elimina il rischio.",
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
          a: "Quando acquista una macchina, il suo denaro diventa una partecipazione in una società che svolge un tipo di attività: energia rinnovabile (solare, eolico, idroelettrico o biogas), agricoltura, immobiliare o mining di Bitcoin. Ogni macchina indica categoria e descrizione prima dell’acquisto. Sono i ricavi di questa attività a finanziare i pagamenti della macchina. Per una macchina di mining, il suo denaro contribuisce a pagare l’attrezzatura di mining e l’elettricità e la manutenzione di cui ha bisogno.",
        },
        payouts: {
          q: "Come vengono calcolati i pagamenti?",
          a: "Ogni ciclo paga il tasso della macchina sull’importo che lei ha investito. Dopo l’ultimo ciclo della durata, l’importo investito viene restituito insieme a quell’ultimo pagamento. Tassi e durate sono stabiliti per ogni macchina e mostrati prima dell’acquisto. Il nostro team esamina e autorizza ogni elaborazione dei pagamenti prima che venga accreditata sul suo portafoglio e scritta nel suo registro.",
        },
        deposit: {
          q: "Come effettuo un deposito?",
          a: "Apra un conto, avvii un deposito dalla pagina Deposito e invii l’importo con MTN MoMo o Orange Money. Se paga dal numero registrato sul suo conto, il pagamento viene accreditato automaticamente all’arrivo; da un altro numero, lo conferma con l’ID transazione ricevuto via SMS. L’importo viene accreditato sul suo portafoglio in FCFA e registrato nel suo registro.",
        },
        withdraw: {
          q: "Quando posso prelevare e quanto costa?",
          a: "Può richiedere un prelievo dal saldo del suo portafoglio. La commissione, gli importi minimo e massimo e ogni condizione, come i giorni in cui i prelievi sono aperti, sono indicati nel suo conto, e la commissione esatta è mostrata prima della conferma. Un membro del nostro team esamina ogni richiesta prima che il denaro venga inviato.",
        },
        guarantee: {
          q: "Il mio capitale è garantito?",
          a: "No. Come in ogni investimento, acquistare una macchina espone il suo capitale a un rischio. I pagamenti, e la restituzione del suo capitale al termine della durata, dipendono dall’andamento dell’attività sottostante — progetti energetici, aziende agricole, immobili o mining di Bitcoin; un tasso non è una promessa di risultati futuri. Potrebbe perdere una parte o la totalità del denaro investito. Investa solo ciò che può permettersi di lasciare investito a lungo termine.",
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
      blurb: "Macchine che finanziano società di energia rinnovabile, mining di Bitcoin, agricoltura e immobiliare, per i risparmiatori che vogliono partecipare alla crescita dell’Africa. Depositi con Mobile Money, pagamenti in FCFA, ogni franco nel suo registro.",
      navAria: "Piè di pagina",
      explore: "Esplora",
      account: "Conto",
      contact: "Contatti",
      contactPlaceholder: "I contatti dell’assistenza saranno pubblicati qui.",
      riskTitle: "Avvertenza sui rischi",
      riskBody: "Investire comporta dei rischi. L’acquisto di una macchina espone il suo capitale a un rischio: i pagamenti, e la restituzione del suo capitale al termine della durata di una macchina, dipendono dall’andamento dell’attività sottostante — energia rinnovabile, mining di Bitcoin, agricoltura o immobiliare — e non sono garantiti. Per le macchine di mining, i ricavi dipendono anche dal prezzo del bitcoin, che è volatile e può calare bruscamente in poco tempo. I tassi e le stime annue mostrate non sono una promessa di risultati futuri, e i pagamenti passati non predicono quelli futuri. Potrebbe perdere una parte o la totalità del denaro investito. Investa solo denaro che può permettersi di lasciare investito a lungo termine. I premi bonus per video e attività sono modesti e soggetti a limiti. Nulla in questa pagina costituisce una consulenza finanziaria personalizzata.",
      copyright: "© {year} Nexis Invest. Tutti gli importi in FCFA.",
    },
  },
};
