import { attempt } from '@platform/renderer/notices';
import { useEffect, useRef, useState } from 'react';
import { PROPERTIES, SEVERITIES, statusOf, type Finding, type Project } from '@tool/shared/model';
import { decide, select } from '../store';
import type { Pictures } from './pictures';
import { Piece } from './Shot';

const VERDICTS = { defect: 'É um defeito', content: 'Só o conteúdo muda', noise: 'Ninguém percebe' };

interface Props {
  finding: Finding;
  number: number;
  project: Project;
  pictures: Pictures | null;
  isResolved: boolean;
  isSelected: boolean;
}

export function FindingCard({ finding, number, project, pictures, isResolved, isSelected }: Props) {
  const card = useRef<HTMLElement>(null);
  const status = statusOf(finding, project.decisions);
  const saved = project.decisions[finding.key]?.comment ?? '';
  const [comment, setComment] = useState(saved);
  useEffect(() => {
    if (isSelected) card.current?.scrollIntoView({ block: 'nearest' });
  }, [isSelected]);
  // Whatever closes the card, what was typed is kept.
  const latest = useRef({ comment, saved, finding });
  latest.current = { comment, saved, finding };
  useEffect(
    () => () => {
      const { comment: typed, saved: before, finding: about } = latest.current;
      if (typed !== before) attempt(decide(about, { comment: typed }));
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
              <textarea className="field" aria-label="Comentário" placeholder="Comentário" rows={2} maxLength={5000} value={comment} onChange={(event) => setComment(event.target.value)} onBlur={() => comment !== saved && attempt(decide(finding, { comment }))} />
              <div className="form-actions">
                {status !== 'accepted' && (
                  <button className="button" onClick={() => attempt(decide(finding, { status: 'accepted', comment }))}>
                    Aceitar, é para corrigir
                  </button>
                )}
                {status !== 'ignored' && (
                  <button className="button" onClick={() => attempt(decide(finding, { status: 'ignored', comment }))}>
                    Ignorar
                  </button>
                )}
                {status !== 'open' && (
                  <button className="button" onClick={() => attempt(decide(finding, { status: 'open', comment }))}>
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
