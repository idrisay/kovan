import { useEffect, useState } from 'react';
import { isMac } from './platform';

/**
 * Above any field that takes a key or password, when the OS can't encrypt it:
 * Kovan then keeps it in memory only, and says so before it is typed.
 */
export function SecretsNote() {
  const [persist, setPersist] = useState(true);
  useEffect(() => { void window.kovan.secretsPersist().then(setPersist); }, []);
  if (persist) return null;
  return (
    <p className="settings-note warn">
      {isMac
        ? 'Kovan can\'t use the Keychain right now, so keys and passwords you enter here last until you quit Kovan. To save them, allow Kovan in the Keychain, then reopen it.'
        : 'Kovan found no keyring to encrypt with, so keys and passwords you enter here last until you quit Kovan. To save them, set up GNOME Keyring or KWallet, then reopen it.'}
    </p>
  );
}
