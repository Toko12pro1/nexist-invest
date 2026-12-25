"use client";

import LegalDocument, { type LegalSection } from "../_components/LegalDocument";

// Written from what the code actually does: buy_machine, process_payouts
// (capital returned with the last cycle), request_withdrawal / withdrawal_rules,
// and the responsible-gambling rules of 0005. Update this page when they change.
const SECTIONS: LegalSection[] = [
  { id: "operator", blocks: ["p1", "@identity", "p2"] },
  { id: "machines", blocks: ["p1", "p2", "p3"] },
  { id: "capital", blocks: ["p1", ["l1", "l2", "l3", "l4", "l5"]] },
  { id: "noGuarantee", blocks: [["l1", "l2", "l3", "l4"], "p1"] },
  { id: "liquidity", blocks: ["p1", "p2"] },
  { id: "fees", blocks: ["p1", "p2", "p3"] },
  { id: "withdrawals", blocks: ["p1", ["l1", "l2", "l3", "l4", "l5", "l6"], "p2"] },
  { id: "games", blocks: ["p1", "p2", "p3", "@limits"] },
  { id: "advice", blocks: ["p1"] },
  { id: "law", blocks: ["p1", "@support"] },
];

export default function RisksPage() {
  return (
    <LegalDocument
      doc="risks"
      sections={SECTIONS}
      callout={{ titleKey: "legal.risks.calloutTitle", bodyKey: "legal.risks.calloutBody" }}
    />
  );
}
