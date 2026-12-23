type Props = {
  isShown: boolean;
  /** On a phone it sits on top of a sticky main button, so it is always in view. */
  sticky?: boolean;
};

/** Says that a form that stays open was saved. Always there, so that it is read out. */
export function SavedNote({ isShown, sticky = false }: Props) {
  const place = sticky
    ? 'docked:fixed docked:inset-x-0 docked:bottom-[72px] docked:z-10 docked:mb-0 docked:border-t docked:border-line docked:bg-tint docked:py-2'
    : '';
  return (
    <p
      role="status"
      className={`text-center font-semibold text-accent empty:hidden ${place}`}
    >
      {isShown && 'Saved.'}
    </p>
  );
}
