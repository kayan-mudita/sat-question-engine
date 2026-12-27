export const reasons = {
  concept: ["I didn't know the rule", "Explain the rule aloud, then try another example without notes."],
  reading: ["I misread the question", "Restate what the question asks before you look at the choices."],
  computation: ["I made a calculation slip", "Check signs and substitute your answer back into the question."],
  timing: ["I ran out of time", "On your next drill, flag a slow question and return after the easier ones."],
  guessing: ["I guessed", "Explain why each alternative fails before choosing an answer."],
} as const;
export type Reason = keyof typeof reasons;
