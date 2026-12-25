/** Values shared by the /markets server fetchers and its client components (no fetch code here). */

/** Fixed parity of the franc CFA (XAF and XOF alike): 1 EUR = 655.957 FCFA. */
export const FCFA_PER_EUR = 655.957;

/** Public pages users can open to check each figure at its source. */
export const SOURCE_URLS = {
  coingecko: "https://www.coingecko.com/fr/pi%C3%A8ces/bitcoin",
  brvm: "https://www.brvm.org/fr/indices",
  bvmac: "https://www.bvm-ac.org/",
} as const;

export type NewsSector = "solar" | "bitcoin" | "agriculture" | "realEstate";

export const NEWS_SECTORS: NewsSector[] = ["solar", "bitcoin", "agriculture", "realEstate"];
