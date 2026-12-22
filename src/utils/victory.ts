// A one-shot event avoids replaying celebrations on navigation or reload.
const victories = new EventTarget();

export function announceVictory() {
  victories.dispatchEvent(new Event('victory'));
}

export function onVictory(listener: () => void) {
  victories.addEventListener('victory', listener);
  return () => victories.removeEventListener('victory', listener);
}
