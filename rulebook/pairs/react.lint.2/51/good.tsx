import { useActionState } from 'react';

export function Form() {
  const [name] = useActionState(async () => '', '');
  return <form>{name}</form>;
}
