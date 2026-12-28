import { useState } from 'react';
import { useWatch } from 'react-hook-form';
import { isLongEnough, PASSWORDS_DIFFER } from '@/utils/passwords';

/**
 * What can be said about a new password while it is typed, for a form with the
 * fields `password` and `passwordConfirm`.
 *
 *   isLongEnough
 *   compare       call it when somebody leaves the second field, or sends the
 *                 form. While they are typing, the two are always different
 *   getError      (error) => what is wrong with the second field. `error` is
 *                 what the form says about it. That they differ is said from
 *                 `compare` until they are the same, whichever field is changed
 *   holdFocus     for onMouseDown of the button: pressing it doesn't leave the
 *                 second field. What `compare` says would come at that moment,
 *                 and move the button away from the click
 */
export function useNewPassword(control) {
  const [password, confirm] = useWatch({ control, name: ['password', 'passwordConfirm'] });
  const [isDifferent, setIsDifferent] = useState(false);
  if (isDifferent && password === confirm) setIsDifferent(false);

  return {
    isLongEnough: isLongEnough(password),
    compare: () => setIsDifferent(confirm !== '' && password !== confirm),
    getError: (error) => {
      if (isDifferent) return PASSWORDS_DIFFER;
      return error === PASSWORDS_DIFFER ? undefined : error;
    },
    holdFocus: (event) => event.preventDefault(),
  };
}
