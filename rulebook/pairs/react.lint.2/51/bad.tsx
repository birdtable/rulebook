import { useFormState } from 'react-dom';

export function Form() {
  const [name] = useFormState(async () => '', '');
  return <form>{name}</form>;
}
