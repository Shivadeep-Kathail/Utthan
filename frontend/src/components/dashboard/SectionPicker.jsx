import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

/**
 * Opens a section of a page, where there is no room for tabs or a menu. A
 * section is { value, label }, and `mark` is what stands behind its name.
 */
function SectionPicker({ sections, value, onChange }) {
  const chosen = sections.find((section) => section.value === value);

  return (
    <Select items={sections} value={value} onValueChange={onChange}>
      <SelectTrigger aria-label="Section" className="w-full font-semibold">
        <SelectValue>{chosen.label}{chosen.mark}</SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {sections.map(({ value: name, label, mark }) => (
          <SelectItem key={name} value={name}>{label}{mark}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export { SectionPicker };
