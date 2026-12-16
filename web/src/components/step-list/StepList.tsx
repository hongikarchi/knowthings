import '../../lib/ui/topics/ai.css';
import { uiIcon } from '../../lib/ui/react';

export interface StepListProps {
  label: string;
  steps: { id: string; label: string }[];
  /** The step that is running; the ones before it are done. */
  current: string;
}

/** The steps of a piece of work, the running one marked: the design system's agent steps. */
export function StepList({ label, steps, current }: StepListProps) {
  const at = steps.findIndex((s) => s.id === current);
  return (
    <div className="ui-agent-steps">
      <ol aria-label={label}>
        {steps.map((s, i) => {
          const state = i < at ? 'done' : i === at ? 'running' : 'pending';
          return (
            <li key={s.id} data-step={state} aria-current={i === at ? 'step' : undefined}>
              <span className="ui-agent-steps__mark">
                {state === 'running' ? <i /> : uiIcon(state === 'done' ? 'check' : 'circle')}
              </span>
              <span>{s.label}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
