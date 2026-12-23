import { attempt } from '@platform/renderer/notices';
import { useEffect, useRef, useState } from 'react';
import { decisionKey, PROPERTIES, SEVERITIES, statusOf, type DecisionStatus, type Finding, type Project } from '@tool/shared/model';
import { decide, select } from '../store';
import type { Pictures } from './pictures';
import { Piece } from './Shot';

const VERDICTS = { defect: 'É um defeito', content: 'Só o conteúdo muda', noise: 'Ninguém percebe' };

interface Props {
  finding: Finding;
  number: number;
  project: Project;
  screenId: string;
  pictures: Pictures | null;
  isResolved: boolean;
  isSelected: boolean;
}

export function FindingCard({ finding, number, project, screenId, pictures, isResolved, isSelected }: Props) {
  const card = useRef<HTMLElement>(null);
  const status = statusOf(screenId, finding, project.decisions);
  const decision = project.decisions[decisionKey(screenId, finding.key)];
  const saved = decision?.comment ?? '';
  const [comment, setComment] = useState(saved);
  useEffect(() => {
    if (isSelected) card.current?.scrollIntoView({ block: 'nearest' });
  }, [isSelected]);
  // One that was ignored and came back is open. A comment must not send it away again.
  const cameBack = decision !== undefined && decision.status !== status;
  const save = (change: { status?: DecisionStatus; comment: string }) => attempt(decide(project.id, screenId, finding, { ...(cameBack && { status }), ...change }));
  // Whatever closes the card, what was typed is kept.
  const latest = useRef({ comment, saved, save });
  latest.current = { comment, saved, save };
  useEffect(
    () => () => {
      const { comment: typed, saved: before, save: keep } = latest.current;
      if (typed !== before) keep({ comment: typed });
    },
    [],
  );
  return (
    <article ref={card} className="finding" data-severity={finding.severity} data-selected={isSelected || undefined}>
      <button className="finding-head" aria-expanded={isSelected} onClick={() => select(isSelected ? null : finding.key)}>
        <span className="finding-number" aria-hidden>
          {number}
        </span>
        <span>
          <strong>{finding.subject}</strong>
          {finding.isNew && <em>Novo</em>}
          <span className="finding-text">{finding.text}</span>
          <small className="muted">
            {PROPERTIES[finding.property]}, gravidade {SEVERITIES[finding.severity].toLowerCase()}
            {!isSelected && saved && '. Tem comentário'}
          </small>
          {finding.opinion && (
            <small className="opinion" data-verdict={finding.opinion.verdict}>
              IA: {VERDICTS[finding.opinion.verdict]}. {finding.opinion.why}
            </small>
          )}
        </span>
      </button>
      {isSelected && (
        <div className="finding-body">
          {pictures && !isResolved && (
            <div className="pieces">
              <Piece src={pictures.reference} rect={finding.reference} label="Protótipo" />
              <Piece src={pictures.target} rect={finding.target} label="Aplicação" />
            </div>
          )}
          {!isResolved && (
            <>
              <textarea className="field" aria-label="Comentário" placeholder="Comentário" rows={2} maxLength={5000} value={comment} onChange={(event) => setComment(event.target.value)} onBlur={() => comment !== saved && save({ comment })} />
              <div className="form-actions">
                {status !== 'accepted' && (
                  <button className="button" onClick={() => save({ status: 'accepted', comment })}>
                    Aceitar, é para corrigir
                  </button>
                )}
                {status !== 'ignored' && (
                  <button className="button" onClick={() => save({ status: 'ignored', comment })}>
                    Ignorar
                  </button>
                )}
                {status !== 'open' && (
                  <button className="button" onClick={() => save({ status: 'open', comment })}>
                    Reabrir
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </article>
  );
}
