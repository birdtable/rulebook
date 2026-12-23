import { useActionState } from 'react';

function useFormState(): string {
  return 'name';
}

export function Form() {
  const label = useFormState();
  const [name] = useActionState(async () => '', '');
  return <form aria-label={label}>{name}</form>;
}
