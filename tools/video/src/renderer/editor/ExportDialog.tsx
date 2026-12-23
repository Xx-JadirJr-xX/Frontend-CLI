import { useEffect, useRef, useState } from 'react';
import { attempt, tell } from '@platform/renderer/notices';
import { fitWithin, QUALITIES, RESOLUTIONS, type Quality } from '@tool/shared/convert';
import { durationOf, exportSize } from '@tool/shared/edit';
import type { ExportSettings, Project } from '@tool/shared/project';
import { HardwareField, QUALITY_NAMES } from '../convert/ConvertOptions';
import { formatLength } from '../format';
import { OutputFolder } from '../OutputFolder';
import { textImages } from './text';

const KEY = 'video.export';
const FIRST: ExportSettings = { format: 'mp4', codec: 'h264', resolution: null, quality: 'high', hardware: true };

function read(): ExportSettings {
  try {
    return { ...FIRST, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<ExportSettings>) };
  } catch {
    return FIRST;
  }
}

export function ExportDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [settings, setSettings] = useState(read);
  const [working, setWorking] = useState(false);
  useEffect(() => dialog.current?.showModal(), []);
  const change = (changes: Partial<ExportSettings>) => {
    const next = { ...settings, ...changes };
    setSettings(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  };
  const size = exportSize(project, settings.resolution);
  const start = () => {
    setWorking(true);
    attempt(
      (async () => {
        try {
          // An empty one has nothing to show.
          const texts = project.texts.filter(({ text }) => text.trim());
          await window.app.exportProject({ ...project, texts }, settings, await textImages(texts, size));
          tell('Exportando. Dá para continuar editando.');
          dialog.current?.close();
        } finally {
          setWorking(false);
        }
      })(),
    );
  };
  return (
    <dialog ref={dialog} className="confirm export-dialog" aria-labelledby="export-title" onClose={onClose}>
      <h2 id="export-title">Exportar "{project.name}"</h2>
      <p className="muted">
        {size.width} × {size.height}, {project.fps} fps, {formatLength(durationOf(project))}
      </p>
      <div className="fields pair">
        <label>
          Formato
          <select value={`${settings.format}-${settings.format === 'webm' ? '' : settings.codec}`} onChange={(event) => {
            const [format, codec] = event.target.value.split('-');
            change({ format: format as ExportSettings['format'], ...(codec && { codec: codec as ExportSettings['codec'] }) });
          }}>
            <option value="mp4-h264">MP4, abre em tudo</option>
            <option value="mp4-h265">MP4 em H.265, menor</option>
            <option value="mov-h264">MOV</option>
            <option value="webm-">WebM</option>
          </select>
        </label>
        <label>
          Resolução
          <select value={settings.resolution ?? ''} onChange={(event) => change({ resolution: event.target.value ? Number(event.target.value) : null })}>
            <option value="">A do projeto</option>
            {RESOLUTIONS.filter((side) => side < Math.min(fitWithin(project, null).width, project.height)).map((side) => (
              <option key={side} value={side}>
                {side}p
              </option>
            ))}
          </select>
        </label>
        <label>
          Qualidade
          <select value={settings.quality} onChange={(event) => change({ quality: event.target.value as Quality })}>
            {QUALITIES.map((value) => (
              <option key={value} value={value}>
                {QUALITY_NAMES[value]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {settings.format !== 'webm' && <HardwareField checked={settings.hardware} onChange={(hardware) => change({ hardware })} />}
      <OutputFolder beside="na pasta Vídeos" />
      <div className="request-actions">
        <button className="button" onClick={() => dialog.current?.close()}>
          Cancelar
        </button>
        <button className="button" data-kind="primary" disabled={working} onClick={start}>
          Exportar vídeo
        </button>
      </div>
    </dialog>
  );
}
