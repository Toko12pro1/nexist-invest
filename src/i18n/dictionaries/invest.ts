import type { Namespace } from "../dictionaries";

/**
 * New copy for the refined machines / deposit / withdraw / videos / tasks
 * screens: the buy-confirmation dialog (machines), the withdrawal review
 * step (withdraw) and the per-country payout messages (withdrawCountry: methods
 * and payout number of the customer's own country, migration 0011). Most
 * labels in those screens are reused from `app.*`,
 * `common.*` and `payments.*` — this file only holds the strings that did not
 * exist anywhere yet. Risk wording keeps its full force in every language.
 */
export const invest: Namespace = {
  fr: {
    machineConfirm: {
      title: "Confirmer l’achat",
      totalOverTerm: "Total sur {cycles} cycles",
      riskLink: "Lire les risques en détail",
      confirm: "Confirmer l’achat",
    },
    withdrawConfirm: {
      title: "Vérifiez votre retrait",
      edit: "Modifier",
      confirm: "Confirmer le retrait",
    },
    withdrawCountry: {
      availableIn: "Moyens disponibles dans votre pays : {country}.",
      none: "Aucun moyen de retrait n’est encore disponible dans votre pays ({country}). Votre solde reste sur votre compte ; contactez le support.",
      numberLength: "Saisissez un numéro de votre pays : +{dial} suivi de {digits} chiffres.",
      numberForeign: "Les retraits sont versés uniquement sur un numéro de votre pays (+{dial}).",
      serverCountry: "Ce moyen de retrait n’est pas disponible dans votre pays. Choisissez-en un autre.",
    },
    // Withdrawal days and hours set in Admin (0017), always in Cameroon time.
    withdrawSchedule: {
      info: "Retraits ouverts : {days} (heure du Cameroun).",
      infoHours: "Retraits ouverts : {days}, de {from} à {to} (heure du Cameroun).",
      everyDay: "tous les jours",
      closedDay: "Les retraits sont fermés aujourd’hui.",
      closedHours: "Les retraits sont fermés à cette heure-ci.",
      nextOpening: "Prochaine ouverture : {day} à {time} (heure du Cameroun).",
      today: "aujourd’hui",
      tomorrow: "demain",
      noDays: "Les retraits sont momentanément fermés. Revenez plus tard.",
      serverHours: "Les retraits sont ouverts de {from} à {to} (heure du Cameroun). Réessayez pendant ces heures.",
      depositRequired: "Faites d’abord un dépôt : un premier dépôt est nécessaire avant tout retrait.",
      // Per-account withdrawal limits (0019). Never show the admin's internal reason.
      accountPaused: "Les retraits sont suspendus sur votre compte. Veuillez contacter le support.",
      userMax: "Ce montant dépasse le maximum autorisé par retrait sur votre compte.",
      userMaxAmount: "Le maximum par retrait sur votre compte est de {amount}.",
      userDailyMax: "Ce retrait dépasserait la limite quotidienne de votre compte. Essayez un montant plus petit ou revenez demain.",
      userDailyMaxAmount: "La limite de retrait quotidienne de votre compte est de {amount}. Essayez un montant plus petit ou revenez demain.",
    },
    videos: {
      claim: "Réclamer la récompense",
      claiming: "Validation…",
      ready: "Vidéo regardée. Réclamez votre récompense.",
      capReached: "Limite du jour atteinte",
      notStarted: "Lancez d’abord la vidéo, puis réclamez votre récompense à la fin du compte à rebours.",
      tooEarly: "Continuez à regarder : encore {seconds} s avant de pouvoir réclamer.",
      dailyCap:
        "Limite quotidienne atteinte : {count} récompenses vidéo au maximum par 24 heures. Revenez plus tard.",
    },
    tasks: {
      dailyCap:
        "Limite quotidienne atteinte : {count} récompenses de tâches au maximum par 24 heures. Revenez plus tard.",
      progress: "{done} sur {total} terminées",
      toEarn: "Reste à gagner",
      allDone: "Toutes les tâches sont terminées. Les nouvelles apparaîtront ici.",
    },
    // Colourful machines / dashboard / rewards screens.
    machines: {
      filterLabel: "Filtrer par secteur",
      filterAll: "Tous",
      addFunds: "Alimenter mon compte pour investir",
    },
    dashboard: {
      moreMachines: "+{count} autres",
      quickTitle: "Actions rapides",
    },
    rewards: {
      claimedToday: "Récompenses vidéo sur 24 h : {count}",
      available: "Vidéos disponibles : {count}",
    },
    carousel: {
      label: "À la une",
      prev: "Diapositive précédente",
      next: "Diapositive suivante",
      goTo: "Aller à la diapositive {n}",
      position: "{n} sur {total}",
      pause: "Mettre le diaporama en pause",
      play: "Relancer le diaporama",
      newYear: { title: "Bonne année", subtitle: "Toute l’équipe Nexis Invest vous souhaite une belle année." },
      deposit: { title: "Déposez avec Mobile Money", subtitle: "MTN MoMo ou Orange Money, depuis votre téléphone.", cta: "Faire un dépôt" },
      machines: { title: "Découvrez les machines", subtitle: "Solaire, éolien, hydro, biogaz et plus encore.", cta: "Voir les machines" },
      profile: { title: "Sécurisez votre compte", subtitle: "Vérifiez votre numéro et votre mot de passe.", cta: "Ouvrir mon profil" },
    },
  },
  en: {
    machineConfirm: {
      title: "Confirm your purchase",
      totalOverTerm: "Total over {cycles} cycles",
      riskLink: "Read the full risk disclosure",
      confirm: "Confirm purchase",
    },
    withdrawConfirm: {
      title: "Review your withdrawal",
      edit: "Edit",
      confirm: "Confirm withdrawal",
    },
    withdrawCountry: {
      availableIn: "Methods available in your country: {country}.",
      none: "No withdrawal method is available in your country ({country}) yet. Your balance stays in your account; please contact support.",
      numberLength: "Enter a number from your country: +{dial} followed by {digits} digits.",
      numberForeign: "Withdrawals are paid only to a number in your country (+{dial}).",
      serverCountry: "This payout method is not available in your country. Choose another one.",
    },
    withdrawSchedule: {
      info: "Withdrawals open {days} (Cameroon time).",
      infoHours: "Withdrawals open {days}, {from}–{to} (Cameroon time).",
      everyDay: "every day",
      closedDay: "Withdrawals are closed today.",
      closedHours: "Withdrawals are closed at this hour.",
      nextOpening: "Next opening: {day} at {time} (Cameroon time).",
      today: "today",
      tomorrow: "tomorrow",
      noDays: "Withdrawals are closed for now. Please check again later.",
      serverHours: "Withdrawals are open from {from} to {to} (Cameroon time). Please try again during those hours.",
      depositRequired: "Make a deposit first: a first deposit is required before any withdrawal.",
      // Per-account withdrawal limits (0019). Never show the admin's internal reason.
      accountPaused: "Withdrawals are paused on your account. Please contact support.",
      userMax: "This amount is above the maximum allowed per withdrawal on your account.",
      userMaxAmount: "The maximum per withdrawal on your account is {amount}.",
      userDailyMax: "This withdrawal would go over your account's daily limit. Try a smaller amount or come back tomorrow.",
      userDailyMaxAmount: "Your account's daily withdrawal limit is {amount}. Try a smaller amount or come back tomorrow.",
    },
    videos: {
      claim: "Claim reward",
      claiming: "Claiming…",
      ready: "Video watched. Claim your reward.",
      capReached: "Daily limit reached",
      notStarted: "Start the video first, then claim your reward when the timer ends.",
      tooEarly: "Keep watching: {seconds} s left before you can claim.",
      dailyCap: "Daily limit reached: at most {count} video rewards per 24 hours. Please come back later.",
    },
    tasks: {
      dailyCap: "Daily limit reached: at most {count} task rewards per 24 hours. Please come back later.",
      progress: "{done} of {total} completed",
      toEarn: "Still to earn",
      allDone: "All tasks done. New ones will appear here.",
    },
    // Colourful machines / dashboard / rewards screens.
    machines: {
      filterLabel: "Filter by sector",
      filterAll: "All",
      addFunds: "Add funds to invest",
    },
    dashboard: {
      moreMachines: "+{count} more",
      quickTitle: "Quick actions",
    },
    rewards: {
      claimedToday: "Video rewards in the last 24 h: {count}",
      available: "Videos available: {count}",
    },
    carousel: {
      label: "Highlights",
      prev: "Previous slide",
      next: "Next slide",
      goTo: "Go to slide {n}",
      position: "{n} of {total}",
      pause: "Pause the slideshow",
      play: "Play the slideshow",
      newYear: { title: "Happy New Year", subtitle: "The whole Nexis Invest team wishes you a wonderful year." },
      deposit: { title: "Deposit with Mobile Money", subtitle: "MTN MoMo or Orange Money, from your phone.", cta: "Make a deposit" },
      machines: { title: "Discover the machines", subtitle: "Solar, wind, hydro, biogas and more.", cta: "See the machines" },
      profile: { title: "Secure your account", subtitle: "Check your phone number and password.", cta: "Open my profile" },
    },
  },
  es: {
    machineConfirm: {
      title: "Confirme su compra",
      totalOverTerm: "Total en {cycles} ciclos",
      riskLink: "Leer los riesgos en detalle",
      confirm: "Confirmar la compra",
    },
    withdrawConfirm: {
      title: "Revise su retiro",
      edit: "Modificar",
      confirm: "Confirmar el retiro",
    },
    withdrawCountry: {
      availableIn: "Métodos disponibles en su país: {country}.",
      none: "Todavía no hay ningún método de retiro disponible en su país ({country}). Su saldo permanece en su cuenta; contacte con el soporte.",
      numberLength: "Introduzca un número de su país: +{dial} seguido de {digits} dígitos.",
      numberForeign: "Los retiros solo se pagan a un número de su país (+{dial}).",
      serverCountry: "Este método de retiro no está disponible en su país. Elija otro.",
    },
    withdrawSchedule: {
      info: "Retiros abiertos: {days} (hora de Camerún).",
      infoHours: "Retiros abiertos: {days}, de {from} a {to} (hora de Camerún).",
      everyDay: "todos los días",
      closedDay: "Los retiros están cerrados hoy.",
      closedHours: "Los retiros están cerrados a esta hora.",
      nextOpening: "Próxima apertura: {day} a las {time} (hora de Camerún).",
      today: "hoy",
      tomorrow: "mañana",
      noDays: "Los retiros están cerrados por ahora. Vuelva más tarde.",
      serverHours: "Los retiros están abiertos de {from} a {to} (hora de Camerún). Inténtelo de nuevo en ese horario.",
      depositRequired: "Haga primero un depósito: se requiere un primer depósito antes de cualquier retiro.",
      // Per-account withdrawal limits (0019). Never show the admin's internal reason.
      accountPaused: "Los retiros están suspendidos en su cuenta. Póngase en contacto con el soporte.",
      userMax: "Este importe supera el máximo permitido por retiro en su cuenta.",
      userMaxAmount: "El máximo por retiro en su cuenta es {amount}.",
      userDailyMax: "Este retiro superaría el límite diario de su cuenta. Pruebe con un importe menor o vuelva mañana.",
      userDailyMaxAmount: "El límite diario de retiro de su cuenta es {amount}. Pruebe con un importe menor o vuelva mañana.",
    },
    videos: {
      claim: "Cobrar la recompensa",
      claiming: "Cobrando…",
      ready: "Vídeo visto. Cobre su recompensa.",
      capReached: "Límite diario alcanzado",
      notStarted: "Primero inicie el vídeo y después cobre su recompensa cuando termine el contador.",
      tooEarly: "Siga viendo: faltan {seconds} s para poder cobrar.",
      dailyCap:
        "Límite diario alcanzado: como máximo {count} recompensas por vídeo cada 24 horas. Vuelva más tarde.",
    },
    tasks: {
      dailyCap:
        "Límite diario alcanzado: como máximo {count} recompensas por tareas cada 24 horas. Vuelva más tarde.",
      progress: "{done} de {total} completadas",
      toEarn: "Por ganar",
      allDone: "Todas las tareas están completadas. Las nuevas aparecerán aquí.",
    },
    // Colourful machines / dashboard / rewards screens.
    machines: {
      filterLabel: "Filtrar por sector",
      filterAll: "Todos",
      addFunds: "Añadir fondos para invertir",
    },
    dashboard: {
      moreMachines: "+{count} más",
      quickTitle: "Acciones rápidas",
    },
    rewards: {
      claimedToday: "Recompensas por vídeo en las últimas 24 h: {count}",
      available: "Vídeos disponibles: {count}",
    },
    carousel: {
      label: "Destacados",
      prev: "Diapositiva anterior",
      next: "Diapositiva siguiente",
      goTo: "Ir a la diapositiva {n}",
      position: "{n} de {total}",
      pause: "Pausar la presentación",
      play: "Reanudar la presentación",
      newYear: { title: "Feliz año", subtitle: "Todo el equipo de Nexis Invest le desea un excelente año." },
      deposit: { title: "Deposite con Mobile Money", subtitle: "MTN MoMo u Orange Money, desde su teléfono.", cta: "Hacer un depósito" },
      machines: { title: "Descubra las máquinas", subtitle: "Solar, eólica, hidráulica, biogás y más.", cta: "Ver las máquinas" },
      profile: { title: "Proteja su cuenta", subtitle: "Compruebe su número y su contraseña.", cta: "Abrir mi perfil" },
    },
  },
  de: {
    machineConfirm: {
      title: "Kauf bestätigen",
      totalOverTerm: "Summe über {cycles} Zyklen",
      riskLink: "Alle Risiken lesen",
      confirm: "Kauf bestätigen",
    },
    withdrawConfirm: {
      title: "Auszahlung prüfen",
      edit: "Bearbeiten",
      confirm: "Auszahlung bestätigen",
    },
    withdrawCountry: {
      availableIn: "Verfügbar in Ihrem Land: {country}.",
      none: "In Ihrem Land ({country}) ist noch keine Auszahlungsmethode verfügbar. Ihr Guthaben bleibt auf Ihrem Konto; bitte wenden Sie sich an den Support.",
      numberLength: "Geben Sie eine Nummer aus Ihrem Land ein: +{dial}, gefolgt von {digits} Ziffern.",
      numberForeign: "Auszahlungen gehen nur an eine Nummer in Ihrem Land (+{dial}).",
      serverCountry: "Diese Auszahlungsmethode ist in Ihrem Land nicht verfügbar. Wählen Sie eine andere.",
    },
    withdrawSchedule: {
      info: "Auszahlungen möglich: {days} (Ortszeit Kamerun).",
      infoHours: "Auszahlungen möglich: {days}, {from}–{to} Uhr (Ortszeit Kamerun).",
      everyDay: "jeden Tag",
      closedDay: "Auszahlungen sind heute geschlossen.",
      closedHours: "Auszahlungen sind zu dieser Uhrzeit geschlossen.",
      nextOpening: "Nächste Öffnung: {day} um {time} Uhr (Ortszeit Kamerun).",
      today: "heute",
      tomorrow: "morgen",
      noDays: "Auszahlungen sind derzeit geschlossen. Bitte schauen Sie später wieder vorbei.",
      serverHours: "Auszahlungen sind von {from} bis {to} Uhr möglich (Ortszeit Kamerun). Bitte versuchen Sie es in dieser Zeit erneut.",
      depositRequired: "Bitte zahlen Sie zuerst ein: Vor jeder Auszahlung ist eine erste Einzahlung erforderlich.",
      // Per-account withdrawal limits (0019). Never show the admin's internal reason.
      accountPaused: "Auszahlungen sind für Ihr Konto pausiert. Bitte wenden Sie sich an den Support.",
      userMax: "Dieser Betrag liegt über dem Höchstbetrag pro Auszahlung für Ihr Konto.",
      userMaxAmount: "Der Höchstbetrag pro Auszahlung für Ihr Konto beträgt {amount}.",
      userDailyMax: "Diese Auszahlung würde das Tageslimit Ihres Kontos überschreiten. Versuchen Sie einen kleineren Betrag oder kommen Sie morgen wieder.",
      userDailyMaxAmount: "Das tägliche Auszahlungslimit Ihres Kontos beträgt {amount}. Versuchen Sie einen kleineren Betrag oder kommen Sie morgen wieder.",
    },
    videos: {
      claim: "Prämie einlösen",
      claiming: "Wird eingelöst…",
      ready: "Video angesehen. Lösen Sie Ihre Prämie ein.",
      capReached: "Tageslimit erreicht",
      notStarted: "Starten Sie zuerst das Video und lösen Sie Ihre Prämie ein, wenn der Countdown abgelaufen ist.",
      tooEarly: "Bitte weiter ansehen: noch {seconds} s, bis Sie einlösen können.",
      dailyCap:
        "Tageslimit erreicht: höchstens {count} Video-Prämien pro 24 Stunden. Bitte versuchen Sie es später erneut.",
    },
    tasks: {
      dailyCap:
        "Tageslimit erreicht: höchstens {count} Aufgaben-Prämien pro 24 Stunden. Bitte versuchen Sie es später erneut.",
      progress: "{done} von {total} erledigt",
      toEarn: "Noch zu verdienen",
      allDone: "Alle Aufgaben sind erledigt. Neue erscheinen hier.",
    },
    // Colourful machines / dashboard / rewards screens.
    machines: {
      filterLabel: "Nach Sektor filtern",
      filterAll: "Alle",
      addFunds: "Guthaben aufladen, um zu investieren",
    },
    dashboard: {
      moreMachines: "+{count} weitere",
      quickTitle: "Schnellzugriff",
    },
    rewards: {
      claimedToday: "Video-Prämien in den letzten 24 Std.: {count}",
      available: "Verfügbare Videos: {count}",
    },
    carousel: {
      label: "Highlights",
      prev: "Vorherige Folie",
      next: "Nächste Folie",
      goTo: "Zu Folie {n}",
      position: "{n} von {total}",
      pause: "Diashow anhalten",
      play: "Diashow fortsetzen",
      newYear: { title: "Frohes neues Jahr", subtitle: "Das ganze Team von Nexis Invest wünscht Ihnen ein schönes Jahr." },
      deposit: { title: "Einzahlen mit Mobile Money", subtitle: "MTN MoMo oder Orange Money, direkt vom Telefon.", cta: "Einzahlen" },
      machines: { title: "Entdecken Sie die Maschinen", subtitle: "Solar, Wind, Wasserkraft, Biogas und mehr.", cta: "Maschinen ansehen" },
      profile: { title: "Schützen Sie Ihr Konto", subtitle: "Prüfen Sie Telefonnummer und Passwort.", cta: "Mein Profil öffnen" },
    },
  },
  it: {
    machineConfirm: {
      title: "Conferma l’acquisto",
      totalOverTerm: "Totale su {cycles} cicli",
      riskLink: "Leggi i rischi in dettaglio",
      confirm: "Conferma l’acquisto",
    },
    withdrawConfirm: {
      title: "Verifica il prelievo",
      edit: "Modifica",
      confirm: "Conferma il prelievo",
    },
    withdrawCountry: {
      availableIn: "Metodi disponibili nel suo paese: {country}.",
      none: "Nel suo paese ({country}) non è ancora disponibile alcun metodo di prelievo. Il suo saldo resta sul suo conto; contatti l’assistenza.",
      numberLength: "Inserisca un numero del suo paese: +{dial} seguito da {digits} cifre.",
      numberForeign: "I prelievi vengono pagati solo su un numero del suo paese (+{dial}).",
      serverCountry: "Questo metodo di prelievo non è disponibile nel suo paese. Ne scelga un altro.",
    },
    withdrawSchedule: {
      info: "Prelievi aperti: {days} (ora del Camerun).",
      infoHours: "Prelievi aperti: {days}, dalle {from} alle {to} (ora del Camerun).",
      everyDay: "tutti i giorni",
      closedDay: "Oggi i prelievi sono chiusi.",
      closedHours: "I prelievi sono chiusi a quest’ora.",
      nextOpening: "Prossima apertura: {day} alle {time} (ora del Camerun).",
      today: "oggi",
      tomorrow: "domani",
      noDays: "I prelievi sono chiusi per ora. Riprovi più tardi.",
      serverHours: "I prelievi sono aperti dalle {from} alle {to} (ora del Camerun). Riprovi in quell’orario.",
      depositRequired: "Effettui prima un deposito: è necessario un primo deposito prima di qualsiasi prelievo.",
      // Per-account withdrawal limits (0019). Never show the admin's internal reason.
      accountPaused: "I prelievi sono sospesi sul suo account. Contatti l’assistenza.",
      userMax: "Questo importo supera il massimo consentito per prelievo sul suo account.",
      userMaxAmount: "Il massimo per prelievo sul suo account è {amount}.",
      userDailyMax: "Questo prelievo supererebbe il limite giornaliero del suo account. Provi con un importo minore o torni domani.",
      userDailyMaxAmount: "Il limite giornaliero di prelievo del suo account è {amount}. Provi con un importo minore o torni domani.",
    },
    videos: {
      claim: "Riscuoti la ricompensa",
      claiming: "Riscossione…",
      ready: "Video guardato. Riscuota la sua ricompensa.",
      capReached: "Limite giornaliero raggiunto",
      notStarted: "Avvii prima il video, poi riscuota la ricompensa quando il conto alla rovescia è terminato.",
      tooEarly: "Continui a guardare: mancano {seconds} s prima di poter riscuotere.",
      dailyCap:
        "Limite giornaliero raggiunto: al massimo {count} ricompense video ogni 24 ore. Riprovi più tardi.",
    },
    tasks: {
      dailyCap:
        "Limite giornaliero raggiunto: al massimo {count} ricompense per attività ogni 24 ore. Riprovi più tardi.",
      progress: "{done} su {total} completate",
      toEarn: "Ancora da guadagnare",
      allDone: "Tutte le attività sono completate. Le nuove compariranno qui.",
    },
    // Colourful machines / dashboard / rewards screens.
    machines: {
      filterLabel: "Filtra per settore",
      filterAll: "Tutti",
      addFunds: "Aggiunga fondi per investire",
    },
    dashboard: {
      moreMachines: "+{count} altre",
      quickTitle: "Azioni rapide",
    },
    rewards: {
      claimedToday: "Ricompense video nelle ultime 24 ore: {count}",
      available: "Video disponibili: {count}",
    },
    carousel: {
      label: "In evidenza",
      prev: "Diapositiva precedente",
      next: "Diapositiva successiva",
      goTo: "Vai alla diapositiva {n}",
      position: "{n} di {total}",
      pause: "Metti in pausa la presentazione",
      play: "Riprendi la presentazione",
      newYear: { title: "Buon anno", subtitle: "Tutto il team di Nexis Invest le augura un anno splendido." },
      deposit: { title: "Depositi con Mobile Money", subtitle: "MTN MoMo o Orange Money, dal suo telefono.", cta: "Effettua un deposito" },
      machines: { title: "Scopra le macchine", subtitle: "Solare, eolico, idroelettrico, biogas e altro.", cta: "Vedi le macchine" },
      profile: { title: "Protegga il suo account", subtitle: "Verifichi numero di telefono e password.", cta: "Apri il mio profilo" },
    },
  },
};
