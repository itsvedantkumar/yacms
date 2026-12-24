import type { ActionState } from '@/auth/action';
import { TextButton } from './button';
import { Icon } from './icon';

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
      className="flex gap-2.5 rounded-md border border-danger bg-danger-tint px-3 py-2 text-danger"
    >
      <span className="py-0.5">
        <Icon name="warning" />
      </span>
      <div className="min-w-0 flex-1">
        {state.message}
        {state.isOutdated && (
          <div>
            <TextButton onClick={() => window.location.reload()}>
              Reload the page
            </TextButton>
          </div>
        )}
      </div>
    </div>
  );
}
