// Venue registry. Rule for "active": trades settle in a program on Solana mainnet and the venue is live.
export const VENUES = [
  { id: "jupiter", name: "Jupiter Perps", kind: "Onchain pool", status: "active", program: "PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu", order: 1, note: "Volume covers SOL, BTC, ETH markets. Jupiter charges hourly borrow fees, not funding." },
  { id: "gmtrade", name: "GM Trade", kind: "Onchain pool (GMX V2)", status: "active", program: "Gmso1uvJnLbawvw7yezdfCDcPydwW2s2iqG3w6MDucLo", order: 2, note: "Runs incentive campaigns; days with volume >= 3x the 7-day median are flagged." },
  { id: "phoenix", name: "Phoenix", kind: "Onchain order book", status: "active", order: 3, note: "Solflare Perps runs on Phoenix and is not counted separately." },
  { id: "imperial", name: "Imperial", kind: "Hybrid (prop-AMM RFQ, Solana settlement)", status: "active", program: "ARmavNtb6xs7SpH3geahw434fwTrVw5BSvJf36CAbWKB", order: 4, note: "Only Imperial's own fills (Armada book) count; volume it routes to other venues is excluded." },
  { id: "fermi", name: "Fermi Trade", kind: "Onchain order book", status: "active", program: "FRMiX94PWHbndvySq8xyRx185GvPeggUeKaLmZgVdd4", order: 5, note: "Small venue; trader count shown next to volume. Open interest not published." },
  { id: "flashtrade", name: "FlashTrade", kind: "Onchain pool", status: "closed", closedAt: "Aug 2026", order: 10, note: "Closed August 2026. Last fees recorded by DefiLlama: 2026-09-02. Lifetime fees: $15.3M." },
  { id: "adrena", name: "Adrena", kind: "Onchain pool", status: "closed", closedAt: "Aug 2026", order: 11, note: "Closed August 2026. Last fees recorded by DefiLlama: 2026-08-25. Lifetime fees: $10.7M." },
  { id: "drift", name: "Drift (pre-hack)", kind: "Onchain order book + AMM", status: "closed", closedAt: "Apr 2026", order: 12, note: "Original Drift v2, before the hack. Last fees recorded by DefiLlama: 2026-04-01. Lifetime fees: $41.1M." },
];
