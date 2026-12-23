import type { Prompt } from '@/ui/tutorial/model';

/** What a lesson wants on screen. `step` and `steps` drive the progress dots. */
export type Show = (prompt: Prompt | null) => void;

/** Builds prompts for one lesson whose steps are listed in order. */
export function promptBuilder<Step extends string>(steps: readonly Step[]) {
  return (step: Step, prompt: Pick<Prompt, 'line'> & Partial<Prompt>): Prompt => ({
    note: null,
    tone: 'neutral',
    control: null,
    now: false,
    step: steps.indexOf(step),
    steps: steps.length,
    ...prompt,
  });
}
