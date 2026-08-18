export interface BuildingCandidate {
  id: string;
  name: string;
  aliases: string[];
  distanceMeters?: number;
}

export interface Mark {
  /** Neutral label. Never phrase it so the question can leak the answer. */
  label: string;
  /** Whether this detail is visible in the front photo. */
  visible: boolean;
}

export interface SightingDescription {
  category: string;
  color: string;
  brand: string | null;
  description: string;
  /** Distinguishing details, visible or not. */
  marks: Mark[];
  /** Regions baked out of the displayed image for weak-tier items. */
  redactions: string[];
  /**
   * Facts only the true owner should know. Drawn from the hidden-side photo
   * when there is one, otherwise from the redacted regions — so whatever was
   * hidden is exactly what can be asked (DESIGN 11.2).
   */
  answerKey: { fact: string; detail: string }[];
  buildingId: string | null;
  floor: string | null;
  landmark: string | null;
  confidence: number;
  source: 'vision' | 'gps' | 'mock';
}

export interface ParsedReport {
  category: string | null;
  color: string | null;
  brand: string | null;
  marks: string[];
  buildingIds: string[];
  lastSeenText: string | null;
  lostAfter: string | null;
  lostBefore: string | null;
  searchText: string;
}

export interface RankedCandidate {
  sightingId: string;
  itemId: string;
  score: number;
  reason: string;
}

export interface Question {
  id: string;
  prompt: string;
  /**
   * The first question is a deliberate low-entropy screener: it filters people
   * looking at the wrong item and gives an honest owner confidence to
   * continue. It never decides the claim (DESIGN 12.2).
   */
  screener: boolean;
}

export interface GradeResult {
  passed: boolean;
  /** Operator-only. Never rendered to the claimant (DESIGN 19.4). */
  note: string;
}

export interface AI {
  embed(text: string): Promise<number[]>;
  describeSighting(input: {
    photoUrl: string;
    hiddenPhotoUrl?: string | null;
    candidates: BuildingCandidate[];
    hint?: string;
  }): Promise<SightingDescription>;
  parseLostReport(input: {
    raw: string;
    photoUrl?: string | null;
    buildings: BuildingCandidate[];
  }): Promise<ParsedReport>;
  rerank(input: {
    report: ParsedReport;
    candidates: { sightingId: string; itemId: string; text: string; disposition: string }[];
  }): Promise<RankedCandidate[]>;
  generateQuestions(input: {
    answerKey: { fact: string; detail: string }[];
    category: string;
    color: string;
  }): Promise<Question[]>;
  grade(input: {
    questions: Question[];
    answers: Record<string, string>;
    answerKey: { fact: string; detail: string }[];
  }): Promise<GradeResult>;
}
