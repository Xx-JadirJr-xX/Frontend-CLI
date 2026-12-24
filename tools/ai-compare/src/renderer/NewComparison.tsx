import { Paperclip, Play, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import { attempt } from '@platform/renderer/notices';
import { PROVIDERS, type ProviderId } from '@platform/shared/provider';
import { MAX_ATTACHMENTS, type UsageLimit } from '@platform/shared/session';
import type { PlatformEvent } from '@platform/shared/ipc';
import { KIND_IDS, KINDS, PARTICIPANTS, questionsByAccount, type Kind, type Participant } from '@tool/shared/comparison';
import { Files } from './Files';
import { ParticipantFields } from './ParticipantFields';
import { hasTwins, nextParticipant, withEnough, type Models } from './participants';
import { attach, changeDraft, compare, show, useApp } from './store';

/** Why the comparison cannot start yet. null when it can. */
export function whyNot(participants: Participant[], prompt: string, models: Models, busy: boolean): string | null {
  const missing = participants.find(({ provider }) => !models[provider]);
  if (missing) return `O ${PROVIDERS[missing.provider].name} não está pronto para uso.`;
  if (participants.length < PARTICIPANTS.min) return `Escolha pelo menos ${PARTICIPANTS.min} participantes.`;
  if (hasTwins(participants)) return 'Há dois participantes iguais.';
  if (busy) return 'Espere a comparação atual terminar.';
  return prompt.trim() ? null : 'Escreva o pedido.';
}

function useLimits(): Partial<Record<ProviderId, UsageLimit[]>> {
  const [limits, setLimits] = useState<Partial<Record<ProviderId, UsageLimit[]>>>({});
  useEffect(() => {
    const read = () => window.app.listLimits().then(setLimits, () => {});
    void read();
    return window.app.onEvent<PlatformEvent>((event) => event.type === 'limit' && void read());
  }, []);
  return limits;
}

/** What is about to be spent, and from whom. */
export function Spending({ participants }: { participants: Participant[] }) {
  const limits = useLimits();
  const accounts = questionsByAccount(participants);
  if (!accounts.length) return null;
  return (
    <p className="spending">
      {accounts.map(({ provider, count }) => (
        <span key={provider}>
          <b data-provider={provider}>
            {count === 1 ? '1 pergunta' : `${count} perguntas`} na sua conta do {PROVIDERS[provider].name}
          </b>
          {limits[provider]?.map(({ label, usedPercent }) => ` · ${usedPercent}% do limite de ${label} já usado`)}
        </span>
      ))}
    </p>
  );
}

export function NewComparison({ models }: { models: Models | null }) {
  const { prompt, kind, attachments, participants } = useApp((state) => state.draft);
  const work = useApp((state) => state.work);
  const waiting = useApp((state) => state.starting || state.attaching > 0);
  const [dragging, setDragging] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => field.current?.focus(), []);
  // There is always someone to compare, as soon as it is known who can be.
  useEffect(() => {
    if (!models) return;
    const enough = withEnough(participants, models);
    if (enough !== participants) changeDraft({ participants: enough });
  }, [models, participants]);

  const change = (index: number, participant: Participant) => changeDraft({ participants: participants.map((other, place) => (place === index ? participant : other)) });
  const next = models && participants.length < PARTICIPANTS.max ? nextParticipant(participants, models) : null;
  const obstacle = models ? whyNot(participants, prompt, models, work !== null) : 'Consultando as IAs instaladas…';

  const onPaste = (event: ClipboardEvent) => {
    // Text copied from an office program also comes with a picture of itself.
    if (!event.clipboardData.files.length || event.clipboardData.types.includes('text/plain')) return;
    event.preventDefault();
    attempt(attach([...event.clipboardData.files]));
  };
  const onDrop = (event: DragEvent) => {
    setDragging(false);
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    attempt(attach([...event.dataTransfer.files]));
  };

  return (
    <main className="page new-comparison">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!obstacle) attempt(compare());
        }}
      >
        <h1>Nova comparação</h1>
        <div
          className="prompt-box request-box"
          data-dragging={dragging || undefined}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes('Files')) return;
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <Files attachments={attachments} onRemove={(id) => changeDraft({ attachments: attachments.filter((other) => other.id !== id) })} />
          <textarea ref={field} aria-label="Pedido" placeholder="O que todos devem responder?" rows={7} value={prompt} onChange={(event) => changeDraft({ prompt: event.target.value })} onPaste={onPaste} />
          <div className="prompt-row">
            <button type="button" className="button" disabled={attachments.length >= MAX_ATTACHMENTS} onClick={() => attempt(attach(null))}>
              <Paperclip size={14} aria-hidden /> Anexar
            </button>
            <label>
              Tipo de pedido{' '}
              <select aria-label="Tipo de pedido" value={kind} onChange={(event) => changeDraft({ kind: event.target.value as Kind })}>
                {KIND_IDS.map((id) => (
                  <option key={id} value={id}>
                    {KINDS[id]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <fieldset className="participants">
          <legend>Participantes</legend>
          <ol>
            {participants.map((participant, index) => (
              <li key={index}>
                <ParticipantFields participant={participant} models={models ?? {}} of={`do participante ${index + 1}`} onChange={(changed) => change(index, changed)} />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Tirar o participante ${index + 1}`}
                  disabled={participants.length <= PARTICIPANTS.min}
                  onClick={() => changeDraft({ participants: participants.filter((_, place) => place !== index) })}
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ol>
          <button type="button" className="button" disabled={!next} onClick={() => next && changeDraft({ participants: [...participants, next] })}>
            <Plus size={14} aria-hidden /> Adicionar participante
          </button>
        </fieldset>

        <footer>
          <div>
            <Spending participants={participants} />
            {obstacle && (
              <p className="hint" role="status">
                {obstacle}{' '}
                {models && participants.some(({ provider }) => !models[provider]) && (
                  <button type="button" className="link" onClick={() => show({ screen: 'environment' })}>
                    Ver o ambiente
                  </button>
                )}
              </p>
            )}
          </div>
          <button className="button" data-kind="primary" title="Comparar (Ctrl+Enter)" disabled={obstacle !== null || waiting}>
            <Play size={14} aria-hidden /> Comparar
          </button>
        </footer>
      </form>
    </main>
  );
}
