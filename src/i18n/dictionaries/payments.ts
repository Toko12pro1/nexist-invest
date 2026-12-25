import type { Namespace } from "../dictionaries";

/** Mobile Money payment check by transaction ID (ClaimPayment on /deposit). */
export const payments: Namespace = {
  fr: {
    claim: {
      title: "Déjà payé ? Vérifiez votre paiement",
      intro:
        "Si vous avez payé depuis un numéro qui n'est pas celui de votre compte, saisissez l'ID de transaction figurant dans le SMS envoyé par votre opérateur.",
      label: "ID de transaction",
      placeholder: "ex. 12345678901",
      lookFor: "repérez",
      submit: "Vérifier mon paiement",
      submitting: "Vérification…",
      creditedAmount: "{amount} ajoutés à votre solde.",
      creditedNoAmount: "Paiement trouvé et ajouté à votre solde.",
      refreshHint: "L'affichage peut prendre un instant : actualisez la page si vous ne le voyez pas encore.",
      pending:
        "Nous n'avons pas encore reçu ce paiement. Il sera crédité automatiquement dès son arrivée ; vous n'avez rien d'autre à faire.",
      errors: {
        missing_id: "Saisissez l'ID de transaction figurant dans votre SMS de paiement.",
        bad_id: "Saisissez l'ID de transaction exactement comme il apparaît dans votre SMS de paiement.",
        rate_limited: "Trop de tentatives. Patientez puis réessayez.",
        already_used: "Cette transaction a déjà été utilisée.",
        frozen: "Votre compte est gelé. Contactez le support.",
        forbidden: "Vous n'êtes pas autorisé à effectuer cette action.",
        sign_in: "Veuillez d'abord vous connecter.",
        generic: "Nous n'avons pas pu vérifier cette transaction. Veuillez réessayer.",
        network: "Problème de réseau. Vérifiez votre connexion et réessayez.",
      },
    },
  },
  en: {
    claim: {
      title: "Already paid? Check your payment",
      intro:
        "If you paid from a number that isn't on your account, enter the transaction ID from the SMS your operator sent you.",
      label: "Transaction ID",
      placeholder: "e.g. 12345678901",
      lookFor: "look for",
      submit: "Check my payment",
      submitting: "Checking…",
      creditedAmount: "{amount} added to your balance.",
      creditedNoAmount: "Payment found and added to your balance.",
      refreshHint: "It may take a moment to appear. Refresh if you don't see it yet.",
      pending:
        "We haven't received this payment yet. We'll credit it automatically when it arrives; you don't need to do anything else.",
      errors: {
        missing_id: "Enter the transaction ID from your payment SMS.",
        bad_id: "Enter the transaction ID exactly as it appears in your payment SMS.",
        rate_limited: "Too many attempts. Please wait and try again.",
        already_used: "This transaction has already been used.",
        frozen: "Your account is frozen. Please contact support.",
        forbidden: "You are not allowed to do that.",
        sign_in: "Please sign in first.",
        generic: "We could not check that transaction. Please try again.",
        network: "Network problem. Please check your connection and try again.",
      },
    },
  },
  es: {
    claim: {
      title: "¿Ya pagó? Verifique su pago",
      intro:
        "Si pagó desde un número que no es el de su cuenta, introduzca el ID de transacción del SMS que le envió su operador.",
      label: "ID de transacción",
      placeholder: "p. ej. 12345678901",
      lookFor: "busque",
      submit: "Verificar mi pago",
      submitting: "Verificando…",
      creditedAmount: "Se añadieron {amount} a su saldo.",
      creditedNoAmount: "Pago encontrado y añadido a su saldo.",
      refreshHint: "Puede tardar un momento en aparecer; actualice la página si aún no lo ve.",
      pending:
        "Todavía no hemos recibido este pago. Lo acreditaremos automáticamente cuando llegue; no necesita hacer nada más.",
      errors: {
        missing_id: "Introduzca el ID de transacción de su SMS de pago.",
        bad_id: "Introduzca el ID de transacción exactamente como aparece en su SMS de pago.",
        rate_limited: "Demasiados intentos. Espere y vuelva a intentarlo.",
        already_used: "Esta transacción ya ha sido utilizada.",
        frozen: "Su cuenta está congelada. Contacte con soporte.",
        forbidden: "No tiene permiso para realizar esta acción.",
        sign_in: "Inicie sesión primero.",
        generic: "No pudimos verificar esta transacción. Vuelva a intentarlo.",
        network: "Problema de red. Compruebe su conexión y vuelva a intentarlo.",
      },
    },
  },
  de: {
    claim: {
      title: "Bereits bezahlt? Zahlung prüfen",
      intro:
        "Wenn Sie von einer Nummer bezahlt haben, die nicht zu Ihrem Konto gehört, geben Sie die Transaktions-ID aus der SMS Ihres Anbieters ein.",
      label: "Transaktions-ID",
      placeholder: "z. B. 12345678901",
      lookFor: "suchen Sie nach",
      submit: "Zahlung prüfen",
      submitting: "Wird geprüft…",
      creditedAmount: "{amount} wurden Ihrem Guthaben gutgeschrieben.",
      creditedNoAmount: "Zahlung gefunden und Ihrem Guthaben gutgeschrieben.",
      refreshHint: "Die Anzeige kann einen Moment dauern. Laden Sie die Seite neu, falls Sie sie noch nicht sehen.",
      pending:
        "Diese Zahlung ist noch nicht eingegangen. Wir schreiben sie automatisch gut, sobald sie eintrifft; Sie müssen nichts weiter tun.",
      errors: {
        missing_id: "Geben Sie die Transaktions-ID aus Ihrer Zahlungs-SMS ein.",
        bad_id: "Geben Sie die Transaktions-ID genau so ein, wie sie in Ihrer Zahlungs-SMS steht.",
        rate_limited: "Zu viele Versuche. Bitte warten Sie und versuchen Sie es erneut.",
        already_used: "Diese Transaktion wurde bereits verwendet.",
        frozen: "Ihr Konto ist gesperrt. Bitte wenden Sie sich an den Support.",
        forbidden: "Sie sind dazu nicht berechtigt.",
        sign_in: "Bitte melden Sie sich zuerst an.",
        generic: "Wir konnten diese Transaktion nicht prüfen. Bitte versuchen Sie es erneut.",
        network: "Netzwerkproblem. Bitte prüfen Sie Ihre Verbindung und versuchen Sie es erneut.",
      },
    },
  },
  it: {
    claim: {
      title: "Ha già pagato? Verifichi il pagamento",
      intro:
        "Se ha pagato da un numero diverso da quello del suo account, inserisca l'ID transazione indicato nell'SMS inviato dal suo operatore.",
      label: "ID transazione",
      placeholder: "es. 12345678901",
      lookFor: "cerchi",
      submit: "Verifica il mio pagamento",
      submitting: "Verifica in corso…",
      creditedAmount: "{amount} aggiunti al suo saldo.",
      creditedNoAmount: "Pagamento trovato e aggiunto al suo saldo.",
      refreshHint: "Potrebbe volerci un momento: aggiorni la pagina se non lo vede ancora.",
      pending:
        "Non abbiamo ancora ricevuto questo pagamento. Lo accrediteremo automaticamente appena arriva; non deve fare altro.",
      errors: {
        missing_id: "Inserisca l'ID transazione dell'SMS di pagamento.",
        bad_id: "Inserisca l'ID transazione esattamente come appare nell'SMS di pagamento.",
        rate_limited: "Troppi tentativi. Attenda e riprovi.",
        already_used: "Questa transazione è già stata utilizzata.",
        frozen: "Il suo account è bloccato. Contatti l'assistenza.",
        forbidden: "Non è autorizzato a eseguire questa operazione.",
        sign_in: "Effettui prima l'accesso.",
        generic: "Non è stato possibile verificare questa transazione. Riprovi.",
        network: "Problema di rete. Controlli la connessione e riprovi.",
      },
    },
  },
};
