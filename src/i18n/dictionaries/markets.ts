import type { Namespace } from "../dictionaries";

/** Public /markets page: Bitcoin in FCFA, BRVM/BVMAC closes, sector news and the reading guide. */
export const markets: Namespace = {
  fr: {
    hero: {
      eyebrow: "Marchés africains",
      title: "Les marchés africains, expliqués simplement",
      intro:
        "Le prix du bitcoin en francs CFA, les dernières clôtures des bourses d'Abidjan et de Douala, et l'actualité des secteurs que financent les machines : énergie solaire, bitcoin, agriculture et immobilier.",
      refresh: "Données publiques, actualisées environ toutes les 30 minutes.",
      guideLink: "Comment lire ces chiffres",
    },
    common: {
      unavailable: "Données momentanément indisponibles. Réessayez un peu plus tard.",
      asOf: "Mise à jour",
      updated: "Mise à jour :",
    },
    closing: {
      eyebrow: "Cours et clôtures",
      title: "Les chiffres du jour",
      intro:
        "Le bitcoin s'échange en continu ; les bourses régionales publient une valeur de clôture à la fin de chaque séance. Chaque chiffre renvoie à sa source.",
    },
    btc: {
      place: "Crypto · 24 h/24",
      title: "Bitcoin en francs CFA",
      window: "sur 24 h",
      inEuro: "Prix en euros",
      peg: "Parité fixe XAF / XOF",
      source: "Source : CoinGecko",
    },
    brvm: {
      place: "Abidjan · UEMOA",
      title: "BRVM Composite, valeur de clôture",
      points: "points",
      previous: "Clôture précédente : {value}",
      index: { composite: "BRVM Composite", brvm30: "BRVM 30", prestige: "BRVM Prestige" },
      source: "Source : BRVM",
    },
    bvmac: {
      place: "Douala · CEMAC",
      title: "Capitalisation boursière (actions)",
      noIndex:
        "Le flux public de la BVMAC ne publie pas d'indice composite : voici la capitalisation des actions et leurs derniers cours de clôture.",
      shares: "Actions · cours de clôture (FCFA)",
      session: "Séance du",
      bulletin: "Bulletin officiel (PDF)",
      source: "Source : BVMAC",
    },
    news: {
      eyebrow: "Actualités",
      title: "Les dernières nouvelles par secteur",
      intro:
        "Une sélection automatique d'articles récents sur les secteurs que financent les machines. Chaque article s'ouvre sur le site de son éditeur.",
      tabsLabel: "Secteurs",
      sector: {
        solar: "Solaire et renouvelables",
        bitcoin: "Bitcoin",
        agriculture: "Agriculture",
        realEstate: "Immobilier",
      },
      unavailable: "Les actualités de ce secteur sont momentanément indisponibles. Réessayez un peu plus tard.",
      newTab: "s'ouvre dans un nouvel onglet",
      attribution:
        "Titres et liens fournis par Google Actualités. Nexis Invest n'écrit pas ces articles et ne vérifie pas leur contenu.",
    },
    guide: {
      eyebrow: "Guide pas à pas",
      title: "Lire le marché, et ce que cela signifie pour vos machines",
      intro: "Six repères pour comprendre les chiffres ci-dessus, sans jargon.",
      stepLabel: "Étape {n}",
      steps: {
        closing: {
          title: "Ce qu'est une valeur de clôture",
          text: "C'est le dernier niveau enregistré à la fin d'une séance de bourse. Un indice comme le BRVM Composite résume en un seul nombre les cours des sociétés cotées à Abidjan. On compare les clôtures d'un jour à l'autre pour voir dans quel sens va le marché.",
        },
        change: {
          title: "Ce que signifie une variation sur 24 h",
          text: "C'est l'écart, en pourcentage, entre le prix actuel et celui d'il y a 24 heures (ou la clôture précédente pour une bourse). En vert, le prix monte ; en rouge, il baisse. Une seule journée dit peu de chose sur la tendance de fond.",
        },
        bitcoin: {
          title: "Pourquoi le bitcoin compte pour les machines de minage",
          text: "Le minage est rémunéré en bitcoins. Quand le prix du bitcoin baisse en francs CFA, la même production vaut moins, alors que l'électricité et le matériel coûtent toujours autant. Le résultat d'une machine de minage peut donc varier fortement, dans un sens comme dans l'autre.",
        },
        agriculture: {
          title: "Météo, récoltes et prix agricoles",
          text: "Des pluies régulières, une bonne récolte et des prix de vente stables soutiennent les revenus agricoles. La sécheresse, les maladies des cultures ou une chute des prix peuvent les réduire. Ces effets se mesurent sur une saison, pas sur une journée.",
        },
        energy: {
          title: "Les énergies renouvelables gagnent sur la durée",
          text: "Une centrale solaire, éolienne ou hydraulique gagne de l'argent en vendant son électricité, souvent pendant de nombreuses années. Ses revenus dépendent de sa production (ensoleillement, entretien) et du paiement de ses clients. Ils bougent moins au jour le jour, mais ils ne sont pas sans risque.",
        },
        calm: {
          title: "Utiliser ces informations avec calme",
          text: "Regardez la tendance sur plusieurs semaines plutôt qu'un seul chiffre. Ne vous précipitez pas sur une hausse et ne paniquez pas sur une baisse. Répartissez votre argent et n'investissez jamais celui dont vous avez besoin pour l'essentiel.",
        },
      },
      disclaimer: {
        title: "Information générale, pas un conseil financier",
        text: "Cette page donne des informations générales, à titre indicatif ; les données peuvent être retardées ou incomplètes. Elle ne constitue pas un conseil en investissement. Les paiements des machines ne sont pas garantis : votre capital est à risque et les résultats passés ne préjugent pas des résultats futurs.",
      },
    },
  },

  en: {
    hero: {
      eyebrow: "African markets",
      title: "African markets, explained simply",
      intro:
        "The bitcoin price in CFA francs, the latest closes of the Abidjan and Douala stock exchanges, and news from the sectors the machines fund: solar energy, bitcoin, agriculture and real estate.",
      refresh: "Public data, refreshed about every 30 minutes.",
      guideLink: "How to read these figures",
    },
    common: {
      unavailable: "Data temporarily unavailable. Please try again a little later.",
      asOf: "Updated",
      updated: "Updated:",
    },
    closing: {
      eyebrow: "Prices and closes",
      title: "Today's figures",
      intro:
        "Bitcoin trades around the clock; the regional stock exchanges publish a closing value at the end of each session. Every figure links to its source.",
    },
    btc: {
      place: "Crypto · 24/7",
      title: "Bitcoin in CFA francs",
      window: "over 24 h",
      inEuro: "Price in euros",
      peg: "Fixed XAF / XOF peg",
      source: "Source: CoinGecko",
    },
    brvm: {
      place: "Abidjan · WAEMU",
      title: "BRVM Composite, closing value",
      points: "points",
      previous: "Previous close: {value}",
      index: { composite: "BRVM Composite", brvm30: "BRVM 30", prestige: "BRVM Prestige" },
      source: "Source: BRVM",
    },
    bvmac: {
      place: "Douala · CEMAC",
      title: "Market capitalisation (shares)",
      noIndex:
        "The BVMAC public feed does not publish a composite index, so here are the equity market capitalisation and the latest share closing prices.",
      shares: "Shares · closing price (FCFA)",
      session: "Session of",
      bulletin: "Official bulletin (PDF)",
      source: "Source: BVMAC",
    },
    news: {
      eyebrow: "News",
      title: "Latest news by sector",
      intro:
        "An automatic selection of recent articles on the sectors the machines fund. Each article opens on its publisher's website.",
      tabsLabel: "Sectors",
      sector: {
        solar: "Solar and renewables",
        bitcoin: "Bitcoin",
        agriculture: "Agriculture",
        realEstate: "Real estate",
      },
      unavailable: "News for this sector is temporarily unavailable. Please try again a little later.",
      newTab: "opens in a new tab",
      attribution:
        "Headlines and links provided by Google News. Nexis Invest does not write these articles and does not check their content.",
    },
    guide: {
      eyebrow: "Step-by-step guide",
      title: "How to read the market, and what it means for your machines",
      intro: "Six pointers to understand the figures above, without jargon.",
      stepLabel: "Step {n}",
      steps: {
        closing: {
          title: "What a closing value is",
          text: "It is the last level recorded at the end of a trading session. An index such as the BRVM Composite sums up the prices of the companies listed in Abidjan in a single number. Comparing closes from one day to the next shows which way the market is moving.",
        },
        change: {
          title: "What a 24 h change means",
          text: "It is the difference, in percent, between the current price and the price 24 hours ago (or the previous close for a stock exchange). Green means the price went up; red means it went down. A single day says little about the underlying trend.",
        },
        bitcoin: {
          title: "Why the bitcoin price matters for mining machines",
          text: "Mining is paid in bitcoin. When the bitcoin price falls in CFA francs, the same output is worth less, while electricity and equipment cost just as much. The result of a mining machine can therefore swing widely, in either direction.",
        },
        agriculture: {
          title: "Weather, harvests and crop prices",
          text: "Regular rain, a good harvest and stable selling prices support farm income. Drought, crop disease or falling prices can reduce it. These effects play out over a season, not a single day.",
        },
        energy: {
          title: "Renewable energy earns over the years",
          text: "A solar, wind or hydro plant earns money by selling its electricity, often over many years. Its income depends on how much it produces (sunshine, maintenance) and on its customers paying. It moves less from day to day, but it is not risk-free.",
        },
        calm: {
          title: "Use this information calmly",
          text: "Look at the trend over several weeks rather than a single figure. Don't rush in on a rise and don't panic on a fall. Spread your money and never invest money you need for essentials.",
        },
      },
      disclaimer: {
        title: "General information, not financial advice",
        text: "This page provides general information for guidance only; the data may be delayed or incomplete. It is not investment advice. Machine payouts are not guaranteed: your capital is at risk, and past results do not predict future results.",
      },
    },
  },

  es: {
    hero: {
      eyebrow: "Mercados africanos",
      title: "Los mercados africanos, explicados con sencillez",
      intro:
        "El precio del bitcoin en francos CFA, los últimos cierres de las bolsas de Abiyán y Duala, y la actualidad de los sectores que financian las máquinas: energía solar, bitcoin, agricultura e inmobiliario.",
      refresh: "Datos públicos, actualizados aproximadamente cada 30 minutos.",
      guideLink: "Cómo leer estas cifras",
    },
    common: {
      unavailable: "Datos no disponibles por el momento. Vuelva a intentarlo un poco más tarde.",
      asOf: "Actualizado",
      updated: "Actualizado:",
    },
    closing: {
      eyebrow: "Cotizaciones y cierres",
      title: "Las cifras del día",
      intro:
        "El bitcoin cotiza de forma continua; las bolsas regionales publican un valor de cierre al final de cada sesión. Cada cifra enlaza con su fuente.",
    },
    btc: {
      place: "Cripto · 24 h",
      title: "Bitcoin en francos CFA",
      window: "en 24 h",
      inEuro: "Precio en euros",
      peg: "Paridad fija XAF / XOF",
      source: "Fuente: CoinGecko",
    },
    brvm: {
      place: "Abiyán · UEMOA",
      title: "BRVM Composite, valor de cierre",
      points: "puntos",
      previous: "Cierre anterior: {value}",
      index: { composite: "BRVM Composite", brvm30: "BRVM 30", prestige: "BRVM Prestige" },
      source: "Fuente: BRVM",
    },
    bvmac: {
      place: "Duala · CEMAC",
      title: "Capitalización bursátil (acciones)",
      noIndex:
        "El flujo público de la BVMAC no publica un índice compuesto: aquí están la capitalización de las acciones y sus últimos precios de cierre.",
      shares: "Acciones · precio de cierre (FCFA)",
      session: "Sesión del",
      bulletin: "Boletín oficial (PDF)",
      source: "Fuente: BVMAC",
    },
    news: {
      eyebrow: "Noticias",
      title: "Últimas noticias por sector",
      intro:
        "Una selección automática de artículos recientes sobre los sectores que financian las máquinas. Cada artículo se abre en el sitio de su editor.",
      tabsLabel: "Sectores",
      sector: {
        solar: "Solar y renovables",
        bitcoin: "Bitcoin",
        agriculture: "Agricultura",
        realEstate: "Inmobiliario",
      },
      unavailable: "Las noticias de este sector no están disponibles por el momento. Vuelva a intentarlo más tarde.",
      newTab: "se abre en una pestaña nueva",
      attribution:
        "Titulares y enlaces proporcionados por Google Noticias. Nexis Invest no escribe estos artículos ni verifica su contenido.",
    },
    guide: {
      eyebrow: "Guía paso a paso",
      title: "Cómo leer el mercado y qué significa para sus máquinas",
      intro: "Seis claves para entender las cifras anteriores, sin jerga.",
      stepLabel: "Paso {n}",
      steps: {
        closing: {
          title: "Qué es un valor de cierre",
          text: "Es el último nivel registrado al final de una sesión bursátil. Un índice como el BRVM Composite resume en un solo número las cotizaciones de las empresas que cotizan en Abiyán. Comparar los cierres de un día a otro muestra hacia dónde va el mercado.",
        },
        change: {
          title: "Qué significa una variación en 24 h",
          text: "Es la diferencia, en porcentaje, entre el precio actual y el de hace 24 horas (o el cierre anterior en una bolsa). En verde, el precio sube; en rojo, baja. Un solo día dice poco sobre la tendencia de fondo.",
        },
        bitcoin: {
          title: "Por qué el bitcoin importa para las máquinas de minería",
          text: "La minería se paga en bitcoins. Cuando el precio del bitcoin baja en francos CFA, la misma producción vale menos, mientras que la electricidad y el equipo cuestan lo mismo. El resultado de una máquina de minería puede variar mucho, en un sentido o en otro.",
        },
        agriculture: {
          title: "Clima, cosechas y precios agrícolas",
          text: "Lluvias regulares, una buena cosecha y precios de venta estables sostienen los ingresos agrícolas. La sequía, las plagas o una caída de los precios pueden reducirlos. Estos efectos se miden en una temporada, no en un día.",
        },
        energy: {
          title: "Las renovables ganan con el tiempo",
          text: "Una planta solar, eólica o hidráulica gana dinero vendiendo su electricidad, a menudo durante muchos años. Sus ingresos dependen de su producción (sol, mantenimiento) y de que sus clientes paguen. Se mueven menos día a día, pero no están libres de riesgo.",
        },
        calm: {
          title: "Usar esta información con calma",
          text: "Observe la tendencia de varias semanas en lugar de una sola cifra. No se precipite ante una subida ni entre en pánico ante una bajada. Reparta su dinero y nunca invierta el que necesita para lo esencial.",
        },
      },
      disclaimer: {
        title: "Información general, no asesoramiento financiero",
        text: "Esta página ofrece información general a título orientativo; los datos pueden estar retrasados o incompletos. No constituye asesoramiento de inversión. Los pagos de las máquinas no están garantizados: su capital está en riesgo y los resultados pasados no predicen los resultados futuros.",
      },
    },
  },

  de: {
    hero: {
      eyebrow: "Afrikanische Märkte",
      title: "Afrikanische Märkte, einfach erklärt",
      intro:
        "Der Bitcoin-Kurs in CFA-Franc, die letzten Schlusskurse der Börsen von Abidjan und Douala und Nachrichten aus den Sektoren, die die Maschinen finanzieren: Solarenergie, Bitcoin, Landwirtschaft und Immobilien.",
      refresh: "Öffentliche Daten, etwa alle 30 Minuten aktualisiert.",
      guideLink: "So lesen Sie diese Zahlen",
    },
    common: {
      unavailable: "Daten vorübergehend nicht verfügbar. Bitte versuchen Sie es etwas später erneut.",
      asOf: "Aktualisiert",
      updated: "Aktualisiert:",
    },
    closing: {
      eyebrow: "Kurse und Schlusswerte",
      title: "Die Zahlen des Tages",
      intro:
        "Bitcoin wird rund um die Uhr gehandelt; die regionalen Börsen veröffentlichen am Ende jeder Sitzung einen Schlusswert. Jede Zahl verweist auf ihre Quelle.",
    },
    btc: {
      place: "Krypto · rund um die Uhr",
      title: "Bitcoin in CFA-Franc",
      window: "in 24 Std.",
      inEuro: "Preis in Euro",
      peg: "Fester Kurs XAF / XOF",
      source: "Quelle: CoinGecko",
    },
    brvm: {
      place: "Abidjan · UEMOA",
      title: "BRVM Composite, Schlusswert",
      points: "Punkte",
      previous: "Vorheriger Schluss: {value}",
      index: { composite: "BRVM Composite", brvm30: "BRVM 30", prestige: "BRVM Prestige" },
      source: "Quelle: BRVM",
    },
    bvmac: {
      place: "Douala · CEMAC",
      title: "Börsenkapitalisierung (Aktien)",
      noIndex:
        "Der öffentliche Datenfeed der BVMAC veröffentlicht keinen Gesamtindex. Hier stehen die Kapitalisierung der Aktien und ihre letzten Schlusskurse.",
      shares: "Aktien · Schlusskurs (FCFA)",
      session: "Sitzung vom",
      bulletin: "Amtliches Kursblatt (PDF)",
      source: "Quelle: BVMAC",
    },
    news: {
      eyebrow: "Nachrichten",
      title: "Aktuelle Nachrichten nach Sektor",
      intro:
        "Eine automatische Auswahl aktueller Artikel zu den Sektoren, die die Maschinen finanzieren. Jeder Artikel öffnet sich auf der Website seines Herausgebers.",
      tabsLabel: "Sektoren",
      sector: {
        solar: "Solar und Erneuerbare",
        bitcoin: "Bitcoin",
        agriculture: "Landwirtschaft",
        realEstate: "Immobilien",
      },
      unavailable: "Nachrichten zu diesem Sektor sind vorübergehend nicht verfügbar. Bitte versuchen Sie es später erneut.",
      newTab: "öffnet sich in einem neuen Tab",
      attribution:
        "Schlagzeilen und Links von Google News. Nexis Invest schreibt diese Artikel nicht und prüft ihren Inhalt nicht.",
    },
    guide: {
      eyebrow: "Schritt-für-Schritt-Anleitung",
      title: "Den Markt lesen, und was er für Ihre Maschinen bedeutet",
      intro: "Sechs Orientierungspunkte, um die Zahlen oben ohne Fachjargon zu verstehen.",
      stepLabel: "Schritt {n}",
      steps: {
        closing: {
          title: "Was ein Schlusswert ist",
          text: "Das ist der letzte Stand am Ende einer Börsensitzung. Ein Index wie der BRVM Composite fasst die Kurse der in Abidjan notierten Unternehmen in einer einzigen Zahl zusammen. Der Vergleich der Schlusswerte von Tag zu Tag zeigt, in welche Richtung sich der Markt bewegt.",
        },
        change: {
          title: "Was eine Veränderung über 24 Std. bedeutet",
          text: "Das ist der Unterschied in Prozent zwischen dem aktuellen Preis und dem Preis vor 24 Stunden (bei einer Börse: dem vorherigen Schlusswert). Grün heißt, der Preis ist gestiegen; Rot heißt, er ist gefallen. Ein einzelner Tag sagt wenig über den grundlegenden Trend aus.",
        },
        bitcoin: {
          title: "Warum der Bitcoin-Kurs für Mining-Maschinen zählt",
          text: "Mining wird in Bitcoin bezahlt. Fällt der Bitcoin-Kurs in CFA-Franc, ist dieselbe Produktion weniger wert, während Strom und Geräte genauso viel kosten. Das Ergebnis einer Mining-Maschine kann daher stark schwanken, in beide Richtungen.",
        },
        agriculture: {
          title: "Wetter, Ernten und Agrarpreise",
          text: "Regelmäßiger Regen, eine gute Ernte und stabile Verkaufspreise stützen die landwirtschaftlichen Einnahmen. Dürre, Pflanzenkrankheiten oder fallende Preise können sie verringern. Diese Effekte zeigen sich über eine Saison, nicht an einem einzelnen Tag.",
        },
        energy: {
          title: "Erneuerbare Energien verdienen über Jahre",
          text: "Ein Solar-, Wind- oder Wasserkraftwerk verdient Geld mit dem Verkauf seines Stroms, oft über viele Jahre. Seine Einnahmen hängen von der Produktion (Sonneneinstrahlung, Wartung) und von der Zahlung seiner Kunden ab. Sie schwanken weniger von Tag zu Tag, sind aber nicht risikofrei.",
        },
        calm: {
          title: "Diese Informationen mit Ruhe nutzen",
          text: "Betrachten Sie den Trend über mehrere Wochen statt einer einzelnen Zahl. Stürzen Sie sich nicht auf einen Anstieg und geraten Sie bei einem Rückgang nicht in Panik. Verteilen Sie Ihr Geld und investieren Sie nie Geld, das Sie für das Nötigste brauchen.",
        },
      },
      disclaimer: {
        title: "Allgemeine Information, keine Finanzberatung",
        text: "Diese Seite bietet allgemeine Informationen nur zur Orientierung; die Daten können verzögert oder unvollständig sein. Sie stellt keine Anlageberatung dar. Die Auszahlungen der Maschinen sind nicht garantiert: Ihr Kapital ist gefährdet, und vergangene Ergebnisse sagen nichts über künftige Ergebnisse aus.",
      },
    },
  },

  it: {
    hero: {
      eyebrow: "Mercati africani",
      title: "I mercati africani, spiegati in modo semplice",
      intro:
        "Il prezzo del bitcoin in franchi CFA, le ultime chiusure delle borse di Abidjan e Douala e le notizie dei settori che le macchine finanziano: energia solare, bitcoin, agricoltura e immobiliare.",
      refresh: "Dati pubblici, aggiornati circa ogni 30 minuti.",
      guideLink: "Come leggere questi numeri",
    },
    common: {
      unavailable: "Dati momentaneamente non disponibili. Riprova un po' più tardi.",
      asOf: "Aggiornato",
      updated: "Aggiornato:",
    },
    closing: {
      eyebrow: "Quotazioni e chiusure",
      title: "I numeri del giorno",
      intro:
        "Il bitcoin si scambia senza sosta; le borse regionali pubblicano un valore di chiusura alla fine di ogni seduta. Ogni numero rimanda alla sua fonte.",
    },
    btc: {
      place: "Cripto · 24 ore su 24",
      title: "Bitcoin in franchi CFA",
      window: "in 24 h",
      inEuro: "Prezzo in euro",
      peg: "Parità fissa XAF / XOF",
      source: "Fonte: CoinGecko",
    },
    brvm: {
      place: "Abidjan · UEMOA",
      title: "BRVM Composite, valore di chiusura",
      points: "punti",
      previous: "Chiusura precedente: {value}",
      index: { composite: "BRVM Composite", brvm30: "BRVM 30", prestige: "BRVM Prestige" },
      source: "Fonte: BRVM",
    },
    bvmac: {
      place: "Douala · CEMAC",
      title: "Capitalizzazione di borsa (azioni)",
      noIndex:
        "Il flusso pubblico della BVMAC non pubblica un indice composito: ecco la capitalizzazione delle azioni e i loro ultimi prezzi di chiusura.",
      shares: "Azioni · prezzo di chiusura (FCFA)",
      session: "Seduta del",
      bulletin: "Bollettino ufficiale (PDF)",
      source: "Fonte: BVMAC",
    },
    news: {
      eyebrow: "Notizie",
      title: "Ultime notizie per settore",
      intro:
        "Una selezione automatica di articoli recenti sui settori che le macchine finanziano. Ogni articolo si apre sul sito del suo editore.",
      tabsLabel: "Settori",
      sector: {
        solar: "Solare e rinnovabili",
        bitcoin: "Bitcoin",
        agriculture: "Agricoltura",
        realEstate: "Immobiliare",
      },
      unavailable: "Le notizie di questo settore sono momentaneamente non disponibili. Riprova più tardi.",
      newTab: "si apre in una nuova scheda",
      attribution:
        "Titoli e link forniti da Google News. Nexis Invest non scrive questi articoli e non ne verifica il contenuto.",
    },
    guide: {
      eyebrow: "Guida passo passo",
      title: "Leggere il mercato, e cosa significa per le tue macchine",
      intro: "Sei punti di riferimento per capire i numeri qui sopra, senza gergo.",
      stepLabel: "Passo {n}",
      steps: {
        closing: {
          title: "Che cos'è un valore di chiusura",
          text: "È l'ultimo livello registrato alla fine di una seduta di borsa. Un indice come il BRVM Composite riassume in un solo numero le quotazioni delle società quotate ad Abidjan. Confrontare le chiusure da un giorno all'altro mostra in che direzione va il mercato.",
        },
        change: {
          title: "Che cosa significa una variazione in 24 h",
          text: "È la differenza, in percentuale, tra il prezzo attuale e quello di 24 ore prima (o la chiusura precedente per una borsa). In verde il prezzo sale; in rosso scende. Un solo giorno dice poco sulla tendenza di fondo.",
        },
        bitcoin: {
          title: "Perché il bitcoin conta per le macchine di mining",
          text: "Il mining è remunerato in bitcoin. Quando il prezzo del bitcoin scende in franchi CFA, la stessa produzione vale meno, mentre elettricità e attrezzature costano sempre uguale. Il risultato di una macchina di mining può quindi variare molto, in un senso o nell'altro.",
        },
        agriculture: {
          title: "Meteo, raccolti e prezzi agricoli",
          text: "Piogge regolari, un buon raccolto e prezzi di vendita stabili sostengono i redditi agricoli. Siccità, malattie delle colture o un calo dei prezzi possono ridurli. Questi effetti si misurano su una stagione, non su un giorno.",
        },
        energy: {
          title: "Le rinnovabili guadagnano nel tempo",
          text: "Un impianto solare, eolico o idroelettrico guadagna vendendo la propria elettricità, spesso per molti anni. I suoi ricavi dipendono dalla produzione (sole, manutenzione) e dal pagamento dei clienti. Si muovono meno giorno per giorno, ma non sono privi di rischio.",
        },
        calm: {
          title: "Usare queste informazioni con calma",
          text: "Guarda la tendenza su più settimane invece di un solo numero. Non buttarti su un rialzo e non farti prendere dal panico per un ribasso. Distribuisci il tuo denaro e non investire mai quello che ti serve per l'essenziale.",
        },
      },
      disclaimer: {
        title: "Informazione generale, non una consulenza finanziaria",
        text: "Questa pagina fornisce informazioni generali a solo scopo indicativo; i dati possono essere in ritardo o incompleti. Non costituisce una consulenza di investimento. I pagamenti delle macchine non sono garantiti: il tuo capitale è a rischio e i risultati passati non predicono i risultati futuri.",
      },
    },
  },
};
