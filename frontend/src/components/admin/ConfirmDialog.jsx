import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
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
 * - subject:       what the action applies to, as { label, name }
 * - children:      extra fields; use `disabled` while they are incomplete
 * - destructive:   shows a stronger warning
 * - needsReason:   asks for a reason, which is passed to onConfirm
 * - typeToConfirm: a word that must be typed before confirming
 * - loading:       it is being done, so the dialog can't be closed
 *
 * What was typed is kept in this component, so give it a new `key` for every
 * action to start empty.
 */
function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  subject,
  children,
  disabled = false,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  needsReason = false,
  typeToConfirm = '',
  loading = false,
  onConfirm,
}) {
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');

  const reasonLength = reason.trim().length;
  const canConfirm =
    !disabled &&
    (!needsReason || reasonLength >= REASON_MIN) &&
    (!typeToConfirm || typed === typeToConfirm);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (canConfirm && !loading) onConfirm(reason.trim());
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} isBusy={loading}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="grid min-w-0 grid-cols-1 gap-4">
          <DialogHeader>
            {destructive && (
              <div className="mb-2 flex size-10 shrink-0 items-center justify-center rounded-full bg-destructive/10">
                <TriangleAlert className="size-5 text-destructive" aria-hidden="true" />
              </div>
            )}
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>

          <div className="rounded-md bg-muted px-3 py-2 text-sm break-words">
            <span className="text-muted-foreground">{subject.label}: </span>
            <span className="font-medium text-foreground">{subject.name}</span>
          </div>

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

          <DialogFooter>
            <DialogClose
              render={<Button type="button" variant="outline" disabled={loading} />}
            >
              {cancelLabel}
            </DialogClose>
            <Button
              type="submit"
              variant={destructive ? 'destructive' : 'default'}
              disabled={!canConfirm}
              loading={loading}
            >
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export { ConfirmDialog };
