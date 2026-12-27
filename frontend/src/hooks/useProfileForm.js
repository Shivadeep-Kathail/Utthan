import { useCallback, useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod/v4';
import { zodResolver } from '@hookform/resolvers/zod';
import * as authApi from '@/api/auth.api';
import { useAuth } from '@/context/AuthContext';
import { useSending } from '@/hooks/useSending';

// Ten digits, written with or without spaces, dashes and the code of India
const PHONE = /^(?:\+?91|0)?([1-9]\d{9})$/;

const profileSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100, 'Name is too long'),
  phone: z
    .string()
    .transform((v) => v.replace(/[\s().-]/g, ''))
    .refine((v) => v === '' || PHONE.test(v), 'Enter a 10-digit phone number')
    .transform((v) => v.replace(PHONE, '$1')),
});

const toFormValues = (user) => ({
  name: user?.name ?? '',
  phone: user?.phone?.toString() ?? '',
});

/**
 * What is typed in UpdateProfileForm. It belongs to the page and not to the
 * form, so it is still there when somebody has opened another section.
 *
 *   register, errors  for the fields
 *   isUnsaved         whether something is typed that isn't saved
 *   save              for the form's onSubmit
 *   state             of its button, see useSending
 */
export function useProfileForm() {
  const { user, setUser } = useAuth();
  const saving = useSending();

  const {
    register,
    handleSubmit,
    getValues,
    setValue,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: toFormValues(user),
  });

  const lastSaved = useRef(toFormValues(user));
  const showSaved = useCallback((values) => {
    lastSaved.current = values;
    reset(values);
  }, [reset]);

  // Show a name or number that was changed elsewhere. The user is also loaded
  // again after other changes, and those must not undo what is being typed.
  const { name, phone } = toFormValues(user);
  useEffect(() => {
    const isNew = lastSaved.current.name !== name || lastSaved.current.phone !== phone;
    if (isNew) showSaved({ name, phone });
  }, [name, phone, showSaved]);

  const save = handleSubmit(async (data) => {
    const sent = getValues();
    try {
      const res = await saving.send(() =>
        authApi.updateMe({
          name: data.name,
          phone: data.phone ? Number(data.phone) : null, // null removes it
        }),
      );
      const typed = getValues();
      showSaved(toFormValues(res.data.user));
      // What was typed in the meantime stays, and still has to be saved
      Object.keys(typed)
        .filter((field) => typed[field] !== sent[field])
        .forEach((field) => setValue(field, typed[field], { shouldDirty: true }));
      setUser(res.data.user);
    } catch (err) {
      setError('root', { message: err.message });
    }
  });

  return { register, errors, isUnsaved: isDirty, save, state: saving.state };
}
