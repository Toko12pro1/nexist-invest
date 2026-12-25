import type { Namespace } from "../dictionaries";

/**
 * Sign-in and sign-up wording.
 *
 * `auth.shell.*`     — the split-screen frame: logo link, footer, illustration side.
 * `auth.field.*`     — shared field labels and accessibility labels.
 * `auth.login.*`     — the sign-in page.
 * `auth.register.*`  — the sign-up page.
 * `auth.errors.*`    — validation and sign-in/sign-up failures. The Supabase error
 *                      text is matched in English (it comes from the server) and one
 *                      of these translated messages is shown to the user.
 * `auth.countries.*` — country names for the dial-code picker, keyed by ISO code.
 *                      The English name from `src/lib/phone.ts` is the fallback.
 *
 * Register formal throughout: French *vous*, German *Sie*, Spanish *usted*,
 * Italian *lei*. "FCFA", "Mobile Money" and "Nexis Invest" are never translated,
 * and the risk sentence is never softened.
 */
export const auth: Namespace = {
  en: {
    shell: {
      homeAria: "Nexis Invest home",
      footerRisk: "Investing involves risk. The value of a machine and its payouts are not guaranteed.",
      appPreview: "App preview",
      trustLine: "Deposits by Mobile Money · Every franc on your ledger · Fees shown before you confirm.",
      card: {
        payoutTitle: "Payout credited",
        payoutDetail: "Solar machine · cycle {cycle}",
        machineKind: "Solar",
        machineName: "Solar machine",
        invested: "Amount invested",
        perCycle: "Return per cycle",
        perCycleValue: "0.75% · 30 days",
        term: "Term",
        termValue: "Cycle {current} of {total}",
        progress: "Day {day} of {days} · next payout in {remaining} days",
      },
    },
    field: {
      countryCode: "Country code",
      showPassword: "Show password",
      hidePassword: "Hide password",
    },
    login: {
      title: "Sign in",
      subtitle: "Use the phone number and password you registered with.",
      passwordPlaceholder: "Your password",
      forgot: "Forgot password?",
      resetTitle: "Resetting a password",
      resetBody:
        "We can't send reset codes by SMS yet. Contact Nexis Invest support from the phone number on your account, and we'll confirm it's you before restoring access.",
      submit: "Sign in",
      submitting: "Signing in…",
      noAccount: "New to Nexis Invest?",
      visualHeadline: "Your machines, payouts and wallet, in one place on your phone.",
    },
    register: {
      title: "Create your account",
      subtitle: "It takes a few minutes. You'll sign in with your phone number.",
      fullNamePlaceholder: "As it appears on your ID",
      phoneHint: "You'll use this number to sign in.",
      passwordPlaceholder: "At least {min} characters",
      passwordHint: "At least {min} characters. Avoid your birth date or phone number.",
      promoPlaceholder: "Enter code",
      promoToggle: "I have a promo code",
      riskAccept: "I understand that investing involves risk and returns are not guaranteed.",
      submit: "Create account",
      submitting: "Creating your account…",
      haveAccount: "Already have an account?",
      visualHeadline: "Open your account with a phone number. Deposit by Mobile Money when you're ready.",
    },
    errors: {
      nameRequired: "Enter your full name.",
      phoneRequired: "Enter your phone number.",
      phoneInvalid: "This doesn't look like a valid phone number. Check the digits and the country code.",
      passwordRequired: "Enter your password.",
      passwordTooShort: "Use at least {min} characters.",
      riskRequired: "Please confirm you understand the risk before continuing.",
      invalidCredentials: "Wrong phone number or password.",
      signInBlocked: "Your account exists, but sign-in is blocked by a server setting. Please contact support.",
      signUpBlocked: "Your account was created, but sign-in is blocked by a server setting. Please contact support.",
      phoneTaken: "This phone number already has an account.",
    },
    countries: {
      CM: "Cameroon",
      CI: "Côte d'Ivoire",
      SN: "Senegal",
      BJ: "Benin",
      BF: "Burkina Faso",
      ML: "Mali",
      NE: "Niger",
      TG: "Togo",
      GW: "Guinea-Bissau",
      GA: "Gabon",
      CG: "Congo",
      TD: "Chad",
      CF: "Central African Republic",
      GQ: "Equatorial Guinea",
      NG: "Nigeria",
      GH: "Ghana",
      FR: "France",
    },
  },

  fr: {
    shell: {
      homeAria: "Nexis Invest — accueil",
      footerRisk:
        "Investir comporte des risques. La valeur d'une machine et ses versements ne sont pas garantis.",
      appPreview: "Aperçu de l'application",
      trustLine:
        "Dépôts par Mobile Money · Chaque franc inscrit dans votre registre · Frais affichés avant confirmation.",
      card: {
        payoutTitle: "Versement crédité",
        payoutDetail: "Machine solaire · cycle {cycle}",
        machineKind: "Solaire",
        machineName: "Machine solaire",
        invested: "Montant investi",
        perCycle: "Rendement par cycle",
        perCycleValue: "0,75 % · 30 jours",
        term: "Durée",
        termValue: "Cycle {current} sur {total}",
        progress: "Jour {day} sur {days} · prochain versement dans {remaining} jours",
      },
    },
    field: {
      countryCode: "Indicatif du pays",
      showPassword: "Afficher le mot de passe",
      hidePassword: "Masquer le mot de passe",
    },
    login: {
      title: "Connexion",
      subtitle: "Utilisez le numéro de téléphone et le mot de passe de votre inscription.",
      passwordPlaceholder: "Votre mot de passe",
      forgot: "Mot de passe oublié ?",
      resetTitle: "Réinitialiser un mot de passe",
      resetBody:
        "Nous ne pouvons pas encore envoyer de code par SMS. Contactez le service client Nexis Invest depuis le numéro de téléphone de votre compte : nous vérifierons votre identité avant de vous rendre l'accès.",
      submit: "Se connecter",
      submitting: "Connexion en cours…",
      noAccount: "Nouveau sur Nexis Invest ?",
      visualHeadline: "Vos machines, vos versements et votre portefeuille, réunis sur votre téléphone.",
    },
    register: {
      title: "Créer votre compte",
      subtitle: "Quelques minutes suffisent. Vous vous connecterez avec votre numéro de téléphone.",
      fullNamePlaceholder: "Tel qu'il figure sur votre pièce d'identité",
      phoneHint: "Ce numéro vous servira à vous connecter.",
      passwordPlaceholder: "Au moins {min} caractères",
      passwordHint: "Au moins {min} caractères. Évitez votre date de naissance ou votre numéro de téléphone.",
      promoPlaceholder: "Saisir le code",
      promoToggle: "J'ai un code promo",
      riskAccept:
        "Je comprends qu'investir comporte des risques et que les rendements ne sont pas garantis.",
      submit: "Créer le compte",
      submitting: "Création de votre compte…",
      haveAccount: "Vous avez déjà un compte ?",
      visualHeadline:
        "Ouvrez votre compte avec un numéro de téléphone. Déposez par Mobile Money quand vous le souhaitez.",
    },
    errors: {
      nameRequired: "Veuillez saisir votre nom complet.",
      phoneRequired: "Veuillez saisir votre numéro de téléphone.",
      phoneInvalid:
        "Ce numéro de téléphone ne semble pas valide. Vérifiez les chiffres et l'indicatif du pays.",
      passwordRequired: "Veuillez saisir votre mot de passe.",
      passwordTooShort: "Utilisez au moins {min} caractères.",
      riskRequired: "Veuillez confirmer que vous comprenez le risque avant de continuer.",
      invalidCredentials: "Numéro de téléphone ou mot de passe incorrect.",
      signInBlocked:
        "Votre compte existe, mais la connexion est bloquée par un réglage du serveur. Veuillez contacter le service client.",
      signUpBlocked:
        "Votre compte a été créé, mais la connexion est bloquée par un réglage du serveur. Veuillez contacter le service client.",
      phoneTaken: "Un compte existe déjà avec ce numéro de téléphone.",
    },
    countries: {
      CM: "Cameroun",
      CI: "Côte d'Ivoire",
      SN: "Sénégal",
      BJ: "Bénin",
      BF: "Burkina Faso",
      ML: "Mali",
      NE: "Niger",
      TG: "Togo",
      GW: "Guinée-Bissau",
      GA: "Gabon",
      CG: "Congo",
      TD: "Tchad",
      CF: "République centrafricaine",
      GQ: "Guinée équatoriale",
      NG: "Nigeria",
      GH: "Ghana",
      FR: "France",
    },
  },

  es: {
    shell: {
      homeAria: "Nexis Invest — inicio",
      footerRisk:
        "Invertir conlleva riesgos. El valor de una máquina y sus pagos no están garantizados.",
      appPreview: "Vista previa de la app",
      trustLine:
        "Depósitos por Mobile Money · Cada franco en su registro · Comisiones mostradas antes de confirmar.",
      card: {
        payoutTitle: "Pago abonado",
        payoutDetail: "Máquina solar · ciclo {cycle}",
        machineKind: "Solar",
        machineName: "Máquina solar",
        invested: "Importe invertido",
        perCycle: "Rendimiento por ciclo",
        perCycleValue: "0,75 % · 30 días",
        term: "Duración",
        termValue: "Ciclo {current} de {total}",
        progress: "Día {day} de {days} · próximo pago en {remaining} días",
      },
    },
    field: {
      countryCode: "Prefijo del país",
      showPassword: "Mostrar la contraseña",
      hidePassword: "Ocultar la contraseña",
    },
    login: {
      title: "Iniciar sesión",
      subtitle: "Utilice el número de teléfono y la contraseña con los que se registró.",
      passwordPlaceholder: "Su contraseña",
      forgot: "¿Olvidó su contraseña?",
      resetTitle: "Restablecer la contraseña",
      resetBody:
        "Todavía no podemos enviar códigos por SMS. Escriba a la atención al cliente de Nexis Invest desde el número de teléfono de su cuenta y confirmaremos su identidad antes de devolverle el acceso.",
      submit: "Iniciar sesión",
      submitting: "Iniciando sesión…",
      noAccount: "¿Es nuevo en Nexis Invest?",
      visualHeadline: "Sus máquinas, sus pagos y su cartera, reunidos en su teléfono.",
    },
    register: {
      title: "Cree su cuenta",
      subtitle: "Solo lleva unos minutos. Iniciará sesión con su número de teléfono.",
      fullNamePlaceholder: "Tal como aparece en su documento de identidad",
      phoneHint: "Usará este número para iniciar sesión.",
      passwordPlaceholder: "Al menos {min} caracteres",
      passwordHint: "Al menos {min} caracteres. Evite su fecha de nacimiento o su número de teléfono.",
      promoPlaceholder: "Introducir el código",
      promoToggle: "Tengo un código promocional",
      riskAccept: "Entiendo que invertir conlleva riesgos y que los rendimientos no están garantizados.",
      submit: "Crear la cuenta",
      submitting: "Creando su cuenta…",
      haveAccount: "¿Ya tiene una cuenta?",
      visualHeadline:
        "Abra su cuenta con un número de teléfono. Deposite por Mobile Money cuando lo desee.",
    },
    errors: {
      nameRequired: "Introduzca su nombre completo.",
      phoneRequired: "Introduzca su número de teléfono.",
      phoneInvalid:
        "Este número de teléfono no parece válido. Compruebe las cifras y el prefijo del país.",
      passwordRequired: "Introduzca su contraseña.",
      passwordTooShort: "Use al menos {min} caracteres.",
      riskRequired: "Confirme que entiende el riesgo antes de continuar.",
      invalidCredentials: "Número de teléfono o contraseña incorrectos.",
      signInBlocked:
        "Su cuenta existe, pero un ajuste del servidor bloquea el inicio de sesión. Póngase en contacto con la atención al cliente.",
      signUpBlocked:
        "Su cuenta se creó, pero un ajuste del servidor bloquea el inicio de sesión. Póngase en contacto con la atención al cliente.",
      phoneTaken: "Ya existe una cuenta con este número de teléfono.",
    },
    countries: {
      CM: "Camerún",
      CI: "Costa de Marfil",
      SN: "Senegal",
      BJ: "Benín",
      BF: "Burkina Faso",
      ML: "Malí",
      NE: "Níger",
      TG: "Togo",
      GW: "Guinea-Bisáu",
      GA: "Gabón",
      CG: "Congo",
      TD: "Chad",
      CF: "República Centroafricana",
      GQ: "Guinea Ecuatorial",
      NG: "Nigeria",
      GH: "Ghana",
      FR: "Francia",
    },
  },

  de: {
    shell: {
      homeAria: "Nexis Invest — Startseite",
      footerRisk:
        "Investitionen sind mit Risiken verbunden. Der Wert einer Maschine und ihre Auszahlungen sind nicht garantiert.",
      appPreview: "App-Vorschau",
      trustLine:
        "Einzahlungen per Mobile Money · Jeder Franc in Ihrem Kontobuch · Gebühren vor der Bestätigung sichtbar.",
      card: {
        payoutTitle: "Auszahlung gutgeschrieben",
        payoutDetail: "Solarmaschine · Zyklus {cycle}",
        machineKind: "Solar",
        machineName: "Solarmaschine",
        invested: "Investierter Betrag",
        perCycle: "Rendite pro Zyklus",
        perCycleValue: "0,75 % · 30 Tage",
        term: "Laufzeit",
        termValue: "Zyklus {current} von {total}",
        progress: "Tag {day} von {days} · nächste Auszahlung in {remaining} Tagen",
      },
    },
    field: {
      countryCode: "Ländervorwahl",
      showPassword: "Passwort anzeigen",
      hidePassword: "Passwort verbergen",
    },
    login: {
      title: "Anmelden",
      subtitle: "Verwenden Sie die Telefonnummer und das Passwort aus Ihrer Registrierung.",
      passwordPlaceholder: "Ihr Passwort",
      forgot: "Passwort vergessen?",
      resetTitle: "Passwort zurücksetzen",
      resetBody:
        "Wir können noch keine Codes per SMS versenden. Wenden Sie sich von der Telefonnummer Ihres Kontos aus an den Kundendienst von Nexis Invest. Wir bestätigen Ihre Identität, bevor wir den Zugang wiederherstellen.",
      submit: "Anmelden",
      submitting: "Anmeldung läuft…",
      noAccount: "Neu bei Nexis Invest?",
      visualHeadline: "Ihre Maschinen, Auszahlungen und Ihr Guthaben – alles auf Ihrem Telefon.",
    },
    register: {
      title: "Konto erstellen",
      subtitle: "Es dauert nur wenige Minuten. Sie melden sich mit Ihrer Telefonnummer an.",
      fullNamePlaceholder: "Wie in Ihrem Ausweis angegeben",
      phoneHint: "Mit dieser Nummer melden Sie sich an.",
      passwordPlaceholder: "Mindestens {min} Zeichen",
      passwordHint: "Mindestens {min} Zeichen. Vermeiden Sie Ihr Geburtsdatum und Ihre Telefonnummer.",
      promoPlaceholder: "Code eingeben",
      promoToggle: "Ich habe einen Aktionscode",
      riskAccept:
        "Ich verstehe, dass Investitionen mit Risiken verbunden sind und Renditen nicht garantiert werden.",
      submit: "Konto erstellen",
      submitting: "Ihr Konto wird erstellt…",
      haveAccount: "Sie haben bereits ein Konto?",
      visualHeadline:
        "Eröffnen Sie Ihr Konto mit einer Telefonnummer. Zahlen Sie per Mobile Money ein, wenn Sie so weit sind.",
    },
    errors: {
      nameRequired: "Bitte geben Sie Ihren vollständigen Namen ein.",
      phoneRequired: "Bitte geben Sie Ihre Telefonnummer ein.",
      phoneInvalid:
        "Diese Telefonnummer scheint nicht gültig zu sein. Bitte prüfen Sie die Ziffern und die Ländervorwahl.",
      passwordRequired: "Bitte geben Sie Ihr Passwort ein.",
      passwordTooShort: "Verwenden Sie mindestens {min} Zeichen.",
      riskRequired: "Bitte bestätigen Sie, dass Sie das Risiko verstehen, bevor Sie fortfahren.",
      invalidCredentials: "Telefonnummer oder Passwort ist falsch.",
      signInBlocked:
        "Ihr Konto besteht, aber die Anmeldung wird durch eine Servereinstellung blockiert. Bitte wenden Sie sich an den Kundendienst.",
      signUpBlocked:
        "Ihr Konto wurde erstellt, aber die Anmeldung wird durch eine Servereinstellung blockiert. Bitte wenden Sie sich an den Kundendienst.",
      phoneTaken: "Für diese Telefonnummer besteht bereits ein Konto.",
    },
    countries: {
      CM: "Kamerun",
      CI: "Côte d'Ivoire",
      SN: "Senegal",
      BJ: "Benin",
      BF: "Burkina Faso",
      ML: "Mali",
      NE: "Niger",
      TG: "Togo",
      GW: "Guinea-Bissau",
      GA: "Gabun",
      CG: "Kongo",
      TD: "Tschad",
      CF: "Zentralafrikanische Republik",
      GQ: "Äquatorialguinea",
      NG: "Nigeria",
      GH: "Ghana",
      FR: "Frankreich",
    },
  },

  it: {
    shell: {
      homeAria: "Nexis Invest — pagina iniziale",
      footerRisk:
        "Investire comporta dei rischi. Il valore di una macchina e i suoi pagamenti non sono garantiti.",
      appPreview: "Anteprima dell'app",
      trustLine:
        "Depositi con Mobile Money · Ogni franco nel suo registro movimenti · Commissioni indicate prima della conferma.",
      card: {
        payoutTitle: "Pagamento accreditato",
        payoutDetail: "Macchina solare · ciclo {cycle}",
        machineKind: "Solare",
        machineName: "Macchina solare",
        invested: "Importo investito",
        perCycle: "Rendimento per ciclo",
        perCycleValue: "0,75% · 30 giorni",
        term: "Durata",
        termValue: "Ciclo {current} di {total}",
        progress: "Giorno {day} di {days} · prossimo pagamento tra {remaining} giorni",
      },
    },
    field: {
      countryCode: "Prefisso internazionale",
      showPassword: "Mostra la password",
      hidePassword: "Nascondi la password",
    },
    login: {
      title: "Accesso",
      subtitle: "Utilizzi il numero di telefono e la password con cui si è registrato.",
      passwordPlaceholder: "La sua password",
      forgot: "Password dimenticata?",
      resetTitle: "Reimpostare la password",
      resetBody:
        "Non possiamo ancora inviare codici via SMS. Contatti l'assistenza Nexis Invest dal numero di telefono del suo account: verificheremo la sua identità prima di ripristinare l'accesso.",
      submit: "Accedi",
      submitting: "Accesso in corso…",
      noAccount: "È la prima volta su Nexis Invest?",
      visualHeadline: "Le sue macchine, i pagamenti e il portafoglio, riuniti sul suo telefono.",
    },
    register: {
      title: "Crei il suo account",
      subtitle: "Bastano pochi minuti. Accederà con il suo numero di telefono.",
      fullNamePlaceholder: "Come appare sul suo documento d'identità",
      phoneHint: "Userà questo numero per accedere.",
      passwordPlaceholder: "Almeno {min} caratteri",
      passwordHint: "Almeno {min} caratteri. Eviti la sua data di nascita e il suo numero di telefono.",
      promoPlaceholder: "Inserisca il codice",
      promoToggle: "Ho un codice promozionale",
      riskAccept: "Comprendo che investire comporta dei rischi e che i rendimenti non sono garantiti.",
      submit: "Crea l'account",
      submitting: "Creazione del suo account…",
      haveAccount: "Ha già un account?",
      visualHeadline:
        "Apra il suo conto con un numero di telefono. Depositi con Mobile Money quando preferisce.",
    },
    errors: {
      nameRequired: "Inserisca il suo nome completo.",
      phoneRequired: "Inserisca il suo numero di telefono.",
      phoneInvalid:
        "Questo numero di telefono non sembra valido. Controlli le cifre e il prefisso internazionale.",
      passwordRequired: "Inserisca la sua password.",
      passwordTooShort: "Usi almeno {min} caratteri.",
      riskRequired: "Confermi di aver compreso il rischio prima di continuare.",
      invalidCredentials: "Numero di telefono o password non corretti.",
      signInBlocked:
        "Il suo account esiste, ma l'accesso è bloccato da un'impostazione del server. Contatti l'assistenza.",
      signUpBlocked:
        "Il suo account è stato creato, ma l'accesso è bloccato da un'impostazione del server. Contatti l'assistenza.",
      phoneTaken: "Esiste già un account con questo numero di telefono.",
    },
    countries: {
      CM: "Camerun",
      CI: "Costa d'Avorio",
      SN: "Senegal",
      BJ: "Benin",
      BF: "Burkina Faso",
      ML: "Mali",
      NE: "Niger",
      TG: "Togo",
      GW: "Guinea-Bissau",
      GA: "Gabon",
      CG: "Congo",
      TD: "Ciad",
      CF: "Repubblica Centrafricana",
      GQ: "Guinea Equatoriale",
      NG: "Nigeria",
      GH: "Ghana",
      FR: "Francia",
    },
  },
};
