import { ConfirmDialog } from '@/components/admin/ConfirmDialog';

/** Asks before a form is left with answers in it. `question` is from useLeaveQuestion. */
function LeaveQuestion({ question, title, description }) {
  return (
    <ConfirmDialog
      open={question.isOpen}
      onOpenChange={(isOpen) => { if (!isOpen) question.stay(); }}
      title={title}
      description={description}
      confirmLabel="Leave"
      cancelLabel="Stay"
      look="strong"
      onConfirm={question.leave}
    />
  );
}

export { LeaveQuestion };
