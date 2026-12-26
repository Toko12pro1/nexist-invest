import type { Namespace } from "../dictionaries";

/**
 * New copy for the refined machines / deposit / withdraw / videos / tasks
 * screens: the buy-confirmation dialog (machines) and the withdrawal review
 * step (withdraw). Most labels in those screens are reused from `app.*`,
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
  },
};
