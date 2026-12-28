import { ROLES } from '@/components/admin/userActions';

/** Radio buttons for the new role. The current one can't be picked. */
function RolePicker({ current, value, onChange, disabled }) {
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="mb-2 font-semibold">New role</legend>
      {Object.entries(ROLES).map(([role, { label, description }]) => (
        <label
          key={role}
          className="flex cursor-pointer items-start gap-2.5 rounded-lg border-[1.5px] border-input p-3 transition-colors hover:bg-accent has-checked:border-foreground has-checked:bg-accent has-checked:inset-ring has-checked:inset-ring-foreground has-disabled:cursor-default has-disabled:border-border has-disabled:bg-transparent"
        >
          <input
            type="radio"
            name="new-role"
            value={role}
            checked={value === role}
            disabled={role === current}
            onChange={() => onChange(role)}
            className="mt-0.5 size-4 shrink-0 accent-foreground"
          />
          <span className="min-w-0">
            <span className="block font-semibold">
              {label}
              {role === current && ' (current)'}
            </span>
            <span className="block text-sm text-muted-foreground">{description}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export { RolePicker };
