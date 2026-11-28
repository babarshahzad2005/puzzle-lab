// One native modal at a time: background input is inert and focus stays inside.
let returnFocus = null;
export const hasDialog = () => Boolean(document.querySelector('dialog[open]'));

export function closeDialog(dialog) {
  if (!dialog?.open) return;
  dialog.close();
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
  returnFocus = null;
}

export function openDialog(dialog) {
  if (dialog.open) return;
  const previous = document.querySelector('dialog[open]');
  const origin = returnFocus || document.activeElement;
  if (previous) closeDialog(previous);
  returnFocus = origin;
  document.dispatchEvent(new CustomEvent('ui:modal-open'));
  dialog.showModal();
  (dialog.querySelector('input, [autofocus], button:not(:disabled)') || dialog).focus({ preventScroll: true });
}

export function initDialogs() {
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(dialog); });
    dialog.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => closeDialog(dialog)));
    dialog.addEventListener('click', event => {
      const rect = dialog.getBoundingClientRect();
      if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) closeDialog(dialog);
    });
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); closeDialog(dialog); }
      if (event.key !== 'Tab') return;
      const items = [...dialog.querySelectorAll('button:not(:disabled), input, [tabindex="0"]')].filter(el => el.getClientRects().length);
      const first = items[0], last = items.at(-1);
      if (!first) { event.preventDefault(); return; }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
  }
  for (const [button, dialog] of [['open-help', 'help-dialog']]) {
    document.getElementById(button).addEventListener('click', () => openDialog(document.getElementById(dialog)));
  }
}
