"use client";

import LegalDocument, { type LegalSection } from "../_components/LegalDocument";

// Written from what the code actually stores: profiles, wallets, ledger_entries,
// deposits, withdrawals, sms_* tables, casino_rounds, the locale in localStorage
// and the auth session cookies. Update this page when that changes.
const SECTIONS: LegalSection[] = [
  { id: "controller", blocks: ["p1", "@identity", "p2"] },
  { id: "collected", blocks: ["p1", ["l1", "l2", "l3", "l4", "l5", "l6", "l7", "l8", "l9"], "p2"] },
  { id: "purposes", blocks: ["p1", ["l1", "l2", "l3", "l4", "l5", "l6", "l7"], "p2"] },
  { id: "sharing", blocks: ["p1", ["l1", "l2", "l3"], "p2", "p3"] },
  { id: "retention", blocks: [["l1", "l2", "l3", "l4"]] },
  { id: "security", blocks: ["p1", ["l1", "l2", "l3", "l4", "l5"], "p2"] },
  { id: "rights", blocks: ["p1", ["l1", "l2", "l3", "l4"], "p2", "@support", "p3"] },
  { id: "minors", blocks: ["p1"] },
  { id: "changes", blocks: ["p1"] },
  { id: "law", blocks: ["p1"] },
];

export default function PrivacyPage() {
  return <LegalDocument doc="privacy" sections={SECTIONS} />;
}
