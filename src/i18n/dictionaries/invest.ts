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
    },
  },
};
