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

    /** Seasonal ribbon above the header (NewYearRibbon.tsx). True, generic lines only:
        no returns, bonuses, codes or promises. Delete with the ribbon after the season. */
    newYear: {
      aria: "New Year 2027 message",
      greeting: "Nexis Invest wishes you a happy New Year 2027",
      deposits: "Deposits by MTN MoMo and Orange Money",
      ledger: "Every franc dated and traced",
      languages: "Available in 5 languages",
      short: "Happy New Year!",
      cta: "Create an account",
      dismiss: "Close the New Year message",
    },

    /** Cycle wording, shared by the machine cards and the payout example. */
    cycle: {
      daily: "every day",
      every: "every {days} days",
      one: "{count} cycle",
      other: "{count} cycles",
    },

    hero: {
      eyebrow: "Invest in FCFA, in full view",
      title: "Your money in real business. Every franc in view.",
      lede: "Choose your machine: a stake in a company in renewable energy (our flagship sector), Bitcoin mining, agriculture or real estate. Its earnings fund your payouts cycle after cycle, fees are shown before you confirm, and every franc is dated on your ledger.",
      seeHow: "Discover how it works",
      badgeDeposits: "Deposits by Mobile Money",
      badgePaid: "Paid in FCFA",
      badgeLedger: "Every franc dated and traced",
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
        title: "Mobile Money deposits, matched",
        text: "Pay with MTN MoMo or Orange Money: each payment is matched to your account, credited in FCFA and dated on your ledger.",
      },
      fees: {
        title: "Fees before you confirm. Always.",
        text: "The exact withdrawal fee is shown before you commit. No unpleasant surprises afterwards.",
      },
      ledger: {
        title: "Every franc on a dated ledger",
        text: "Deposit, purchase, payout, withdrawal: each leaves a dated line with your new balance. You can check everything.",
      },
      review: {
        title: "Every withdrawal checked by a person",
        text: "Before anything is sent, a member of our team checks your withdrawal request. A real person, not just a machine.",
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
      eyebrow: "Where your money goes",
      title: "Your money goes to work in real business, then comes back to you.",
      intro: "Five steps, each visible from your account. You see where your money goes, when it is working and when it comes back.",
      stepLabel: "Step ",
      steps: {
        deposit: {
          title: "You deposit FCFA",
          text: "By MTN MoMo or Orange Money. Your payment is matched to your account and the amount is credited to your wallet.",
        },
        choose: {
          title: "You choose your machine",
          text: "A stake in a company with a single activity. Price, rate and term: everything is shown before you buy.",
        },
        fund: {
          title: "Your capital goes to work",
          text: "The company invests in tangible assets: energy installations, Bitcoin mining machines, farms or property.",
        },
        payout: {
          title: "Projects earn, you’re paid",
          text: "At the end of each cycle, your payout is calculated, checked by our team, then credited and written to your ledger.",
        },
        term: {
          title: "End of term: your capital comes back",
          text: "With the final payout, the amount you invested returns to your wallet. Withdraw on terms shown in advance.",
        },
      },
      ledgerNote: {
        strong: "Every movement of your money is dated on your ledger",
        rest: " — the deposit, the purchase, each payout and each withdrawal, with your balance after it.",
      },
    },

    machines: {
      title: "Choose the company your money works in.",
      intro: "A machine is your stake in a company with a single activity: renewable energy, agriculture, real estate or Bitcoin mining. Price, rate per cycle and term are shown before you buy. Start small and choose with your eyes open.",
      openAccountToInvest: "Open an account and invest",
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
      title: "Energy first, and clear rules for your money.",
      intro: "Your money is not left idle. Our flagship is energy: companies building the power the region needs every day. Bitcoin mining, agriculture and real estate complete the range, with rules set out in black and white and a ledger you can check at any time.",
      imageAlt: "A technician cleaning solar panels on a solar farm",
      points: {
        demand: {
          title: "Energy is essential, and demand keeps growing",
          text: "Homes, farms, clinics and workshops need power every day. Across much of the region, reliable electricity is still out of reach for many. Projects that close that gap meet a need that does not go away, which suits patient, long-term money.",
        },
        spread: {
          title: "Several sectors, and you choose",
          text: "Machines are organised by category — solar, wind, hydro and biogas, as well as Bitcoin mining, agriculture and real estate — so capital is not tied to a single activity, and you decide where your share goes. Spreading it does not remove risk.",
        },
        authorised: {
          title: "Every payout calculated, then approved by our team",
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
      title: "Small extra bonuses while your machines work.",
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
      intro: "The questions we hear most before people open an account. Risks included, no hedging.",
      items: {
        where: {
          q: "Where does my money go?",
          a: "Into a real activity that you choose. When you buy a machine, your money becomes a stake in a company (a société) that runs a single kind of activity: renewable energy (solar, wind, hydro or biogas), agriculture, real estate or Bitcoin mining. Its category and description are shown before you buy. The income from that activity is what pays the machine’s payouts. For a mining machine, your money helps pay for the equipment and the electricity and upkeep it needs.",
        },
        payouts: {
          q: "How are payouts calculated?",
          a: "Simply: each cycle pays the machine’s rate on the amount you invested. That rate is shown before you buy and recorded at the moment you buy. After the final cycle of the term, your invested amount is returned together with that last payout. Our team checks and authorises every payout run before it is credited to your wallet and written to your ledger.",
        },
        deposit: {
          q: "How do I deposit?",
          a: "Open an account, start a deposit on the Deposit page and send the amount by MTN MoMo or Orange Money. If you pay from the number registered on your account, the payment is recognised and credited automatically when it arrives; from another number, just enter the transaction ID from your SMS. The amount is credited to your wallet in FCFA and recorded on your ledger.",
        },
        withdraw: {
          q: "When can I withdraw, and what does it cost?",
          a: "You request a withdrawal from your wallet balance, on terms shown in advance. The fee, the minimum and maximum amounts and the days withdrawals are open are set out in your account, and the exact fee is shown before you confirm. A member of our team checks each request before the money is sent.",
        },
        guarantee: {
          q: "Is my capital guaranteed?",
          a: "No. Like any investment, buying a machine puts your capital at risk. Payouts, and the return of your capital at the end of the term, depend on how the underlying business performs — energy projects, farms, property or Bitcoin mining; a rate is not a promise of future results. You could lose some or all of the money you invest. Only invest what you can afford to leave invested for the long term.",
        },
        follow: {
          q: "How do I follow my investment?",
          a: "At any time, from your account: each machine you hold, where it is in its cycle and when the next payout is due, along with your wallet balance. The ledger lists every movement — deposits, purchases, payouts, bonuses and withdrawals — with your balance after each one.",
        },
      },
    },

    closing: {
      title: "Put your money to work in the energy Africa needs.",
      text: "Open your account, compare the machines and start with the one that suits you, when you’re ready. Deposit by Mobile Money; follow every franc on your ledger.",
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

    newYear: {
      aria: "Message du Nouvel An 2027",
      greeting: "Nexis Invest vous souhaite une bonne et heureuse année 2027",
      deposits: "Dépôts par MTN MoMo et Orange Money",
      ledger: "Chaque franc daté et tracé",
      languages: "Disponible en 5 langues",
      short: "Bonne année !",
      cta: "Créer un compte",
      dismiss: "Fermer le message du Nouvel An",
    },

    cycle: {
      daily: "chaque jour",
      every: "tous les {days} jours",
      one: "{count} cycle",
      other: "{count} cycles",
    },

    hero: {
      eyebrow: "Investir en FCFA, en toute transparence",
      title: "Votre argent dans du concret. Chaque franc sous vos yeux.",
      lede: "Choisissez votre machine : une participation dans une société de l’énergie renouvelable (notre secteur phare), du minage de Bitcoin, de l’agriculture ou de l’immobilier. Ses revenus financent vos versements cycle après cycle, les frais s’affichent avant que vous ne validiez, et chaque franc est daté sur votre registre.",
      seeHow: "Découvrir comment ça marche",
      badgeDeposits: "Dépôts par Mobile Money",
      badgePaid: "Versé en FCFA",
      badgeLedger: "Chaque franc daté et tracé",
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
        title: "Dépôts Mobile Money reconnus",
        text: "Payez par MTN MoMo ou Orange Money : chaque paiement est rattaché à votre compte, crédité en FCFA et daté sur votre registre.",
      },
      fees: {
        title: "Les frais, avant de confirmer. Toujours.",
        text: "Le montant exact des frais de retrait s’affiche avant que vous ne validiez. Aucune mauvaise surprise après coup.",
      },
      ledger: {
        title: "Chaque franc inscrit sur un registre daté",
        text: "Dépôt, achat, versement, retrait : chaque opération laisse une ligne datée avec votre nouveau solde. Vous pouvez tout vérifier.",
      },
      review: {
        title: "Chaque retrait vérifié par une personne",
        text: "Avant tout envoi, un membre de notre équipe contrôle votre demande de retrait. Une vraie personne, pas un simple automate.",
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
      eyebrow: "Le parcours de votre argent",
      title: "Votre argent part travailler dans du concret, puis revient vers vous.",
      intro: "Cinq étapes, toutes visibles depuis votre compte. Vous voyez où va votre argent, quand il travaille et quand il vous revient.",
      stepLabel: "Étape ",
      steps: {
        deposit: {
          title: "Vous déposez en FCFA",
          text: "Par MTN MoMo ou Orange Money. Votre paiement est rattaché à votre compte et le montant est crédité dans votre portefeuille.",
        },
        choose: {
          title: "Vous choisissez votre machine",
          text: "Une participation dans une société à activité unique. Prix, taux et terme : tout est affiché avant l’achat.",
        },
        fund: {
          title: "Votre capital se met au travail",
          text: "La société investit dans du tangible : installations d’énergie, machines de minage de Bitcoin, exploitations agricoles ou immobilier.",
        },
        payout: {
          title: "Les projets produisent, vous êtes payé",
          text: "À chaque fin de cycle, votre versement est calculé, contrôlé par notre équipe, puis crédité et inscrit sur votre registre.",
        },
        term: {
          title: "Fin du terme : votre capital revient",
          text: "Avec le dernier versement, le montant investi retourne dans votre portefeuille. Vous retirez selon des conditions affichées à l’avance.",
        },
      },
      ledgerNote: {
        strong: "Chaque mouvement de votre argent est daté sur votre registre",
        rest: " — le dépôt, l’achat, chaque versement et chaque retrait, avec votre solde après l’opération.",
      },
    },

    machines: {
      title: "Choisissez la société dans laquelle votre argent travaille.",
      intro: "Une machine, c’est votre participation dans une société à activité unique : énergie renouvelable, agriculture, immobilier ou minage de Bitcoin. Prix, taux par cycle et terme sont affichés avant l’achat. Commencez petit, choisissez en connaissance de cause.",
      openAccountToInvest: "Ouvrir un compte et investir",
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
      title: "L’énergie en tête, et des règles claires pour votre argent.",
      intro: "Votre argent ne dort pas. Notre secteur phare, c’est l’énergie : des sociétés qui produisent l’électricité dont la région a besoin chaque jour. Le minage de Bitcoin, l’agriculture et l’immobilier complètent l’offre, avec des règles écrites noir sur blanc et un registre que vous pouvez vérifier à tout moment.",
      imageAlt: "Un technicien nettoie des panneaux solaires sur une centrale solaire",
      points: {
        demand: {
          title: "L’énergie est essentielle, et la demande ne cesse de croître",
          text: "Les foyers, les exploitations agricoles, les cliniques et les ateliers ont besoin d’électricité chaque jour. Dans une grande partie de la région, une électricité fiable reste hors de portée pour beaucoup. Les projets qui comblent cet écart répondent à un besoin durable, ce qui convient à un argent patient, placé sur le long terme.",
        },
        spread: {
          title: "Plusieurs secteurs, et c’est vous qui choisissez",
          text: "Les machines sont organisées par catégorie — solaire, éolien, hydroélectrique et biogaz, mais aussi minage de Bitcoin, agriculture et immobilier — afin que le capital ne soit pas lié à une seule activité, et c’est vous qui décidez où va votre part. Cette répartition ne supprime pas le risque.",
        },
        authorised: {
          title: "Chaque versement calculé, puis validé par notre équipe",
          text: "À la fin de chaque cycle, les versements sont calculés à partir du taux de chaque machine. Notre équipe passe l’ensemble en revue, le contrôle et l’autorise avant le moindre crédit.",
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
      eyebrow: "Gagnez un peu plus",
      title: "De petits bonus en plus, pendant que vos machines travaillent.",
      imageAlt: "Une personne consultant son compte sur un smartphone",
      videos: {
        title: "Regardez de courtes vidéos",
        text: "Regardez une vidéo jusqu’au bout et une petite récompense est créditée sur votre portefeuille, dans la limite d’un plafond quotidien.",
      },
      tasks: {
        title: "Accomplissez des tâches simples",
        text: "Terminez les tâches publiées par notre équipe pour un bonus ponctuel, inscrit sur votre registre comme tout le reste.",
      },
      note: "Ce ne sont que de petits compléments. Vos machines restent le cœur de votre investissement.",
      cta: "Lancez-vous",
    },

    faq: {
      eyebrow: "Questions",
      title: "Des réponses claires avant d’investir.",
      intro: "Les questions que l’on nous pose le plus avant d’ouvrir un compte. Risques compris, sans détour.",
      items: {
        where: {
          q: "Où va mon argent ?",
          a: "Dans une activité réelle que vous choisissez. En achetant une machine, votre argent devient une participation dans une société qui exerce un seul type d’activité : énergie renouvelable (solaire, éolien, hydroélectrique ou biogaz), agriculture, immobilier ou minage de Bitcoin. Sa catégorie et sa description sont affichées avant l’achat. Ce sont les revenus de cette activité qui financent les versements de la machine. Pour une machine de minage, votre argent contribue à payer l’équipement ainsi que l’électricité et l’entretien dont il a besoin.",
        },
        payouts: {
          q: "Comment les versements sont-ils calculés ?",
          a: "Simplement : chaque cycle verse le taux de la machine sur le montant investi. Ce taux est affiché avant l’achat et enregistré au moment où vous achetez. Après le dernier cycle du terme, le montant investi vous est restitué avec ce dernier versement. Notre équipe contrôle et autorise chaque série de versements avant qu’elle ne soit créditée sur votre portefeuille et inscrite sur votre registre.",
        },
        deposit: {
          q: "Comment déposer de l’argent ?",
          a: "Ouvrez un compte, lancez un dépôt depuis la page Dépôt et envoyez le montant par MTN MoMo ou Orange Money. Si vous payez depuis le numéro enregistré sur votre compte, le paiement est reconnu et crédité automatiquement dès son arrivée ; depuis un autre numéro, il suffit de saisir l’ID de transaction reçu par SMS. Le montant est crédité en FCFA sur votre portefeuille et inscrit sur votre registre.",
        },
        withdraw: {
          q: "Quand puis-je retirer, et à quel coût ?",
          a: "Vous demandez un retrait sur le solde de votre portefeuille, selon des conditions affichées à l’avance. Les frais, les montants minimum et maximum et les jours d’ouverture des retraits sont précisés dans votre compte, et le montant exact des frais s’affiche avant votre confirmation. Un membre de notre équipe vérifie chaque demande avant l’envoi de l’argent.",
        },
        guarantee: {
          q: "Mon capital est-il garanti ?",
          a: "Non. Comme tout investissement, l’achat d’une machine expose votre capital à un risque. Les versements, ainsi que la restitution de votre capital à la fin du terme, dépendent de la performance de l’activité sous-jacente — projets énergétiques, exploitations agricoles, immobilier ou minage de Bitcoin ; un taux n’est pas une promesse de résultats futurs. Vous pourriez perdre tout ou partie de l’argent que vous investissez. N’investissez que ce que vous pouvez vous permettre de laisser investi sur le long terme.",
        },
        follow: {
          q: "Comment suivre mon investissement ?",
          a: "À tout moment, depuis votre compte : chaque machine que vous détenez, où elle en est dans son cycle et la date du prochain versement, ainsi que le solde de votre portefeuille. Le registre liste chaque mouvement — dépôts, achats, versements, bonus et retraits — avec votre solde après chacun.",
        },
      },
    },

    closing: {
      title: "Faites travailler votre argent dans l’énergie dont l’Afrique a besoin.",
      text: "Ouvrez votre compte, comparez les machines et commencez avec celle qui vous convient, quand vous êtes prêt. Déposez par Mobile Money ; suivez chaque franc sur votre registre.",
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

    newYear: {
      aria: "Mensaje de Año Nuevo 2027",
      greeting: "Nexis Invest le desea un feliz Año Nuevo 2027",
      deposits: "Depósitos por MTN MoMo y Orange Money",
      ledger: "Cada franco fechado y trazado",
      languages: "Disponible en 5 idiomas",
      short: "¡Feliz Año Nuevo!",
      cta: "Crear una cuenta",
      dismiss: "Cerrar el mensaje de Año Nuevo",
    },

    cycle: {
      daily: "cada día",
      every: "cada {days} días",
      one: "{count} ciclo",
      other: "{count} ciclos",
    },

    hero: {
      eyebrow: "Invierta en FCFA, con total transparencia",
      title: "Su dinero en lo concreto. Cada franco a la vista.",
      lede: "Elija su máquina: una participación en una empresa de energía renovable (nuestro sector insignia), minería de Bitcoin, agricultura o sector inmobiliario. Sus ingresos financian sus pagos ciclo tras ciclo, las comisiones se muestran antes de confirmar y cada franco queda fechado en su registro.",
      seeHow: "Descubra cómo funciona",
      badgeDeposits: "Depósitos por Mobile Money",
      badgePaid: "Pagado en FCFA",
      badgeLedger: "Cada franco fechado y trazado",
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
        title: "Depósitos Mobile Money reconocidos",
        text: "Pague con MTN MoMo u Orange Money: cada pago se asocia a su cuenta, se abona en FCFA y queda fechado en su registro.",
      },
      fees: {
        title: "Comisiones antes de confirmar. Siempre.",
        text: "La comisión exacta de retiro se muestra antes de que usted confirme. Sin sorpresas desagradables después.",
      },
      ledger: {
        title: "Cada franco en un registro fechado",
        text: "Depósito, compra, pago, retiro: cada operación deja una línea fechada con su nuevo saldo. Puede comprobarlo todo.",
      },
      review: {
        title: "Cada retiro revisado por una persona",
        text: "Antes de cualquier envío, un miembro de nuestro equipo revisa su solicitud de retiro. Una persona real, no solo un sistema.",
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
      eyebrow: "El recorrido de su dinero",
      title: "Su dinero sale a trabajar en lo concreto y vuelve a usted.",
      intro: "Cinco pasos, todos visibles desde su cuenta. Usted ve adónde va su dinero, cuándo trabaja y cuándo vuelve.",
      stepLabel: "Paso ",
      steps: {
        deposit: {
          title: "Usted deposita FCFA",
          text: "Por MTN MoMo u Orange Money. Su pago se asocia a su cuenta y el importe se abona en su cartera.",
        },
        choose: {
          title: "Usted elige su máquina",
          text: "Una participación en una empresa de actividad única. Precio, tasa y plazo: todo se muestra antes de comprar.",
        },
        fund: {
          title: "Su capital se pone a trabajar",
          text: "La empresa invierte en activos tangibles: instalaciones de energía, máquinas de minería de Bitcoin, explotaciones agrícolas o inmuebles.",
        },
        payout: {
          title: "Los proyectos generan, usted cobra",
          text: "Al final de cada ciclo, su pago se calcula, nuestro equipo lo revisa y se abona y anota en su registro.",
        },
        term: {
          title: "Fin del plazo: su capital vuelve",
          text: "Con el último pago, el importe invertido regresa a su cartera. Retire con condiciones mostradas de antemano.",
        },
      },
      ledgerNote: {
        strong: "Cada movimiento de su dinero queda fechado en su registro",
        rest: " — el depósito, la compra, cada pago y cada retiro, con su saldo posterior.",
      },
    },

    machines: {
      title: "Elija la empresa en la que trabaja su dinero.",
      intro: "Una máquina es su participación en una empresa de actividad única: energía renovable, agricultura, sector inmobiliario o minería de Bitcoin. Precio, tasa por ciclo y plazo se muestran antes de comprar. Empiece con poco y elija con conocimiento de causa.",
      openAccountToInvest: "Abrir una cuenta e invertir",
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
      title: "La energía primero, y reglas claras para su dinero.",
      intro: "Su dinero no queda parado. Nuestro sector insignia es la energía: empresas que producen la electricidad que la región necesita cada día. La minería de Bitcoin, la agricultura y el sector inmobiliario completan la oferta, con reglas escritas negro sobre blanco y un registro que puede comprobar en cualquier momento.",
      imageAlt: "Un técnico limpia paneles solares en una planta solar",
      points: {
        demand: {
          title: "La energía es esencial y la demanda no deja de crecer",
          text: "Hogares, explotaciones agrícolas, clínicas y talleres necesitan electricidad cada día. En buena parte de la región, una electricidad fiable sigue fuera del alcance de muchos. Los proyectos que cierran esa brecha atienden una necesidad que no desaparece, algo que encaja con un dinero paciente y a largo plazo.",
        },
        spread: {
          title: "Varios sectores, y usted elige",
          text: "Las máquinas se organizan por categoría —solar, eólica, hidroeléctrica y biogás, además de minería de Bitcoin, agricultura e inmobiliario— de modo que el capital no queda atado a una sola actividad, y usted decide dónde va su parte. Repartirlo no elimina el riesgo.",
        },
        authorised: {
          title: "Cada pago calculado y validado por nuestro equipo",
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
      title: "Pequeños bonos extra mientras sus máquinas trabajan.",
      imageAlt: "Una persona consultando su cuenta en un teléfono móvil",
      videos: {
        title: "Vea vídeos cortos",
        text: "Vea un vídeo hasta el final y se abonará una pequeña recompensa en su cartera, dentro de un límite diario.",
      },
      tasks: {
        title: "Complete tareas sencillas",
        text: "Termine las tareas publicadas por nuestro equipo y reciba una bonificación puntual, anotada en su registro como todo lo demás.",
      },
      note: "Son pequeños extras. Sus máquinas siguen siendo el centro de su inversión.",
      cta: "Comience",
    },

    faq: {
      eyebrow: "Preguntas",
      title: "Respuestas claras antes de invertir.",
      intro: "Las preguntas más frecuentes antes de abrir una cuenta. Riesgos incluidos, sin rodeos.",
      items: {
        where: {
          q: "¿Adónde va mi dinero?",
          a: "A una actividad real que usted elige. Al comprar una máquina, su dinero se convierte en una participación en una empresa que desarrolla un solo tipo de actividad: energía renovable (solar, eólica, hidroeléctrica o biogás), agricultura, sector inmobiliario o minería de Bitcoin. Su categoría y su descripción se muestran antes de la compra. Los ingresos de esa actividad son los que pagan los abonos de la máquina. En una máquina de minería, su dinero ayuda a pagar el equipo y la electricidad y el mantenimiento que necesita.",
        },
        payouts: {
          q: "¿Cómo se calculan los pagos?",
          a: "De forma sencilla: cada ciclo paga la tasa de la máquina sobre el importe que usted invirtió. Esa tasa se muestra antes de comprar y queda registrada en el momento de la compra. Tras el último ciclo del plazo, el importe invertido se devuelve junto con ese último pago. Nuestro equipo revisa y autoriza cada ronda de pagos antes de que se abone en su cartera y se anote en su registro.",
        },
        deposit: {
          q: "¿Cómo hago un depósito?",
          a: "Abra una cuenta, inicie un depósito en la página Depósito y envíe el importe por MTN MoMo u Orange Money. Si paga desde el número registrado en su cuenta, el pago se reconoce y se abona automáticamente en cuanto llega; desde otro número, basta con introducir el ID de transacción de su SMS. El importe se abona en su cartera en FCFA y queda anotado en su registro.",
        },
        withdraw: {
          q: "¿Cuándo puedo retirar y cuánto cuesta?",
          a: "Usted solicita un retiro del saldo de su cartera, según condiciones mostradas de antemano. La comisión, los importes mínimo y máximo y los días en que los retiros están abiertos se detallan en su cuenta, y la comisión exacta se muestra antes de que usted confirme. Un miembro de nuestro equipo revisa cada solicitud antes de enviar el dinero.",
        },
        guarantee: {
          q: "¿Está garantizado mi capital?",
          a: "No. Como en cualquier inversión, comprar una máquina pone su capital en riesgo. Los pagos, y la devolución de su capital al final del plazo, dependen del rendimiento de la actividad subyacente —proyectos energéticos, explotaciones agrícolas, inmuebles o minería de Bitcoin—; una tasa no es una promesa de resultados futuros. Podría perder parte o la totalidad del dinero que invierta. Invierta solo lo que pueda permitirse dejar invertido a largo plazo.",
        },
        follow: {
          q: "¿Cómo sigo mi inversión?",
          a: "En cualquier momento, desde su cuenta: cada máquina que posee, en qué punto está de su ciclo y cuándo vence el próximo pago, junto con el saldo de su cartera. El registro enumera cada movimiento —depósitos, compras, pagos, bonificaciones y retiros— con su saldo después de cada uno.",
        },
      },
    },

    closing: {
      title: "Ponga su dinero a trabajar en la energía que África necesita.",
      text: "Abra su cuenta, compare las máquinas y empiece con la que más le convenga, cuando esté preparado. Deposite por Mobile Money; siga cada franco en su registro.",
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

    newYear: {
      aria: "Neujahrsgruß 2027",
      greeting: "Nexis Invest wünscht Ihnen ein frohes neues Jahr 2027",
      deposits: "Einzahlungen per MTN MoMo und Orange Money",
      ledger: "Jeder Franc datiert und belegt",
      languages: "In 5 Sprachen verfügbar",
      short: "Frohes neues Jahr!",
      cta: "Konto erstellen",
      dismiss: "Neujahrsgruß schließen",
    },

    cycle: {
      daily: "jeden Tag",
      every: "alle {days} Tage",
      one: "{count} Zyklus",
      other: "{count} Zyklen",
    },

    hero: {
      eyebrow: "In FCFA investieren, voll transparent",
      title: "Ihr Geld in Realwerten. Jeder Franc im Blick.",
      lede: "Wählen Sie Ihre Maschine: eine Beteiligung an einem Unternehmen aus erneuerbarer Energie (unser Schwerpunkt), Bitcoin-Mining, Landwirtschaft oder Immobilien. Seine Erträge finanzieren Ihre Auszahlungen Zyklus für Zyklus, Gebühren sehen Sie vor der Bestätigung, und jeder Franc steht datiert in Ihrem Kontobuch.",
      seeHow: "Erfahren Sie, wie es funktioniert",
      badgeDeposits: "Einzahlungen per Mobile Money",
      badgePaid: "Auszahlung in FCFA",
      badgeLedger: "Jeder Franc datiert und belegt",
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
        title: "Mobile Money, Ihrem Konto zugeordnet",
        text: "Zahlen Sie mit MTN MoMo oder Orange Money: Jede Zahlung wird Ihrem Konto zugeordnet, in FCFA gutgeschrieben und datiert erfasst.",
      },
      fees: {
        title: "Gebühren vor der Bestätigung. Immer.",
        text: "Die genaue Auszahlungsgebühr sehen Sie, bevor Sie zustimmen. Keine unangenehmen Überraschungen hinterher.",
      },
      ledger: {
        title: "Jeder Franc in einem datierten Kontobuch",
        text: "Einzahlung, Kauf, Auszahlung, Abhebung: Jede hinterlässt eine datierte Zeile mit Ihrem neuen Saldo. Sie können alles prüfen.",
      },
      review: {
        title: "Jede Auszahlung von einem Menschen geprüft",
        text: "Bevor etwas gesendet wird, prüft ein Mitglied unseres Teams Ihren Auszahlungsantrag. Ein echter Mensch, nicht nur ein System.",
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
      eyebrow: "Der Weg Ihres Geldes",
      title: "Ihr Geld arbeitet in Realwerten – und kommt zu Ihnen zurück.",
      intro: "Fünf Schritte, jeder davon in Ihrem Konto sichtbar. Sie sehen, wohin Ihr Geld geht, wann es arbeitet und wann es zurückkommt.",
      stepLabel: "Schritt ",
      steps: {
        deposit: {
          title: "Sie zahlen FCFA ein",
          text: "Per MTN MoMo oder Orange Money. Ihre Zahlung wird Ihrem Konto zugeordnet und der Betrag Ihrem Guthaben gutgeschrieben.",
        },
        choose: {
          title: "Sie wählen Ihre Maschine",
          text: "Eine Beteiligung an einem Unternehmen mit einer einzigen Tätigkeit. Preis, Satz und Laufzeit sehen Sie vor dem Kauf.",
        },
        fund: {
          title: "Ihr Kapital geht an die Arbeit",
          text: "Das Unternehmen investiert in greifbare Werte: Energieanlagen, Bitcoin-Mining-Maschinen, landwirtschaftliche Betriebe oder Immobilien.",
        },
        payout: {
          title: "Die Projekte erwirtschaften, Sie werden ausgezahlt",
          text: "Am Ende jedes Zyklus wird Ihre Auszahlung berechnet, von unserem Team geprüft, gutgeschrieben und im Kontobuch erfasst.",
        },
        term: {
          title: "Ende der Laufzeit: Ihr Kapital kommt zurück",
          text: "Mit der letzten Auszahlung kehrt der investierte Betrag in Ihr Guthaben zurück. Auszahlung zu vorab genannten Bedingungen.",
        },
      },
      ledgerNote: {
        strong: "Jede Bewegung Ihres Geldes steht datiert in Ihrem Kontobuch",
        rest: " – die Einzahlung, der Kauf, jede Auszahlung und jede Abhebung, mit Ihrem Saldo danach.",
      },
    },

    machines: {
      title: "Wählen Sie das Unternehmen, in dem Ihr Geld arbeitet.",
      intro: "Eine Maschine ist Ihre Beteiligung an einem Unternehmen mit einer einzigen Tätigkeit: erneuerbare Energie, Landwirtschaft, Immobilien oder Bitcoin-Mining. Preis, Satz je Zyklus und Laufzeit sehen Sie vor dem Kauf. Starten Sie klein und wählen Sie mit offenen Augen.",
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
      title: "Energie an erster Stelle – und klare Regeln für Ihr Geld.",
      intro: "Ihr Geld liegt nicht brach. Unser Schwerpunkt ist Energie: Unternehmen, die den Strom erzeugen, den die Region jeden Tag braucht. Bitcoin-Mining, Landwirtschaft und Immobilien ergänzen das Angebot – mit Regeln, die schwarz auf weiß stehen, und einem Kontobuch, das Sie jederzeit prüfen können.",
      imageAlt: "Ein Techniker reinigt Solarmodule in einem Solarpark",
      points: {
        demand: {
          title: "Energie ist unverzichtbar, und die Nachfrage wächst weiter",
          text: "Haushalte, Betriebe, Kliniken und Werkstätten brauchen jeden Tag Strom. In weiten Teilen der Region ist eine verlässliche Stromversorgung für viele noch unerreichbar. Projekte, die diese Lücke schließen, decken einen Bedarf, der nicht verschwindet – das passt zu geduldigem, langfristigem Kapital.",
        },
        spread: {
          title: "Mehrere Branchen – und Sie entscheiden",
          text: "Die Maschinen sind nach Kategorie gegliedert – Solar, Wind, Wasserkraft und Biogas sowie Bitcoin-Mining, Landwirtschaft und Immobilien –, sodass das Kapital nicht an eine einzige Tätigkeit gebunden ist und Sie entscheiden, wohin Ihr Anteil fließt. Diese Streuung beseitigt das Risiko nicht.",
        },
        authorised: {
          title: "Jede Auszahlung berechnet und von unserem Team freigegeben",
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
      eyebrow: "Verdienen Sie etwas mehr",
      title: "Kleine Extraprämien, während Ihre Maschinen arbeiten.",
      imageAlt: "Eine Person prüft ihr Konto auf dem Smartphone",
      videos: {
        title: "Sehen Sie kurze Videos",
        text: "Sehen Sie ein Video bis zum Ende und eine kleine Prämie wird Ihrem Guthaben gutgeschrieben – im Rahmen eines Tageslimits.",
      },
      tasks: {
        title: "Erledigen Sie einfache Aufgaben",
        text: "Erledigen Sie von unserem Team veröffentlichte Aufgaben für einen einmaligen Bonus, der wie alles andere in Ihrem Kontobuch steht.",
      },
      note: "Das sind kleine Extras. Ihre Maschinen bleiben der Kern Ihrer Investition.",
      cta: "Loslegen",
    },

    faq: {
      eyebrow: "Fragen",
      title: "Klare Antworten, bevor Sie investieren.",
      intro: "Die häufigsten Fragen vor der Kontoeröffnung. Risiken inklusive, ohne Umschweife.",
      items: {
        where: {
          q: "Wohin geht mein Geld?",
          a: "In eine reale Tätigkeit, die Sie wählen. Wenn Sie eine Maschine kaufen, wird Ihr Geld zu einer Beteiligung an einem Unternehmen mit einer einzigen Tätigkeit: erneuerbare Energie (Solar, Wind, Wasserkraft oder Biogas), Landwirtschaft, Immobilien oder Bitcoin-Mining. Kategorie und Beschreibung sehen Sie vor dem Kauf. Die Erträge dieser Tätigkeit finanzieren die Auszahlungen der Maschine. Bei einer Mining-Maschine hilft Ihr Geld, die Ausrüstung sowie deren Strom und Unterhalt zu bezahlen.",
        },
        payouts: {
          q: "Wie werden die Auszahlungen berechnet?",
          a: "Ganz einfach: Jeder Zyklus zahlt den Satz der Maschine auf den von Ihnen investierten Betrag. Dieser Satz wird vor dem Kauf angezeigt und beim Kauf festgehalten. Nach dem letzten Zyklus der Laufzeit wird Ihr investierter Betrag zusammen mit dieser letzten Auszahlung zurückgezahlt. Unser Team prüft und genehmigt jeden Auszahlungslauf, bevor er Ihrem Guthaben gutgeschrieben und in Ihr Kontobuch geschrieben wird.",
        },
        deposit: {
          q: "Wie zahle ich ein?",
          a: "Eröffnen Sie ein Konto, starten Sie auf der Einzahlungsseite eine Einzahlung und senden Sie den Betrag per MTN MoMo oder Orange Money. Zahlen Sie von der in Ihrem Konto hinterlegten Nummer, wird die Zahlung bei Eingang erkannt und automatisch gutgeschrieben; von einer anderen Nummer geben Sie einfach die Transaktions-ID aus Ihrer SMS ein. Der Betrag wird in FCFA Ihrem Guthaben gutgeschrieben und in Ihrem Kontobuch erfasst.",
        },
        withdraw: {
          q: "Wann kann ich auszahlen lassen, und was kostet es?",
          a: "Sie beantragen eine Auszahlung aus Ihrem Guthaben, zu vorab genannten Bedingungen. Die Gebühr, der Mindest- und Höchstbetrag sowie die Tage, an denen Auszahlungen möglich sind, stehen in Ihrem Konto, und die genaue Gebühr wird vor Ihrer Bestätigung angezeigt. Ein Mitglied unseres Teams prüft jeden Antrag, bevor das Geld gesendet wird.",
        },
        guarantee: {
          q: "Ist mein Kapital garantiert?",
          a: "Nein. Wie bei jeder Investition setzt der Kauf einer Maschine Ihr Kapital einem Risiko aus. Die Auszahlungen und die Rückzahlung Ihres Kapitals am Ende der Laufzeit hängen davon ab, wie sich die zugrunde liegende Tätigkeit entwickelt – Energieprojekte, landwirtschaftliche Betriebe, Immobilien oder Bitcoin-Mining; ein Satz ist kein Versprechen künftiger Ergebnisse. Sie könnten einen Teil oder das gesamte investierte Geld verlieren. Investieren Sie nur so viel, wie Sie es sich leisten können, langfristig investiert zu lassen.",
        },
        follow: {
          q: "Wie verfolge ich meine Investition?",
          a: "Jederzeit in Ihrem Konto: jede Maschine, die Sie halten, wo sie in ihrem Zyklus steht und wann die nächste Auszahlung fällig ist, zusammen mit Ihrem Guthaben. Das Kontobuch listet jede Bewegung auf – Einzahlungen, Käufe, Auszahlungen, Boni und Abhebungen – mit Ihrem Saldo nach jeder einzelnen.",
        },
      },
    },

    closing: {
      title: "Lassen Sie Ihr Geld in der Energie arbeiten, die Afrika braucht.",
      text: "Eröffnen Sie Ihr Konto, vergleichen Sie die Maschinen und starten Sie mit der passenden, sobald Sie bereit sind. Zahlen Sie per Mobile Money ein; verfolgen Sie jeden Franc in Ihrem Kontobuch.",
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

    newYear: {
      aria: "Messaggio di Capodanno 2027",
      greeting: "Nexis Invest le augura un felice Anno Nuovo 2027",
      deposits: "Depositi con MTN MoMo e Orange Money",
      ledger: "Ogni franco datato e tracciato",
      languages: "Disponibile in 5 lingue",
      short: "Buon anno!",
      cta: "Crea un conto",
      dismiss: "Chiudi il messaggio di Capodanno",
    },

    cycle: {
      daily: "ogni giorno",
      every: "ogni {days} giorni",
      one: "{count} ciclo",
      other: "{count} cicli",
    },

    hero: {
      eyebrow: "Investire in FCFA, in piena trasparenza",
      title: "Il suo denaro nel concreto. Ogni franco sotto controllo.",
      lede: "Scelga la sua macchina: una partecipazione in una società delle energie rinnovabili (il nostro settore di punta), del mining di Bitcoin, dell’agricoltura o dell’immobiliare. I suoi ricavi finanziano i suoi pagamenti ciclo dopo ciclo, le commissioni compaiono prima della conferma e ogni franco è datato nel suo registro.",
      seeHow: "Scopra come funziona",
      badgeDeposits: "Depositi con Mobile Money",
      badgePaid: "Pagato in FCFA",
      badgeLedger: "Ogni franco datato e tracciato",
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
        title: "Depositi Mobile Money riconosciuti",
        text: "Paghi con MTN MoMo o Orange Money: ogni pagamento viene associato al suo conto, accreditato in FCFA e datato nel suo registro.",
      },
      fees: {
        title: "Commissioni prima della conferma. Sempre.",
        text: "La commissione esatta di prelievo compare prima che lei confermi. Nessuna sorpresa sgradita dopo.",
      },
      ledger: {
        title: "Ogni franco in un registro datato",
        text: "Deposito, acquisto, pagamento, prelievo: ogni operazione lascia una riga datata con il nuovo saldo. Può verificare tutto.",
      },
      review: {
        title: "Ogni prelievo verificato da una persona",
        text: "Prima di ogni invio, un membro del nostro team controlla la sua richiesta di prelievo. Una persona vera, non solo un sistema.",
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
      eyebrow: "Il percorso del suo denaro",
      title: "Il suo denaro lavora nel concreto, poi torna da lei.",
      intro: "Cinque passaggi, tutti visibili dal suo conto. Lei vede dove va il suo denaro, quando lavora e quando le ritorna.",
      stepLabel: "Passaggio ",
      steps: {
        deposit: {
          title: "Lei deposita FCFA",
          text: "Con MTN MoMo o Orange Money. Il suo pagamento viene associato al suo conto e l’importo viene accreditato nel suo portafoglio.",
        },
        choose: {
          title: "Lei sceglie la sua macchina",
          text: "Una partecipazione in una società con una sola attività. Prezzo, tasso e durata: tutto è mostrato prima dell’acquisto.",
        },
        fund: {
          title: "Il suo capitale si mette al lavoro",
          text: "La società investe in beni tangibili: impianti energetici, macchine per il mining di Bitcoin, aziende agricole o immobili.",
        },
        payout: {
          title: "I progetti rendono, lei viene pagato",
          text: "Alla fine di ogni ciclo, il suo pagamento viene calcolato, controllato dal nostro team, poi accreditato e annotato nel registro.",
        },
        term: {
          title: "Fine della durata: il suo capitale torna",
          text: "Con l’ultimo pagamento, l’importo investito torna nel suo portafoglio. Prelevi a condizioni indicate in anticipo.",
        },
      },
      ledgerNote: {
        strong: "Ogni movimento del suo denaro è datato nel suo registro",
        rest: " — il deposito, l’acquisto, ogni pagamento e ogni prelievo, con il saldo successivo.",
      },
    },

    machines: {
      title: "Scelga la società in cui lavora il suo denaro.",
      intro: "Una macchina è la sua partecipazione in una società con una sola attività: energia rinnovabile, agricoltura, immobiliare o mining di Bitcoin. Prezzo, tasso per ciclo e durata sono mostrati prima dell’acquisto. Inizi in piccolo e scelga con piena consapevolezza.",
      openAccountToInvest: "Apra un conto e investa",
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
      title: "L’energia al primo posto, e regole chiare per il suo denaro.",
      intro: "Il suo denaro non resta fermo. Il nostro settore di punta è l’energia: società che producono l’elettricità di cui la regione ha bisogno ogni giorno. Mining di Bitcoin, agricoltura e immobiliare completano l’offerta, con regole scritte nero su bianco e un registro che può controllare in qualsiasi momento.",
      imageAlt: "Un tecnico pulisce i pannelli solari in un impianto solare",
      points: {
        demand: {
          title: "L’energia è essenziale e la domanda continua a crescere",
          text: "Case, aziende agricole, cliniche e officine hanno bisogno di elettricità ogni giorno. In gran parte della regione un’elettricità affidabile resta fuori portata per molti. I progetti che colmano questo divario rispondono a un bisogno destinato a durare, e questo si addice a un capitale paziente, di lungo periodo.",
        },
        spread: {
          title: "Più settori, e la scelta è sua",
          text: "Le macchine sono organizzate per categoria — solare, eolico, idroelettrico e biogas, oltre a mining di Bitcoin, agricoltura e immobiliare — così il capitale non resta legato a una sola attività, ed è lei a decidere dove va la sua quota. Questa ripartizione non elimina il rischio.",
        },
        authorised: {
          title: "Ogni pagamento calcolato, poi approvato dal nostro team",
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
      eyebrow: "Guadagni qualcosa in più",
      title: "Piccoli bonus extra, mentre le sue macchine lavorano.",
      imageAlt: "Una persona controlla il proprio conto sullo smartphone",
      videos: {
        title: "Guardi brevi video",
        text: "Guardi un video fino alla fine e un piccolo premio viene accreditato sul suo portafoglio, entro un limite giornaliero.",
      },
      tasks: {
        title: "Completi attività semplici",
        text: "Completi le attività pubblicate dal nostro team per un bonus una tantum, annotato nel suo registro come tutto il resto.",
      },
      note: "Sono piccoli extra. Le sue macchine restano il cuore del suo investimento.",
      cta: "Inizi ora",
    },

    faq: {
      eyebrow: "Domande",
      title: "Risposte chiare prima di investire.",
      intro: "Le domande più frequenti prima di aprire un conto. Rischi compresi, senza giri di parole.",
      items: {
        where: {
          q: "Dove va il mio denaro?",
          a: "In un’attività reale che sceglie lei. Quando acquista una macchina, il suo denaro diventa una partecipazione in una società che svolge una sola attività: energia rinnovabile (solare, eolico, idroelettrico o biogas), agricoltura, immobiliare o mining di Bitcoin. Categoria e descrizione sono mostrate prima dell’acquisto. Sono i ricavi di questa attività a finanziare i pagamenti della macchina. Per una macchina di mining, il suo denaro contribuisce a pagare l’attrezzatura e l’elettricità e la manutenzione di cui ha bisogno.",
        },
        payouts: {
          q: "Come vengono calcolati i pagamenti?",
          a: "In modo semplice: ogni ciclo paga il tasso della macchina sull’importo che lei ha investito. Questo tasso è mostrato prima dell’acquisto e registrato nel momento in cui acquista. Dopo l’ultimo ciclo della durata, l’importo investito viene restituito insieme a quell’ultimo pagamento. Il nostro team controlla e autorizza ogni elaborazione dei pagamenti prima che venga accreditata sul suo portafoglio e scritta nel suo registro.",
        },
        deposit: {
          q: "Come effettuo un deposito?",
          a: "Apra un conto, avvii un deposito dalla pagina Deposito e invii l’importo con MTN MoMo o Orange Money. Se paga dal numero registrato sul suo conto, il pagamento viene riconosciuto e accreditato automaticamente all’arrivo; da un altro numero, le basta inserire l’ID transazione ricevuto via SMS. L’importo viene accreditato sul suo portafoglio in FCFA e annotato nel suo registro.",
        },
        withdraw: {
          q: "Quando posso prelevare e quanto costa?",
          a: "Lei richiede un prelievo dal saldo del suo portafoglio, a condizioni indicate in anticipo. La commissione, gli importi minimo e massimo e i giorni in cui i prelievi sono aperti sono indicati nel suo conto, e la commissione esatta è mostrata prima della conferma. Un membro del nostro team controlla ogni richiesta prima che il denaro venga inviato.",
        },
        guarantee: {
          q: "Il mio capitale è garantito?",
          a: "No. Come in ogni investimento, acquistare una macchina espone il suo capitale a un rischio. I pagamenti, e la restituzione del suo capitale al termine della durata, dipendono dall’andamento dell’attività sottostante — progetti energetici, aziende agricole, immobili o mining di Bitcoin; un tasso non è una promessa di risultati futuri. Potrebbe perdere una parte o la totalità del denaro investito. Investa solo ciò che può permettersi di lasciare investito a lungo termine.",
        },
        follow: {
          q: "Come seguo il mio investimento?",
          a: "In qualsiasi momento, dal suo conto: ogni macchina che possiede, a che punto è del suo ciclo e quando è previsto il prossimo pagamento, insieme al saldo del portafoglio. Il registro elenca ogni movimento — depositi, acquisti, pagamenti, bonus e prelievi — con il saldo dopo ciascuno.",
        },
      },
    },

    closing: {
      title: "Metta il suo denaro al servizio dell’energia di cui l’Africa ha bisogno.",
      text: "Apra il suo conto, confronti le macchine e inizi con quella più adatta a lei, quando si sente pronto. Depositi con Mobile Money; segua ogni franco nel suo registro.",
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
