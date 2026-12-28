import type { Namespace } from "../dictionaries";

/**
 * Mobile Money deposits on /deposit.
 * - pay:   choose operator and amount, open a deposit request, send the money
 *          (one-tap USSD code or plain steps), wait for the automatic credit.
 * - claim: enter the transaction ID from the operator's SMS (ClaimPayment).
 */
export const payments: Namespace = {
  fr: {
    pay: {
      stepLabel: "Étape {n}",
      title: "Déposer des fonds",
      subtitle: "Alimentez votre portefeuille par Mobile Money (MTN MoMo ou Orange Money).",
      chooseTitle: "Choisissez votre opérateur et le montant",
      chooseIntro: "Vous enverrez ensuite le paiement depuis votre téléphone par Mobile Money.",
      operatorLegend: "Opérateur",
      methodsNone:
        "Aucun moyen de paiement n'est disponible pour le moment. Contactez le support avant d'envoyer de l'argent.",
      amountLabel: "Montant (FCFA)",
      amountHelp: "En francs entiers, minimum {min}.",
      continue: "Continuer",
      opening: "Préparation…",
      sendTitle: "Envoyez le paiement",
      change: "Modifier",
      merchantNumber: "Numéro marchand",
      accountName: "Nom du compte : {name}",
      amount: "Montant à envoyer",
      tapToPay: "Appuyer pour payer",
      tapToPayHelp:
        "Ouvre le clavier d'appel de votre téléphone avec le numéro et le montant déjà saisis. Il ne vous reste qu'à confirmer avec votre code PIN Mobile Money.",
      codeLabel: "Code de paiement",
      iphoneHint:
        "Sur iPhone, le code ne peut pas s'ouvrir tout seul : copiez-le, collez-le dans l'application Téléphone puis appelez.",
      stepsTitle: "Comment payer",
      howStep1: "Ouvrez {method} sur votre téléphone (application ou menu).",
      howStep2: "Choisissez l'envoi d'argent et saisissez le numéro marchand ci-dessus.",
      howStep3: "Envoyez exactement {amount} et confirmez avec votre code PIN.",
      exactAmount:
        "Envoyez exactement {amount}. Le montant crédité est celui indiqué dans le SMS de l'opérateur.",
      autoMatch:
        "Payez depuis votre numéro enregistré {phone} : votre solde est crédité automatiquement dès réception du paiement.",
      autoMatchNoNumber:
        "Payez depuis le numéro enregistré sur votre compte : votre solde est crédité automatiquement dès réception du paiement.",
      manualNoPhone:
        "Votre compte n'a pas de numéro de téléphone : nous ne pouvons donc pas rapprocher votre paiement automatiquement. Après avoir payé, saisissez ci-dessous l'ID de transaction figurant dans votre SMS.",
      manualUnavailable:
        "Le rapprochement automatique n'est pas disponible pour le moment. Après avoir payé, saisissez ci-dessous l'ID de transaction figurant dans votre SMS.",
      manualPayerClaim:
        "Les paiements depuis ce numéro nécessitent l'ID de transaction. Après avoir payé, saisissez ci-dessous l'ID de transaction figurant dans votre SMS.",
      otherNumberToggle: "Vous payez depuis un autre numéro ?",
      payerLabel: "Numéro depuis lequel vous payez",
      payerHint: "Le paiement est rattaché à ce dépôt lorsque le montant est exact.",
      noPhonePayerHint:
        "Votre compte n'a pas de numéro de téléphone. Saisissez le numéro depuis lequel vous payez pour un crédit automatique, ou laissez ce champ vide et utilisez l'ID de transaction.",
      payerNote:
        "Envoyez exactement {amount} depuis le {number} : les paiements depuis un autre numéro ne sont rapprochés que si le montant est exact. Sinon, utilisez l'ID de transaction.",
      paidManual: "J'ai payé : saisir l'ID de transaction",
      copyAria: "Copier {label}",
      copiedAria: "Copié : {label}",
      copyNumberLabel: "le numéro marchand",
      copyCodeLabel: "le code de paiement",
      waitingTitle: "En attente de votre paiement…",
      waitingBody:
        "Gardez cette page ouverte. Dès que le SMS de l'opérateur nous parvient, votre solde est crédité et cette page se met à jour.",
      slowHint:
        "C'est un peu long ? Si vous avez payé depuis un autre numéro, saisissez ci-dessous l'ID de transaction figurant dans votre SMS.",
      useTransactionId: "Saisir l'ID de transaction",
      slowTitle: "Nous n'avons pas encore reçu votre paiement",
      slowBody:
        "Votre demande reste ouverte 24 heures et le paiement est crédité automatiquement dès que le SMS de l'opérateur nous parvient. Vous avez payé depuis un autre numéro ? Saisissez l'ID de transaction ci-dessous.",
      checkAgain: "Vérifier à nouveau",
      closedTitle: "Cette demande de dépôt n'est plus ouverte",
      closedBody:
        "Elle a expiré ou a été remplacée par une demande plus récente. Si vous avez déjà payé, saisissez ci-dessous l'ID de transaction figurant dans votre SMS.",
      startAgain: "Faire un nouveau dépôt",
      receivedTitle: "Paiement reçu : +{amount}",
      receivedNoAmount: "Paiement reçu",
      receivedBody: "Votre solde a été mis à jour.",
      another: "Faire un autre dépôt",
      historyTitle: "Dépôts récents",
      historyEmptyTitle: "Aucun dépôt pour le moment",
      historyEmptyBody: "Vos dépôts Mobile Money apparaissent ici dès qu'ils sont crédités.",
      historyDeposit: "Dépôt",
      errors: {
        method: "Choisissez un opérateur.",
        amount: "Saisissez un montant d'au moins {min}.",
        payer_invalid: "Saisissez un numéro de téléphone valide pour le paiement.",
        frozen: "Votre compte est gelé. Contactez le support.",
        rate_limited: "Trop de tentatives. Patientez puis réessayez.",
        forbidden: "Vous n'êtes pas autorisé à effectuer cette action.",
        sign_in: "Veuillez d'abord vous connecter.",
        generic: "Nous n'avons pas pu préparer votre dépôt. Veuillez réessayer.",
        network: "Problème de réseau. Vérifiez votre connexion et réessayez.",
      },
    },
    claim: {
      title: "Payé depuis un autre numéro ? Saisissez l'ID de transaction",
      intro:
        "Si vous avez payé depuis un numéro qui n'est pas celui de votre compte, saisissez l'ID de transaction figurant dans le SMS envoyé par votre opérateur.",
      titleStep: "Saisissez l'ID de transaction",
      introStep:
        "Après le paiement, votre opérateur vous envoie un SMS. Saisissez ici l'ID de transaction qu'il contient.",
      label: "ID de transaction",
      placeholder: "ex. 12345678901",
      lookFor: "repérez",
      submit: "Vérifier mon paiement",
      submitting: "Vérification…",
      timing:
        "Vous pouvez le saisir avant ou après la réception du SMS de paiement par notre système. Si le SMS n'est pas encore arrivé, votre dépôt sera crédité automatiquement dès son arrivée.",
      creditedAmount: "{amount} ajoutés à votre solde.",
      creditedNoAmount: "Paiement trouvé et ajouté à votre solde.",
      creditedHint: "Il apparaît désormais dans vos dépôts récents.",
      pending:
        "Nous n'avons pas encore reçu ce paiement. Il sera crédité automatiquement dès son arrivée ; vous n'avez rien d'autre à faire.",
      review:
        "Nous avons bien reçu ce paiement. En raison de son montant, notre équipe le vérifie avant de le créditer sur votre solde. Vous n'avez rien d'autre à faire.",
      errors: {
        missing_id: "Saisissez l'ID de transaction figurant dans votre SMS de paiement.",
        bad_id: "Saisissez l'ID de transaction exactement comme il apparaît dans votre SMS de paiement.",
        rate_limited: "Trop de tentatives. Patientez puis réessayez.",
        already_used: "Cette transaction a déjà été utilisée.",
        not_owner:
          "Ce paiement a été envoyé depuis un numéro enregistré sur un autre compte. Seul ce compte peut le récupérer.",
        frozen: "Votre compte est gelé. Contactez le support.",
        forbidden: "Vous n'êtes pas autorisé à effectuer cette action.",
        sign_in: "Veuillez d'abord vous connecter.",
        generic: "Nous n'avons pas pu vérifier cette transaction. Veuillez réessayer.",
        network: "Problème de réseau. Vérifiez votre connexion et réessayez.",
      },
    },
  },
  en: {
    pay: {
      stepLabel: "Step {n}",
      title: "Deposit funds",
      subtitle: "Top up your wallet with Mobile Money (MTN MoMo or Orange Money).",
      chooseTitle: "Choose your operator and amount",
      chooseIntro: "Then you send the payment from your phone with Mobile Money.",
      operatorLegend: "Operator",
      methodsNone: "No payment method is available right now. Please contact support before sending money.",
      amountLabel: "Amount (FCFA)",
      amountHelp: "Whole francs, minimum {min}.",
      continue: "Continue",
      opening: "Preparing…",
      sendTitle: "Send the payment",
      change: "Change",
      merchantNumber: "Merchant number",
      accountName: "Account name: {name}",
      amount: "Amount to send",
      tapToPay: "Tap to pay",
      tapToPayHelp:
        "Opens your phone's dialler with the number and amount already filled in. You only confirm with your Mobile Money PIN.",
      codeLabel: "Payment code",
      iphoneHint: "On iPhone the code cannot open by itself: copy it, paste it into the Phone app and press call.",
      stepsTitle: "How to pay",
      howStep1: "Open {method} on your phone (app or menu).",
      howStep2: "Choose to send money and enter the merchant number above.",
      howStep3: "Send exactly {amount} and confirm with your PIN.",
      exactAmount: "Send exactly {amount}. The amount credited is the amount shown in the operator's SMS.",
      autoMatch:
        "Pay from your registered number {phone} — your balance is credited automatically as soon as the payment arrives.",
      autoMatchNoNumber:
        "Pay from the phone number registered on your account — your balance is credited automatically as soon as the payment arrives.",
      manualNoPhone:
        "Your account has no phone number, so we cannot match your payment automatically. After paying, enter the transaction ID from your SMS below.",
      manualUnavailable:
        "Automatic matching is not available right now. After paying, enter the transaction ID from your SMS below.",
      manualPayerClaim:
        "Payments from this number need the transaction ID. After paying, enter the transaction ID from your SMS below.",
      otherNumberToggle: "Paying from another number?",
      payerLabel: "Number you will pay from",
      payerHint: "We match the payment to this deposit when the amount is exact.",
      noPhonePayerHint:
        "Your account has no phone number. Enter the number you will pay from to be credited automatically, or leave it empty and use the transaction ID.",
      payerNote:
        "Send exactly {amount} from {number} — payments from another number are matched only when the amount is exact. Otherwise use the transaction ID.",
      paidManual: "I've paid: enter the transaction ID",
      copyAria: "Copy {label}",
      copiedAria: "Copied: {label}",
      copyNumberLabel: "the merchant number",
      copyCodeLabel: "the payment code",
      waitingTitle: "Waiting for your payment…",
      waitingBody:
        "Keep this page open. As soon as the operator's SMS reaches us, your balance is credited and this page updates.",
      slowHint: "Taking a while? If you paid from a different number, enter the transaction ID from your SMS below.",
      useTransactionId: "Enter the transaction ID",
      slowTitle: "We have not received your payment yet",
      slowBody:
        "Your request stays open for 24 hours, and the payment is credited automatically as soon as the operator's SMS reaches us. Paid from a different number? Enter the transaction ID below.",
      checkAgain: "Check again",
      closedTitle: "This deposit request is no longer open",
      closedBody:
        "It expired or was replaced by a newer request. If you have already paid, enter the transaction ID from your SMS below.",
      startAgain: "Start a new deposit",
      receivedTitle: "Payment received: +{amount}",
      receivedNoAmount: "Payment received",
      receivedBody: "Your balance has been updated.",
      another: "Make another deposit",
      historyTitle: "Recent deposits",
      historyEmptyTitle: "No deposits yet",
      historyEmptyBody: "Your Mobile Money deposits appear here as soon as they are credited.",
      historyDeposit: "Deposit",
      errors: {
        method: "Choose an operator.",
        amount: "Enter an amount of at least {min}.",
        payer_invalid: "Enter a valid phone number to pay from.",
        frozen: "Your account is frozen. Please contact support.",
        rate_limited: "Too many attempts. Please wait and try again.",
        forbidden: "You are not allowed to do that.",
        sign_in: "Please sign in first.",
        generic: "We could not prepare your deposit. Please try again.",
        network: "Network problem. Please check your connection and try again.",
      },
    },
    claim: {
      title: "Paid from another number? Enter the transaction ID",
      intro:
        "If you paid from a number that isn't on your account, enter the transaction ID from the SMS your operator sent you.",
      titleStep: "Enter the transaction ID",
      introStep: "After paying, your operator sends you an SMS. Enter the transaction ID from that SMS here.",
      label: "Transaction ID",
      placeholder: "e.g. 12345678901",
      lookFor: "look for",
      submit: "Check my payment",
      submitting: "Checking…",
      timing:
        "You can enter it before or after our system receives the payment SMS. If the SMS has not arrived yet, your deposit is credited automatically as soon as it does.",
      creditedAmount: "{amount} added to your balance.",
      creditedNoAmount: "Payment found and added to your balance.",
      creditedHint: "It now appears in your recent deposits.",
      pending:
        "We haven't received this payment yet. We'll credit it automatically when it arrives; you don't need to do anything else.",
      review:
        "We have received this payment. Because of its amount, our team checks it before adding it to your balance. You don't need to do anything else.",
      errors: {
        missing_id: "Enter the transaction ID from your payment SMS.",
        bad_id: "Enter the transaction ID exactly as it appears in your payment SMS.",
        rate_limited: "Too many attempts. Please wait and try again.",
        already_used: "This transaction has already been used.",
        not_owner:
          "This payment was sent from a phone number registered to another account. Only that account can claim it.",
        frozen: "Your account is frozen. Please contact support.",
        forbidden: "You are not allowed to do that.",
        sign_in: "Please sign in first.",
        generic: "We could not check that transaction. Please try again.",
        network: "Network problem. Please check your connection and try again.",
      },
    },
  },
  es: {
    pay: {
      stepLabel: "Paso {n}",
      title: "Depositar fondos",
      subtitle: "Recargue su cartera con Mobile Money (MTN MoMo u Orange Money).",
      chooseTitle: "Elija su operador y el importe",
      chooseIntro: "Después enviará el pago desde su teléfono con Mobile Money.",
      operatorLegend: "Operador",
      methodsNone:
        "No hay ningún método de pago disponible en este momento. Contacte con soporte antes de enviar dinero.",
      amountLabel: "Importe (FCFA)",
      amountHelp: "En francos enteros, mínimo {min}.",
      continue: "Continuar",
      opening: "Preparando…",
      sendTitle: "Envíe el pago",
      change: "Cambiar",
      merchantNumber: "Número de comercio",
      accountName: "Nombre de la cuenta: {name}",
      amount: "Importe a enviar",
      tapToPay: "Toque para pagar",
      tapToPayHelp:
        "Abre el marcador de su teléfono con el número y el importe ya introducidos. Solo tiene que confirmar con su PIN de Mobile Money.",
      codeLabel: "Código de pago",
      iphoneHint: "En iPhone el código no se abre solo: cópielo, péguelo en la app Teléfono y pulse llamar.",
      stepsTitle: "Cómo pagar",
      howStep1: "Abra {method} en su teléfono (app o menú).",
      howStep2: "Elija enviar dinero e introduzca el número de comercio indicado arriba.",
      howStep3: "Envíe exactamente {amount} y confirme con su PIN.",
      exactAmount: "Envíe exactamente {amount}. El importe acreditado es el que figura en el SMS del operador.",
      autoMatch:
        "Pague desde su número registrado {phone}: su saldo se acredita automáticamente en cuanto llega el pago.",
      autoMatchNoNumber:
        "Pague desde el número registrado en su cuenta: su saldo se acredita automáticamente en cuanto llega el pago.",
      manualNoPhone:
        "Su cuenta no tiene número de teléfono, por lo que no podemos asociar su pago automáticamente. Después de pagar, introduzca abajo el ID de transacción de su SMS.",
      manualUnavailable:
        "La asociación automática no está disponible en este momento. Después de pagar, introduzca abajo el ID de transacción de su SMS.",
      manualPayerClaim:
        "Los pagos desde este número requieren el ID de transacción. Después de pagar, introduzca abajo el ID de transacción de su SMS.",
      otherNumberToggle: "¿Paga desde otro número?",
      payerLabel: "Número desde el que pagará",
      payerHint: "Asociamos el pago a este depósito cuando el importe es exacto.",
      noPhonePayerHint:
        "Su cuenta no tiene número de teléfono. Introduzca el número desde el que pagará para que se le acredite automáticamente, o déjelo vacío y use el ID de transacción.",
      payerNote:
        "Envíe exactamente {amount} desde el {number}: los pagos desde otro número solo se asocian si el importe es exacto. Si no, use el ID de transacción.",
      paidManual: "Ya he pagado: introducir el ID de transacción",
      copyAria: "Copiar {label}",
      copiedAria: "Copiado: {label}",
      copyNumberLabel: "el número de comercio",
      copyCodeLabel: "el código de pago",
      waitingTitle: "Esperando su pago…",
      waitingBody:
        "Mantenga esta página abierta. En cuanto nos llegue el SMS del operador, su saldo se acredita y esta página se actualiza.",
      slowHint: "¿Tarda demasiado? Si pagó desde otro número, introduzca abajo el ID de transacción de su SMS.",
      useTransactionId: "Introducir el ID de transacción",
      slowTitle: "Todavía no hemos recibido su pago",
      slowBody:
        "Su solicitud permanece abierta 24 horas y el pago se acredita automáticamente en cuanto nos llega el SMS del operador. ¿Pagó desde otro número? Introduzca abajo el ID de transacción.",
      checkAgain: "Comprobar de nuevo",
      closedTitle: "Esta solicitud de depósito ya no está abierta",
      closedBody:
        "Ha caducado o se ha sustituido por una solicitud más reciente. Si ya ha pagado, introduzca abajo el ID de transacción de su SMS.",
      startAgain: "Hacer un nuevo depósito",
      receivedTitle: "Pago recibido: +{amount}",
      receivedNoAmount: "Pago recibido",
      receivedBody: "Su saldo se ha actualizado.",
      another: "Hacer otro depósito",
      historyTitle: "Depósitos recientes",
      historyEmptyTitle: "Todavía no hay depósitos",
      historyEmptyBody: "Sus depósitos de Mobile Money aparecen aquí en cuanto se acreditan.",
      historyDeposit: "Depósito",
      errors: {
        method: "Elija un operador.",
        amount: "Introduzca un importe de al menos {min}.",
        payer_invalid: "Introduzca un número de teléfono válido desde el que pagar.",
        frozen: "Su cuenta está congelada. Contacte con soporte.",
        rate_limited: "Demasiados intentos. Espere y vuelva a intentarlo.",
        forbidden: "No tiene permiso para realizar esta acción.",
        sign_in: "Inicie sesión primero.",
        generic: "No pudimos preparar su depósito. Vuelva a intentarlo.",
        network: "Problema de red. Compruebe su conexión y vuelva a intentarlo.",
      },
    },
    claim: {
      title: "¿Pagó desde otro número? Introduzca el ID de transacción",
      intro:
        "Si pagó desde un número que no es el de su cuenta, introduzca el ID de transacción del SMS que le envió su operador.",
      titleStep: "Introduzca el ID de transacción",
      introStep: "Después de pagar, su operador le envía un SMS. Introduzca aquí el ID de transacción que contiene.",
      label: "ID de transacción",
      placeholder: "p. ej. 12345678901",
      lookFor: "busque",
      submit: "Verificar mi pago",
      submitting: "Verificando…",
      timing:
        "Puede introducirlo antes o después de que nuestro sistema reciba el SMS de pago. Si el SMS aún no ha llegado, su depósito se acreditará automáticamente en cuanto llegue.",
      creditedAmount: "Se añadieron {amount} a su saldo.",
      creditedNoAmount: "Pago encontrado y añadido a su saldo.",
      creditedHint: "Ya aparece en sus depósitos recientes.",
      pending:
        "Todavía no hemos recibido este pago. Lo acreditaremos automáticamente cuando llegue; no necesita hacer nada más.",
      review:
        "Hemos recibido este pago. Debido a su importe, nuestro equipo lo verifica antes de añadirlo a su saldo. No necesita hacer nada más.",
      errors: {
        missing_id: "Introduzca el ID de transacción de su SMS de pago.",
        bad_id: "Introduzca el ID de transacción exactamente como aparece en su SMS de pago.",
        rate_limited: "Demasiados intentos. Espere y vuelva a intentarlo.",
        already_used: "Esta transacción ya ha sido utilizada.",
        not_owner:
          "Este pago se envió desde un número de teléfono registrado en otra cuenta. Solo esa cuenta puede reclamarlo.",
        frozen: "Su cuenta está congelada. Contacte con soporte.",
        forbidden: "No tiene permiso para realizar esta acción.",
        sign_in: "Inicie sesión primero.",
        generic: "No pudimos verificar esta transacción. Vuelva a intentarlo.",
        network: "Problema de red. Compruebe su conexión y vuelva a intentarlo.",
      },
    },
  },
  de: {
    pay: {
      stepLabel: "Schritt {n}",
      title: "Geld einzahlen",
      subtitle: "Laden Sie Ihr Guthaben per Mobile Money (MTN MoMo oder Orange Money) auf.",
      chooseTitle: "Wählen Sie Anbieter und Betrag",
      chooseIntro: "Danach senden Sie die Zahlung per Mobile Money von Ihrem Telefon.",
      operatorLegend: "Anbieter",
      methodsNone:
        "Derzeit ist keine Zahlungsmethode verfügbar. Bitte wenden Sie sich an den Support, bevor Sie Geld senden.",
      amountLabel: "Betrag (FCFA)",
      amountHelp: "Ganze Franc, mindestens {min}.",
      continue: "Weiter",
      opening: "Wird vorbereitet…",
      sendTitle: "Senden Sie die Zahlung",
      change: "Ändern",
      merchantNumber: "Händlernummer",
      accountName: "Kontoname: {name}",
      amount: "Zu sendender Betrag",
      tapToPay: "Zum Bezahlen tippen",
      tapToPayHelp:
        "Öffnet die Wähltastatur Ihres Telefons mit bereits eingetragener Nummer und Betrag. Sie bestätigen nur noch mit Ihrer Mobile-Money-PIN.",
      codeLabel: "Zahlungscode",
      iphoneHint:
        "Auf dem iPhone öffnet sich der Code nicht von selbst: Kopieren Sie ihn, fügen Sie ihn in der Telefon-App ein und tippen Sie auf Anrufen.",
      stepsTitle: "So bezahlen Sie",
      howStep1: "Öffnen Sie {method} auf Ihrem Telefon (App oder Menü).",
      howStep2: "Wählen Sie „Geld senden“ und geben Sie die obige Händlernummer ein.",
      howStep3: "Senden Sie genau {amount} und bestätigen Sie mit Ihrer PIN.",
      exactAmount: "Senden Sie genau {amount}. Gutgeschrieben wird der Betrag aus der SMS des Anbieters.",
      autoMatch:
        "Zahlen Sie von Ihrer registrierten Nummer {phone} – Ihr Guthaben wird automatisch gutgeschrieben, sobald die Zahlung eingeht.",
      autoMatchNoNumber:
        "Zahlen Sie von der in Ihrem Konto registrierten Nummer – Ihr Guthaben wird automatisch gutgeschrieben, sobald die Zahlung eingeht.",
      manualNoPhone:
        "Ihr Konto hat keine Telefonnummer, daher können wir Ihre Zahlung nicht automatisch zuordnen. Geben Sie nach der Zahlung unten die Transaktions-ID aus Ihrer SMS ein.",
      manualUnavailable:
        "Die automatische Zuordnung ist derzeit nicht verfügbar. Geben Sie nach der Zahlung unten die Transaktions-ID aus Ihrer SMS ein.",
      manualPayerClaim:
        "Für Zahlungen von dieser Nummer wird die Transaktions-ID benötigt. Geben Sie nach der Zahlung unten die Transaktions-ID aus Ihrer SMS ein.",
      otherNumberToggle: "Zahlen Sie von einer anderen Nummer?",
      payerLabel: "Nummer, von der Sie zahlen",
      payerHint: "Wir ordnen die Zahlung dieser Einzahlung zu, wenn der Betrag genau stimmt.",
      noPhonePayerHint:
        "Ihr Konto hat keine Telefonnummer. Geben Sie die Nummer ein, von der Sie zahlen, damit die Zahlung automatisch gutgeschrieben wird, oder lassen Sie das Feld leer und verwenden Sie die Transaktions-ID.",
      payerNote:
        "Senden Sie genau {amount} von {number} – Zahlungen von einer anderen Nummer werden nur bei exaktem Betrag zugeordnet. Andernfalls verwenden Sie die Transaktions-ID.",
      paidManual: "Ich habe bezahlt: Transaktions-ID eingeben",
      copyAria: "{label} kopieren",
      copiedAria: "Kopiert: {label}",
      copyNumberLabel: "Händlernummer",
      copyCodeLabel: "Zahlungscode",
      waitingTitle: "Warten auf Ihre Zahlung…",
      waitingBody:
        "Lassen Sie diese Seite geöffnet. Sobald die SMS des Anbieters bei uns eintrifft, wird Ihr Guthaben gutgeschrieben und diese Seite aktualisiert.",
      slowHint:
        "Dauert es länger? Wenn Sie von einer anderen Nummer bezahlt haben, geben Sie unten die Transaktions-ID aus Ihrer SMS ein.",
      useTransactionId: "Transaktions-ID eingeben",
      slowTitle: "Ihre Zahlung ist noch nicht eingegangen",
      slowBody:
        "Ihre Anfrage bleibt 24 Stunden offen, und die Zahlung wird automatisch gutgeschrieben, sobald die SMS des Anbieters bei uns eintrifft. Von einer anderen Nummer bezahlt? Geben Sie unten die Transaktions-ID ein.",
      checkAgain: "Erneut prüfen",
      closedTitle: "Diese Einzahlungsanfrage ist nicht mehr offen",
      closedBody:
        "Sie ist abgelaufen oder wurde durch eine neuere Anfrage ersetzt. Wenn Sie bereits bezahlt haben, geben Sie unten die Transaktions-ID aus Ihrer SMS ein.",
      startAgain: "Neue Einzahlung starten",
      receivedTitle: "Zahlung eingegangen: +{amount}",
      receivedNoAmount: "Zahlung eingegangen",
      receivedBody: "Ihr Guthaben wurde aktualisiert.",
      another: "Weitere Einzahlung vornehmen",
      historyTitle: "Letzte Einzahlungen",
      historyEmptyTitle: "Noch keine Einzahlungen",
      historyEmptyBody: "Ihre Mobile-Money-Einzahlungen erscheinen hier, sobald sie gutgeschrieben sind.",
      historyDeposit: "Einzahlung",
      errors: {
        method: "Wählen Sie einen Anbieter.",
        amount: "Geben Sie einen Betrag von mindestens {min} ein.",
        payer_invalid: "Geben Sie eine gültige Telefonnummer ein, von der Sie zahlen.",
        frozen: "Ihr Konto ist gesperrt. Bitte wenden Sie sich an den Support.",
        rate_limited: "Zu viele Versuche. Bitte warten Sie und versuchen Sie es erneut.",
        forbidden: "Sie sind dazu nicht berechtigt.",
        sign_in: "Bitte melden Sie sich zuerst an.",
        generic: "Wir konnten Ihre Einzahlung nicht vorbereiten. Bitte versuchen Sie es erneut.",
        network: "Netzwerkproblem. Bitte prüfen Sie Ihre Verbindung und versuchen Sie es erneut.",
      },
    },
    claim: {
      title: "Von einer anderen Nummer bezahlt? Transaktions-ID eingeben",
      intro:
        "Wenn Sie von einer Nummer bezahlt haben, die nicht zu Ihrem Konto gehört, geben Sie die Transaktions-ID aus der SMS Ihres Anbieters ein.",
      titleStep: "Geben Sie die Transaktions-ID ein",
      introStep:
        "Nach der Zahlung sendet Ihnen Ihr Anbieter eine SMS. Geben Sie hier die darin enthaltene Transaktions-ID ein.",
      label: "Transaktions-ID",
      placeholder: "z. B. 12345678901",
      lookFor: "suchen Sie nach",
      submit: "Zahlung prüfen",
      submitting: "Wird geprüft…",
      timing:
        "Sie können sie eingeben, bevor oder nachdem unser System die Zahlungs-SMS erhalten hat. Ist die SMS noch nicht eingetroffen, wird Ihre Einzahlung automatisch gutgeschrieben, sobald sie eintrifft.",
      creditedAmount: "{amount} wurden Ihrem Guthaben gutgeschrieben.",
      creditedNoAmount: "Zahlung gefunden und Ihrem Guthaben gutgeschrieben.",
      creditedHint: "Sie erscheint jetzt unter Ihren letzten Einzahlungen.",
      pending:
        "Diese Zahlung ist noch nicht eingegangen. Wir schreiben sie automatisch gut, sobald sie eintrifft; Sie müssen nichts weiter tun.",
      review:
        "Diese Zahlung ist eingegangen. Wegen ihres Betrags prüft unser Team sie, bevor sie Ihrem Guthaben gutgeschrieben wird. Sie müssen nichts weiter tun.",
      errors: {
        missing_id: "Geben Sie die Transaktions-ID aus Ihrer Zahlungs-SMS ein.",
        bad_id: "Geben Sie die Transaktions-ID genau so ein, wie sie in Ihrer Zahlungs-SMS steht.",
        rate_limited: "Zu viele Versuche. Bitte warten Sie und versuchen Sie es erneut.",
        already_used: "Diese Transaktion wurde bereits verwendet.",
        not_owner:
          "Diese Zahlung wurde von einer Telefonnummer gesendet, die auf ein anderes Konto registriert ist. Nur dieses Konto kann sie beanspruchen.",
        frozen: "Ihr Konto ist gesperrt. Bitte wenden Sie sich an den Support.",
        forbidden: "Sie sind dazu nicht berechtigt.",
        sign_in: "Bitte melden Sie sich zuerst an.",
        generic: "Wir konnten diese Transaktion nicht prüfen. Bitte versuchen Sie es erneut.",
        network: "Netzwerkproblem. Bitte prüfen Sie Ihre Verbindung und versuchen Sie es erneut.",
      },
    },
  },
  it: {
    pay: {
      stepLabel: "Passo {n}",
      title: "Deposita fondi",
      subtitle: "Ricarichi il suo portafoglio con Mobile Money (MTN MoMo o Orange Money).",
      chooseTitle: "Scelga l'operatore e l'importo",
      chooseIntro: "Poi invierà il pagamento dal suo telefono con Mobile Money.",
      operatorLegend: "Operatore",
      methodsNone:
        "Al momento non è disponibile alcun metodo di pagamento. Contatti l'assistenza prima di inviare denaro.",
      amountLabel: "Importo (FCFA)",
      amountHelp: "In franchi interi, minimo {min}.",
      continue: "Continua",
      opening: "Preparazione…",
      sendTitle: "Invii il pagamento",
      change: "Modifica",
      merchantNumber: "Numero esercente",
      accountName: "Intestatario: {name}",
      amount: "Importo da inviare",
      tapToPay: "Tocchi per pagare",
      tapToPayHelp:
        "Apre il tastierino del telefono con numero e importo già inseriti. Le basta confermare con il PIN Mobile Money.",
      codeLabel: "Codice di pagamento",
      iphoneHint:
        "Su iPhone il codice non si apre da solo: lo copi, lo incolli nell'app Telefono e avvii la chiamata.",
      stepsTitle: "Come pagare",
      howStep1: "Apra {method} sul suo telefono (app o menu).",
      howStep2: "Scelga l'invio di denaro e inserisca il numero esercente indicato sopra.",
      howStep3: "Invii esattamente {amount} e confermi con il suo PIN.",
      exactAmount: "Invii esattamente {amount}. L'importo accreditato è quello indicato nell'SMS dell'operatore.",
      autoMatch:
        "Paghi dal suo numero registrato {phone}: il saldo viene accreditato automaticamente non appena arriva il pagamento.",
      autoMatchNoNumber:
        "Paghi dal numero registrato sul suo account: il saldo viene accreditato automaticamente non appena arriva il pagamento.",
      manualNoPhone:
        "Il suo account non ha un numero di telefono, quindi non possiamo abbinare il pagamento automaticamente. Dopo aver pagato, inserisca qui sotto l'ID transazione indicato nell'SMS.",
      manualUnavailable:
        "L'abbinamento automatico al momento non è disponibile. Dopo aver pagato, inserisca qui sotto l'ID transazione indicato nell'SMS.",
      manualPayerClaim:
        "I pagamenti da questo numero richiedono l'ID transazione. Dopo aver pagato, inserisca qui sotto l'ID transazione indicato nell'SMS.",
      otherNumberToggle: "Paga da un altro numero?",
      payerLabel: "Numero da cui pagherà",
      payerHint: "Abbiniamo il pagamento a questo deposito quando l'importo è esatto.",
      noPhonePayerHint:
        "Il suo account non ha un numero di telefono. Inserisca il numero da cui pagherà per l'accredito automatico, oppure lasci vuoto il campo e usi l'ID transazione.",
      payerNote:
        "Invii esattamente {amount} dal numero {number}: i pagamenti da un altro numero vengono abbinati solo se l'importo è esatto. Altrimenti usi l'ID transazione.",
      paidManual: "Ho pagato: inserire l'ID transazione",
      copyAria: "Copia {label}",
      copiedAria: "Copiato: {label}",
      copyNumberLabel: "il numero esercente",
      copyCodeLabel: "il codice di pagamento",
      waitingTitle: "In attesa del suo pagamento…",
      waitingBody:
        "Tenga aperta questa pagina. Non appena ci arriva l'SMS dell'operatore, il saldo viene accreditato e la pagina si aggiorna.",
      slowHint:
        "Ci vuole un po'? Se ha pagato da un altro numero, inserisca qui sotto l'ID transazione indicato nell'SMS.",
      useTransactionId: "Inserire l'ID transazione",
      slowTitle: "Non abbiamo ancora ricevuto il suo pagamento",
      slowBody:
        "La sua richiesta resta aperta 24 ore e il pagamento viene accreditato automaticamente non appena ci arriva l'SMS dell'operatore. Ha pagato da un altro numero? Inserisca qui sotto l'ID transazione.",
      checkAgain: "Verifica di nuovo",
      closedTitle: "Questa richiesta di deposito non è più aperta",
      closedBody:
        "È scaduta o è stata sostituita da una richiesta più recente. Se ha già pagato, inserisca qui sotto l'ID transazione indicato nell'SMS.",
      startAgain: "Nuovo deposito",
      receivedTitle: "Pagamento ricevuto: +{amount}",
      receivedNoAmount: "Pagamento ricevuto",
      receivedBody: "Il suo saldo è stato aggiornato.",
      another: "Effettui un altro deposito",
      historyTitle: "Depositi recenti",
      historyEmptyTitle: "Ancora nessun deposito",
      historyEmptyBody: "I suoi depositi Mobile Money compaiono qui non appena vengono accreditati.",
      historyDeposit: "Deposito",
      errors: {
        method: "Scelga un operatore.",
        amount: "Inserisca un importo di almeno {min}.",
        payer_invalid: "Inserisca un numero di telefono valido da cui pagare.",
        frozen: "Il suo account è bloccato. Contatti l'assistenza.",
        rate_limited: "Troppi tentativi. Attenda e riprovi.",
        forbidden: "Non è autorizzato a eseguire questa operazione.",
        sign_in: "Effettui prima l'accesso.",
        generic: "Non è stato possibile preparare il deposito. Riprovi.",
        network: "Problema di rete. Controlli la connessione e riprovi.",
      },
    },
    claim: {
      title: "Ha pagato da un altro numero? Inserisca l'ID transazione",
      intro:
        "Se ha pagato da un numero diverso da quello del suo account, inserisca l'ID transazione indicato nell'SMS inviato dal suo operatore.",
      titleStep: "Inserisca l'ID transazione",
      introStep: "Dopo il pagamento, l'operatore le invia un SMS. Inserisca qui l'ID transazione che contiene.",
      label: "ID transazione",
      placeholder: "es. 12345678901",
      lookFor: "cerchi",
      submit: "Verifica il mio pagamento",
      submitting: "Verifica in corso…",
      timing:
        "Può inserirlo prima o dopo che il nostro sistema riceva l'SMS di pagamento. Se l'SMS non è ancora arrivato, il deposito verrà accreditato automaticamente non appena arriva.",
      creditedAmount: "{amount} aggiunti al suo saldo.",
      creditedNoAmount: "Pagamento trovato e aggiunto al suo saldo.",
      creditedHint: "Ora compare tra i suoi depositi recenti.",
      pending:
        "Non abbiamo ancora ricevuto questo pagamento. Lo accrediteremo automaticamente appena arriva; non deve fare altro.",
      review:
        "Abbiamo ricevuto questo pagamento. Dato il suo importo, il nostro team lo verifica prima di aggiungerlo al suo saldo. Non deve fare altro.",
      errors: {
        missing_id: "Inserisca l'ID transazione dell'SMS di pagamento.",
        bad_id: "Inserisca l'ID transazione esattamente come appare nell'SMS di pagamento.",
        rate_limited: "Troppi tentativi. Attenda e riprovi.",
        already_used: "Questa transazione è già stata utilizzata.",
        not_owner:
          "Questo pagamento è stato inviato da un numero di telefono registrato su un altro account. Solo quell'account può richiederlo.",
        frozen: "Il suo account è bloccato. Contatti l'assistenza.",
        forbidden: "Non è autorizzato a eseguire questa operazione.",
        sign_in: "Effettui prima l'accesso.",
        generic: "Non è stato possibile verificare questa transazione. Riprovi.",
        network: "Problema di rete. Controlli la connessione e riprovi.",
      },
    },
  },
};
