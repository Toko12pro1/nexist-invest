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
  },
};
