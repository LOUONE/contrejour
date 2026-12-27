import { useEffect } from 'react';

const TEXT_FIELD =
  'input:not([type="radio"], [type="file"]), textarea, select, [contenteditable="true"]';

/** The key L does the same as the light button, when the button is on the screen. */
export function useLightKey(toggle: () => void, isOn: boolean): void {
  useEffect(() => {
    if (!isOn) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'l' || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest(TEXT_FIELD)) return;
      toggle();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggle, isOn]);
}
