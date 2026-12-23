import { CircleAlert, CircleCheck, ImageIcon, LoaderCircle } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { attempt } from '@platform/renderer/notices';
import { Menu } from '@platform/renderer/ui/Menu';
import { formatBytes, formatChange, INPUT_LABELS } from '../common/format';
import { useUrl } from '../common/useUrl';
import { readInfo, removeRows, useConverter, type Row } from './store';

function describe({ folder, info, problem, size }: Row): string {
  if (problem) return problem;
  const parts = info ? [INPUT_LABELS[info.format], `${info.width} × ${info.height}`] : [];
  return [...parts, formatBytes(size), ...(folder ? [folder] : [])].join(' · ');
}

function Outcome({ row }: { row: Row }) {
  const { status, size } = row;
  if (status.state === 'working') return <LoaderCircle className="spin" size={16} aria-label="Convertendo" />;
  if (status.state === 'done')
    return (
      <span className="outcome" data-tone="ok">
        <CircleCheck size={15} aria-label="Convertida" />
        <span>
          {formatBytes(status.size)}
          <small>{formatChange(size, status.size)}</small>
        </span>
      </span>
    );
  if (status.state === 'failed' || row.problem) return <CircleAlert className="error" size={16} aria-label="Não pode ser convertida" />;
  return null;
}

function PictureRow({ row, selected, running, onEdit }: { row: Row; selected: boolean; running: boolean; onEdit: (id: string) => void }) {
  const place = useRef<HTMLLIElement>(null);
  const url = useUrl(row.info?.thumbnail);
  const { id, name, status } = row;
  useEffect(() => {
    // Thousands of files would take minutes to read, and most of them are never looked at.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      readInfo(id);
      observer.disconnect();
    });
    observer.observe(place.current!);
    return () => observer.disconnect();
  }, [id]);
  const items = [
    { label: 'Editar', run: () => onEdit(id) },
    ...(status.state === 'done' ? [{ label: 'Mostrar na pasta', run: () => attempt(window.app.showConverted(id)) }] : []),
    ...(running ? [] : [{ label: 'Tirar da lista', run: () => removeRows([id]) }]),
  ];
  return (
    <li ref={place} className="picture" data-selected={selected || undefined} data-state={row.problem ? 'failed' : status.state}>
      <button className="picture-main" aria-current={selected} onClick={() => useConverter.setState({ selected: id })}>
        <span className="thumb">{url ? <img src={url} alt="" /> : <ImageIcon size={18} aria-hidden />}</span>
        <span className="picture-text">
          <span className="picture-name" title={name}>
            {name}
          </span>
          <small className={row.problem || status.state === 'failed' ? 'error' : 'muted'}>{status.state === 'failed' ? status.message : describe(row)}</small>
        </span>
      </button>
      <Outcome row={row} />
      <Menu label={`Ações de ${name}`} items={items} />
    </li>
  );
}

export function PictureList({ onEdit }: { onEdit: (id: string) => void }) {
  const { rows, selected, running } = useConverter();
  return (
    <ul className="pictures" aria-label="Imagens">
      {rows.map((row) => (
        <PictureRow key={row.id} row={row} selected={row.id === selected} running={running} onEdit={onEdit} />
      ))}
    </ul>
  );
}
