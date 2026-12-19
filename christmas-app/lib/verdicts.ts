export type VerdictTag = "ALL" | "BLACK + RED" | "STREET" | "FORMAL";

export interface Verdict {
  id: string;
  score: string;
  status: string;
  line: string;
  note: string;
  tag: Exclude<VerdictTag, "ALL">;
}

export const VERDICTS: Verdict[] = [
  {
    id: "v-01",
    score: "9.4",
    status: "APPROVED",
    line: "Red looks intentional, not loud. Don’t ruin it with messy shoes.",
    note: "HIGH CONTRAST // ZERO TRY-HARD",
    tag: "BLACK + RED",
  },
  {
    id: "v-02",
    score: "8.9",
    status: "CLEAN",
    line: "Main character energy, just quiet enough to make people stare twice.",
    note: "PROPORTION CHECK: PASSED",
    tag: "BLACK + RED",
  },
  {
    id: "v-03",
    score: "9.1",
    status: "LOCKED IN",
    line: "The kind of fit that gets compliments from strangers and silence from haters.",
    note: "PALETTE: OBSIDIAN / CRIMSON",
    tag: "BLACK + RED",
  },
  {
    id: "v-04",
    score: "7.8",
    status: "BORDERLINE",
    line: "Solid base, but one flashy accessory away from doing too much.",
    note: "EDITING REQUIRED: REMOVE ONE ITEM",
    tag: "STREET",
  },
  {
    id: "v-05",
    score: "8.6",
    status: "VALID",
    line: "Looks like you know the address and you’re definitely arriving late.",
    note: "PRESENCE: UNBOTHERED",
    tag: "STREET",
  },
  {
    id: "v-06",
    score: "9.6",
    status: "ELITE",
    line: "Tailoring is carrying. Nobody is asking what brand it is.",
    note: "SILHOUETTE: SHARP",
    tag: "FORMAL",
  },
  {
    id: "v-07",
    score: "8.3",
    status: "DANGEROUS",
    line: "Dressed like you’re either closing a deal or starting a rumor.",
    note: "VIBE: CHRISTMAS AFTER-HOURS",
    tag: "FORMAL",
  },
  {
    id: "v-08",
    score: "9.0",
    status: "EFFORTLESS",
    line: "No logos screaming for help. The fit speaks at normal volume.",
    note: "TASTE LEVEL: CONFIRMED",
    tag: "BLACK + RED",
  },
  {
    id: "v-09",
    score: "8.1",
    status: "WATCH LIST",
    line: "Almost too clean for the function you’re actually going to.",
    note: "WARNING: OVERDRESSED",
    tag: "FORMAL",
  },
  {
    id: "v-10",
    score: "8.7",
    status: "VERIFIED",
    line: "Simple colors, loud confidence. That’s usually how it’s done.",
    note: "ARCHIVE // DEC 2026",
    tag: "STREET",
  },
];