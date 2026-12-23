import type { ActionState } from '@/auth/action';
import { TextButton } from './button';

/**
 * Why the form was not saved, for problems that belong to no field. Put it just above
 * the submit button. It hides itself while a field shows its own error (globals.css).
 */
export function FormError({ state }: { state: ActionState }) {
  if (state.ok || !state.message) return null;
  return (
    <div
      role="alert"
      data-form-error
      className="rounded-lg border border-danger bg-danger-tint px-3.5 py-2.5 text-danger"
    >
      {state.message}
      {state.isOutdated && (
        <div>
          <TextButton onClick={() => window.location.reload()}>
            Reload the page
          </TextButton>
        </div>
      )}
    </div>
  );
}
