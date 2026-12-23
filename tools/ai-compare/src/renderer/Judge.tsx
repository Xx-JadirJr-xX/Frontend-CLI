import { EyeOff, LoaderCircle, Square } from 'lucide-react';
import { useState } from 'react';
import { attempt } from '@platform/renderer/notices';
import { describe, isJudgeable, MAX_CRITERIA, type Comparison, type Judgement, type Participant } from '@tool/shared/comparison';
import { average, formatDuration, formatNumber } from '@tool/shared/format';
import { Spending } from './NewComparison';
import { ParticipantFields } from './ParticipantFields';
import { nextParticipant, type Models } from './participants';
import { changeDraft, useApp } from './store';

const linesOf = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean);

/** An AI gives its opinion without knowing who wrote what. */
export function Judge({ comparison, models }: { comparison: Comparison; models: Models | null }) {
  const [asking, setAsking] = useState(false);
  const work = useApp((state) => state.work);
  const { id, judgements } = comparison;
  const judging = work?.what === 'judge' && work.comparison === id;
  return (
    <section className="judge" aria-label="Avaliação às cegas">
      <header>
        <h2>Avaliação às cegas</h2>
        {judging ? (
          <button className="button" onClick={() => attempt(window.app.stop(null))}>
            <Square size={11} aria-hidden /> Parar
          </button>
        ) : (
          !asking && (
            <button className="button" disabled={!isJudgeable(comparison) || work !== null || !models} onClick={() => setAsking(true)}>
              <EyeOff size={13} aria-hidden /> Pedir a uma IA
            </button>
          )
        )}
      </header>
      {judging ? (
        <p role="status">
          <LoaderCircle size={13} className="spin" aria-hidden /> Avaliando as respostas…
        </p>
      ) : asking && models ? (
        <JudgeForm comparison={comparison} models={models} onClose={() => setAsking(false)} />
      ) : (
        !judgements.length && <p className="hint">Opcional. Uma IA dá notas sem saber qual modelo escreveu cada resposta.</p>
      )}
      {judgements.toReversed().map((judgement) => (
        <Opinion key={judgement.id} judgement={judgement} comparison={comparison} />
      ))}
    </section>
  );
}

function JudgeForm({ comparison: { id, answers }, models, onClose }: { comparison: Comparison; models: Models; onClose: () => void }) {
  const criteria = useApp((state) => state.draft.criteria);
  const [text, setText] = useState(criteria.join('\n'));
  // Someone who is not taking part, when there is anyone else.
  const [judge, setJudge] = useState<Participant | null>(() => nextParticipant(answers, models) ?? answers[0] ?? null);
  if (!judge) return null;
  const lines = linesOf(text);
  const wrong = !lines.length ? 'Escreva pelo menos um critério.' : lines.length > MAX_CRITERIA ? `São no máximo ${MAX_CRITERIA} critérios.` : lines.some((line) => line.length > 200) ? 'Um dos critérios é longo demais.' : null;
  const involved = answers.some(({ provider, model }) => provider === judge.provider && model === judge.model);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (wrong) return;
        onClose();
        const { provider, model, modelName, effort } = judge;
        attempt(window.app.judge(id, { provider, model, modelName, effort, criteria: lines }));
      }}
    >
      <div className="judge-who">
        <ParticipantFields participant={judge} models={models} of="de quem avalia" onChange={setJudge} />
      </div>
      <label>
        Critérios, um por linha
        <textarea
          aria-label="Critérios, um por linha"
          rows={3}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            const next = linesOf(event.target.value);
            if (next.length && next.length <= MAX_CRITERIA && next.every((line) => line.length <= 200)) changeDraft({ criteria: next });
          }}
        />
      </label>
      {involved && <p className="warning">Este modelo também respondeu. Ele tende a preferir o próprio estilo, e o estilo não dá para esconder.</p>}
      {wrong ? (
        <p className="error" role="alert">
          {wrong}
        </p>
      ) : (
        <Spending participants={[judge]} />
      )}
      <div className="judge-actions">
        <button className="button" data-kind="primary" disabled={wrong !== null}>
          Avaliar
        </button>
        <button type="button" className="button" onClick={onClose}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function Opinion({ judgement, comparison: { answers } }: { judgement: Judgement; comparison: Comparison }) {
  const { criteria, order, marks, best, reason, took } = judgement;
  const nameOf = (id: string) => {
    const answer = answers.find((item) => item.id === id);
    return answer ? describe(answer) : '—';
  };
  return (
    <article className="opinion">
      <h3>
        {describe(judgement)} <span className="muted">em {formatDuration(took)}</span>
      </h3>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Resposta</th>
              {criteria.map((criterion, index) => (
                <th key={index} scope="col">
                  {criterion}
                </th>
              ))}
              <th scope="col">Média</th>
            </tr>
          </thead>
          <tbody>
            {order.map((id, index) => (
              <tr key={id} data-best={id === best || undefined}>
                <th scope="row">
                  {String.fromCharCode(65 + index)}: {nameOf(id)}
                </th>
                {marks[id]!.map((mark, place) => (
                  <td key={place}>{formatNumber(mark)}</td>
                ))}
                <td>
                  <b>{formatNumber(average(marks[id]!))}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        <b>{best === null ? 'Empate.' : `A melhor para ela: ${nameOf(best)}.`}</b> {reason}
      </p>
    </article>
  );
}
