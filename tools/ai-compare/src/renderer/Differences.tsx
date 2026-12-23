import { useMemo, useState } from 'react';
import { describe, type Answer } from '@tool/shared/comparison';
import { differences, type Piece } from '@tool/shared/differences';

/** Two answers line by line, as they were written. */
export function Differences({ answers }: { answers: Answer[] }) {
  const complete = answers.filter(({ text, status }) => text && status !== 'running');
  const [chosen, setChosen] = useState<[string?, string?]>([]);
  const left = complete.find(({ id }) => id === chosen[0]) ?? complete[0];
  const right = complete.find(({ id }) => id === chosen[1]) ?? complete.find((answer) => answer !== left);
  const rows = useMemo(() => (left && right ? differences(left.text, right.text) : []), [left, right]);
  if (!left || !right) return <p className="empty">Para ver as diferenças, são precisas duas respostas que já tenham terminado.</p>;

  // Blank lines are in the same place by chance.
  const count = (kind: string) => rows.filter((row) => row.kind === kind && (row.left ?? row.right)!.some(({ text }) => text.trim())).length;
  const choice = (label: string, value: Answer, onChange: (id: string) => void) => (
    <select aria-label={label} value={value.id} onChange={(event) => onChange(event.target.value)}>
      {complete.map((answer) => (
        <option key={answer.id} value={answer.id}>
          {describe(answer)}
        </option>
      ))}
    </select>
  );
  return (
    <div className="differences">
      <header>
        {choice('Resposta da esquerda', left, (id) => setChosen([id, right.id]))}
        {choice('Resposta da direita', right, (id) => setChosen([left.id, id]))}
      </header>
      <p className="hint" role="status">
        {left.text === right.text ? 'As duas respostas são iguais.' : `Linhas: ${count('same')} iguais, ${count('changed')} parecidas, ${count('left')} só na esquerda e ${count('right')} só na direita`}
      </p>
      <div className="difference-rows" tabIndex={0} aria-label="Diferenças">
        {rows.map((row, index) => (
          <div key={index} data-kind={row.kind}>
            <Side pieces={row.left} />
            <Side pieces={row.right} />
          </div>
        ))}
      </div>
    </div>
  );
}

function Side({ pieces }: { pieces: Piece[] | null }) {
  return <span data-empty={pieces === null || undefined}>{pieces?.map(({ text, changed }, index) => (changed ? <mark key={index}>{text}</mark> : text))}</span>;
}
