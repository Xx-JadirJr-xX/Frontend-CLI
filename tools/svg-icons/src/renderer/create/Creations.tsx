import { RotateCcw, Shapes, Square, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { attempt } from '@platform/renderer/notices';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { formatAgo } from '@platform/renderer/ui/format';
import { STYLES, type CreateRequest, type Creation, type DrawingSummary } from '@tool/shared/drawing';
import { changeRequest } from '../draft';
import { cancelCreation, moreCreations, openDrawing, removeCreation, useApp } from '../store';
import { SvgImage } from '../SvgImage';

const EXAMPLES = ['Um foguete decolando', 'Uma xícara de café com vapor', 'Um cadeado aberto'];

/** Everything that was asked for, the latest first. */
export function Creations() {
  const { creations, creationsTotal, working } = useApp();
  if (!working && !creations.length) {
    return (
      <div className="blank">
        <Shapes size={32} aria-hidden />
        <h2>Descreva um ícone ou uma ilustração</h2>
        <p>As variações aparecem aqui conforme ficam prontas. As que você abrir vão para a biblioteca.</p>
        <div className="examples">
          {EXAMPLES.map((text) => (
            <button key={text} className="button" onClick={() => changeRequest({ description: text })}>
              {text}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="creations">
      {working && <Working {...working} />}
      {creations
        // The one being made is already above.
        .filter(({ drawings }) => !working?.drawings.length || drawings[0]?.id !== working.drawings[0]!.id)
        .map((creation) => (
          <CreationCard key={creation.id} creation={creation} />
        ))}
      {creationsTotal > creations.length && (
        <button className="button more" onClick={() => attempt(moreCreations())}>
          Mostrar mais ({creationsTotal - creations.length})
        </button>
      )}
    </div>
  );
}

function Working({ request, drawings }: { request: CreateRequest; drawings: DrawingSummary[] }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <section className="creation" aria-label={`Desenhando: ${request.description}`} aria-busy="true">
      <header>
        <p className="creation-text">{request.description}</p>
        <span className="hint" role="timer">
          {seconds} s
        </span>
        <button className="button" onClick={cancelCreation}>
          <Square size={13} /> Cancelar
        </button>
      </header>
      <div className="variations">
        {drawings.map((drawing) => (
          <Variation key={drawing.id} drawing={drawing} />
        ))}
        {Array.from({ length: Math.max(0, request.variations - drawings.length) }, (_, index) => (
          <span key={index} className="variation paper waiting" />
        ))}
      </div>
    </section>
  );
}

function CreationCard({ creation: { id, request, createdAt, drawings } }: { creation: Creation }) {
  const [asking, setAsking] = useState(false);
  const loose = drawings.filter(({ kept }) => !kept).length;
  const reuse = () => {
    const { image, ...rest } = request;
    changeRequest(rest);
    // The picture may be gone, and the one attached now belongs to something else.
    useApp.setState({ image: null, createError: image ? `O pedido usava a imagem “${image.name}”. Adicione-a de novo.` : null });
  };
  return (
    <section className="creation" aria-label={request.description}>
      <header>
        <p className="creation-text">{request.description}</p>
        <span className="hint">
          {STYLES[request.style].name}, {request.grid} × {request.grid}, {formatAgo(createdAt)}
        </span>
        <button className="icon-button" aria-label="Usar o pedido de novo" title="Usar o pedido de novo" onClick={reuse}>
          <RotateCcw size={15} />
        </button>
        <button className="icon-button" aria-label="Apagar esta criação" title="Apagar esta criação" onClick={() => (loose ? setAsking(true) : attempt(removeCreation(id)))}>
          <Trash2 size={15} />
        </button>
      </header>
      <div className="variations">
        {drawings.map((drawing) => (
          <Variation key={drawing.id} drawing={drawing} />
        ))}
        {!drawings.length && <p className="hint">Os desenhos desta criação foram excluídos.</p>}
      </div>
      {asking && (
        <ConfirmDialog title="Apagar esta criação?" action="Apagar" onConfirm={() => attempt(removeCreation(id))} onClose={() => setAsking(false)}>
          <p>{loose === 1 ? 'Um desenho que não está na biblioteca será apagado.' : `${loose} desenhos que não estão na biblioteca serão apagados.`} Os da biblioteca continuam lá.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

function Variation({ drawing }: { drawing: DrawingSummary }) {
  return (
    <button className="variation" onClick={() => attempt(openDrawing(drawing.id))}>
      <span className="paper">
        <SvgImage svg={drawing.svg} size={112} label="" />
      </span>
      <span className="ellipsis">{drawing.name}</span>
      {drawing.kept && <small>Na biblioteca</small>}
    </button>
  );
}
