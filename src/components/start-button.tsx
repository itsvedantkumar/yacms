import { mainJob, mayOpen, START_LABELS, type StartHref } from '@/app/(app)/nav';
import type { Actor } from '@/auth/permissions';
import { LinkButton } from './button';

/**
 * In the title row of a screen: opens an empty form for the next person. Not there for
 * whoever may not open it. Alt+N presses the main one from every screen (`AppHeader`).
 */
export function StartButton({
  actor,
  href,
  isMain = false,
}: {
  actor: Actor;
  href: StartHref;
  /** The blue one, if the screen has none of its own. */
  isMain?: boolean;
}) {
  if (!mayOpen(actor, href)) return null;
  const hasShortcut = mainJob(actor)?.href === href;
  return (
    <LinkButton
      href={href}
      variant={isMain ? 'primary' : 'secondary'}
      icon={href === '/patients/new' ? 'register' : 'add'}
      title={hasShortcut ? 'Alt+N' : undefined}
      aria-keyshortcuts={hasShortcut ? 'Alt+N' : undefined}
    >
      {START_LABELS[href]}
    </LinkButton>
  );
}
