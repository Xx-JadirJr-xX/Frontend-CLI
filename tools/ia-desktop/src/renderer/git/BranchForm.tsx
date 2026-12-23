import { useState } from 'react';

interface Props {
  start: string;
  disabled: boolean;
  onCreate: (name: string, start: string, checkout: boolean) => void;
}

export function BranchForm({ start, disabled, onCreate }: Props) {
  const [name, setName] = useState('');
  const [checkout, setCheckout] = useState(true);
  return (
    <form
      className="git-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) onCreate(name.trim(), start, checkout);
      }}
    >
      <input
        autoFocus
        className="field"
        aria-label="Nome da branch"
        placeholder="Nome da branch"
        value={name}
        // Git does not allow spaces in names.
        onChange={(event) => setName(event.target.value.replace(/\s/g, '-'))}
      />
      <label className="check">
        <input type="checkbox" checked={checkout} onChange={(event) => setCheckout(event.target.checked)} /> Ir para ela
      </label>
      <button className="button" data-kind="primary" disabled={disabled || !name.trim()}>
        Criar branch
      </button>
    </form>
  );
}
