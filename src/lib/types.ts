export const MODES = ['redraft', 'dynasty', 'superflex'] as const;
export type Mode = typeof MODES[number];
export type Position = 'QB' | 'RB' | 'WR' | 'TE';
export interface Player {
  id: string; name: string; position: Position; team: string; age?: number;
  imageUrl?: string; sleeperId?: string; redraftValue?: number; dynastyValue?: number;
  superflexValue?: number; positionalRank?: number; overallRank?: number;
  injuryStatus?: string; active?: boolean; valuationSource: string; lastUpdated: string;
}
export type PublicPlayer = Pick<Player, 'id' | 'name' | 'position' | 'team' | 'age' | 'imageUrl' | 'injuryStatus'>;
export interface Snapshot { id: string; source: string; importedAt: string; asOf: string; demo: boolean; players: Player[] }
export type QuestionKind = 'match' | 'package' | 'decision' | 'compare' | 'rank' | 'missing' | 'auction' | 'consensus';
export interface Question {
  id: string; kind: QuestionKind; title: string; subtitle: string;
  targetIds: string[]; givenIds: string[]; optionIds: string[]; slots: number;
  budget?: number; difficulty: 'Warm-up' | 'In orbit' | 'Deep space';
  consensus?: { side: 'accept' | 'decline'; votes: number; accept: number };
}
export interface Settings { errorDecay: number; distanceMultiplier: number; packageFactor: number; clearTradeThreshold: number }
export const DEFAULT_SETTINGS: Settings = { errorDecay: 4, distanceMultiplier: 12, packageFactor: 0.9, clearTradeThreshold: 0.12 };
export interface Challenge { id: string; date: string; mode: Mode; snapshotId: string; questions: Question[]; settings: Settings; practice: boolean }
export interface AnswerInput { playerIds?: string[]; choice?: 'accept' | 'decline'; timeout?: boolean }
export interface Evaluation {
  score: number; distance: number; error: number | null; correct: boolean; timedOut: boolean;
  message: string; explanation: string; targetValue: number; submittedValue: number;
  values: { id: string; value: number }[]; preferred?: string; correctOrder?: string[];
  community?: { accept: number; decline: number; total: number };
}
export interface SavedAnswer { index: number; input: AnswerInput; evaluation: Evaluation; answeredAt: string }
export interface SessionView {
  id: string; challenge: Challenge; players: PublicPlayer[]; status: 'playing' | 'reveal' | 'complete';
  index: number; deadline: number; serverNow: number; answers: SavedAnswer[];
  source: { name: string; asOf: string; demo: boolean }; streak: number; personalBest: number;
}
export interface HistoryEntry { id: string; date: string; mode: Mode; score: number; distance: number; practice: boolean }
export interface Statistics {
  games: number; average: number; best: number; streak: number; longestStreak: number;
  byType: { kind: QuestionKind; average: number; count: number }[];
  byPosition: { position: Position; average: number; count: number }[];
  history: HistoryEntry[];
}
