import { TIE, type AnswerFacts, type Kind, type Participant, type Summary } from './comparison';
import { average } from './format';

export interface Score extends Participant {
  key: string;
  /** Complete answers in comparisons the user has decided. */
  disputes: number;
  wins: number;
  ties: number;
  /** In how many of the comparisons that had a judge it was the one chosen. */
  judged: number;
  judgeWins: number;
  /** Whether decided or not. */
  failures: number;
  /** Averages of the complete answers. null when nothing tells. */
  took: number | null;
  output: number | null;
  costUsd: number | null;
}

interface Options {
  /** null for all. */
  kind: Kind | null;
  /** All the efforts of a model as one. */
  joinEfforts: boolean;
}

/** The name is part of it: the same id can come to mean a newer model. */
const keyOf = ({ provider, model, modelName, effort }: Participant, joinEfforts: boolean) => JSON.stringify([provider, model, modelName, joinEfforts ? null : effort]);
const mean = (values: (number | null | undefined)[]) => {
  const known = values.filter((value) => typeof value === 'number');
  return known.length ? average(known) : null;
};

/** Counted from the history each time, so there is no second number to disagree with it. The best come first. */
export function scoreboard(history: Summary[], { kind, joinEfforts }: Options): Score[] {
  const scores = new Map<string, Score>();
  const complete = new Map<string, AnswerFacts[]>();
  const chosen = history.filter((summary) => kind === null || summary.kind === kind);
  for (const { answers, winner, judged } of chosen) {
    const done = answers.filter(({ status }) => status === 'done');
    // A model alone with itself has nobody to win from.
    const disputed = new Set(done.map((answer) => keyOf(answer, joinEfforts))).size > 1;
    const seen = new Set<string>();
    for (const answer of answers) {
      const key = keyOf(answer, joinEfforts);
      const { provider, model, modelName, effort } = answer;
      const score = scores.get(key) ?? { key, provider, model, modelName, effort: joinEfforts ? null : effort, disputes: 0, wins: 0, ties: 0, judged: 0, judgeWins: 0, failures: 0, took: null, output: null, costUsd: null };
      scores.set(key, score);
      if (answer.status === 'failed') score.failures += 1;
      if (answer.status !== 'done') continue;
      complete.set(key, [...(complete.get(key) ?? []), answer]);
      if (!disputed || seen.has(key)) continue;
      // Two efforts of one model, taken as one, are in the same dispute once.
      seen.add(key);
      const won = (id: string | null) => done.some((other) => other.id === id && keyOf(other, joinEfforts) === key);
      if (winner !== null) {
        score.disputes += 1;
        if (winner === TIE) score.ties += 1;
        else if (won(winner)) score.wins += 1;
      }
      if (judged !== undefined) {
        score.judged += 1;
        if (won(judged)) score.judgeWins += 1;
      }
    }
  }
  for (const [key, answers] of complete) {
    Object.assign(scores.get(key)!, { took: mean(answers.map(({ took }) => took)), output: mean(answers.map(({ spent }) => spent?.output)), costUsd: mean(answers.map(({ spent }) => spent?.costUsd)) });
  }
  const rate = ({ wins, disputes }: Score) => (disputes ? wins / disputes : -1);
  return [...scores.values()].sort((a, b) => rate(b) - rate(a) || b.wins - a.wins || b.disputes - a.disputes || a.modelName.localeCompare(b.modelName));
}
