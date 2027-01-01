export const Size = ({ bytes, format }: { bytes: number; format: (value: number) => string }) => (
  <span>{format(bytes)}</span>
);
