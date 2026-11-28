// Many option labels are written "Title - longer description" (the five
// directions, the space-feel ranking). Set as one bold run they're a wall of
// text on a phone, so this splits at the first " - " into a bold title and a
// softer description underneath. Labels without a " - " render as before.
export function splitLabel(label: string): { title: string; detail: string | null } {
  const at = label.indexOf(" - ");
  if (at === -1) return { title: label, detail: null };
  return { title: label.slice(0, at), detail: label.slice(at + 3) };
}

export function OptionLabel({
  label,
  titleClassName = "text-base font-semibold leading-snug text-white",
  detailClassName = "mt-0.5 text-sm font-normal leading-snug text-white/65",
}: {
  label: string;
  titleClassName?: string;
  detailClassName?: string;
}) {
  const { title, detail } = splitLabel(label);
  return (
    <>
      <span className={`block ${titleClassName}`}>{title}</span>
      {detail && <span className={`block ${detailClassName}`}>{detail}</span>}
    </>
  );
}
