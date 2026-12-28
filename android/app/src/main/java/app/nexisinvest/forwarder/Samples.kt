package app.nexisinvest.forwarder

/**
 * Payment messages in the real MTN / Orange formats, with fake numbers, names and transaction
 * ids, used by the "Paste sample" buttons so the owner can test end to end without waiting for a
 * customer to pay. Both are Cameroon formats (set "Country of this SIM" to Cameroon). The Orange
 * sample pays 699000002, so it is only accepted when that is the Orange Money number in Admin >
 * Settings (or edit the pasted text to your merchant number).
 *
 * "Send test" posts them with `test: true`, so the server only reports what it would do and
 * records nothing. The server also never records these exact transaction ids (12345678901,
 * PP260101.1200.T00001; see src/app/api/sms/route.ts), so keep them in step if they change.
 *
 * They live in Kotlin rather than strings.xml because they contain `%` and apostrophes, which
 * the resource compiler treats as format directives and escapes.
 */
object Samples {

    const val ORANGE_SENDER = "OrangeMoney"

    const val ORANGE_MONEY =
        "Transfert de 699000001 PAYEUR TEST vers 699000002 MARCHAND TEST reussi. Details: " +
            "ID transaction: PP260101.1200.T00001, Montant Transaction: 500FCFA, Frais: 0 FCFA, " +
            "Commission: 0 FCFA, Montant Net: 500 FCFA, Nouveau Solde: 911.52 FCFA."

    const val MTN_SENDER = "MobileMoney"

    const val MTN_MOMO =
        "Vous avez recu 500 XAF de CLIENT TEST SARL (237699000003) sur votre compte " +
            "Mobile Money 2026-06-24 18:03:08. Message de l'expediteur:. Votre nouveau solde " +
            "est de 0 FCFA. Frais: 0 XAF. Transaction ID: 12345678901.Prix Cassés chez MoMo " +
            "pour tout le monde ! 0 F sur tes transferts et -25% sur tes retraits Hors Taxe. " +
            "Disponible sur la MoMo App et au *126#."
}
