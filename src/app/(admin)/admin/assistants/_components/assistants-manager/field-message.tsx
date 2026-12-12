/** Inline validation message under one editor control; renders nothing without a message. */
export function FieldMessage({ message }: { message?: string }) {
  if (!message) return null;
  return <p role="alert" className="text-[11px] leading-snug text-destructive">{message}</p>;
}
