import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { FieldError } from '@/components/feedback/FieldError';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog';

const REASON_MIN = 10;
const REASON_MAX = 500;

/**
 * Asks before something that can't be undone easily, like most admin actions.
 *
 * - subject:       what the action applies to, as { label, name }. Leave it out
 *                  when that is clear
 * - children:      extra fields; use `disabled` while they are incomplete
 * - look:          'default', 'strong' for something serious, 'destructive' only
 *                  for deleting something for good
 * - needsReason:   asks for a reason, which is passed to onConfirm
 * - typeToConfirm: a word that must be typed before confirming
 * - isLong:        there is much to read, so it is wider on a computer
 * - loading:       it is being done, so the dialog can't be closed
 * - error:         why it didn't work, above the buttons
 * - finalFocus:    see Dialog. For when the button that asked may go
 * - onConfirm:     returns or resolves to true when the server has confirmed it.
 *                  Its button then says "Done" while the dialog closes
 *
 * It starts empty every time it opens.
 */
function ConfirmDialog({
  open, onOpenChange, isLong = false, loading = false, finalFocus, ...props
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} isBusy={loading}>
      <DialogContent className={isLong ? 'sm:max-w-xl' : 'sm:max-w-md'} finalFocus={finalFocus}>
        <Question loading={loading} {...props} />
      </DialogContent>
    </Dialog>
  );
}

function Question({
  title,
  description,
  subject,
  children,
  disabled = false,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  look = 'default',
  needsReason = false,
  typeToConfirm = '',
  loading,
  error,
  onConfirm,
}) {
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const [isDone, setIsDone] = useState(false);

  const reasonLength = reason.trim().length;
  const canConfirm =
    !disabled &&
    (!needsReason || reasonLength >= REASON_MIN) &&
    (!typeToConfirm || typed === typeToConfirm);

  const getState = () => {
    if (loading) return 'sending';
    return isDone ? 'done' : 'idle';
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!canConfirm || loading || isDone) return;
    setIsDone((await onConfirm(reason.trim())) === true);
  };

  return (
    <form onSubmit={handleSubmit} className="grid min-w-0 grid-cols-1 gap-4">
      <DialogHeader>
        {look === 'destructive' && (
          <TriangleAlert className="mb-1 size-7 text-destructive" aria-hidden="true" />
        )}
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>

      {subject && (
        <div className="rounded-md bg-muted px-3 py-2 text-sm break-words">
          <span className="text-muted-foreground">{subject.label}: </span>
          <span className="font-medium text-foreground">{subject.name}</span>
        </div>
      )}

      {children}

      {needsReason && (
        <div className="space-y-1.5">
          <label htmlFor="moderation-reason" className="block text-sm font-medium">
            Reason
          </label>
          <Textarea
            id="moderation-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={REASON_MAX}
            disabled={loading}
            aria-describedby="moderation-reason-help"
            placeholder="Explain what is wrong and how to fix it"
          />
          <p
            id="moderation-reason-help"
            className="flex justify-between gap-3 text-xs text-muted-foreground"
          >
            <span>
              The creator will see this. At least {REASON_MIN} characters.
            </span>
            <span className="shrink-0">{reasonLength}/{REASON_MAX}</span>
          </p>
        </div>
      )}

      {typeToConfirm && (
        <div className="space-y-1.5">
          <label htmlFor="confirm-word" className="block text-sm font-medium">
            Type {typeToConfirm} to confirm
          </label>
          <Input
            id="confirm-word"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            disabled={loading}
            autoComplete="off"
          />
        </div>
      )}

      <FieldError>{error}</FieldError>

      <DialogFooter>
        <DialogClose
          render={<Button type="button" variant="outline" disabled={loading} />}
        >
          {cancelLabel}
        </DialogClose>
        <Button
          type="submit"
          variant={look}
          disabled={!canConfirm}
          state={getState()}
        >
          {confirmLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

export { ConfirmDialog };
