import { useEffect, useState } from 'react';
import { PROVIDERS } from '@platform/shared/provider';
import type { SessionSnapshot } from '@platform/shared/session';
import type { UsageRow } from '@tools/ia-desktop/shared/workspace';
import { useApp } from '../store';
import { folderName, formatCost, formatTime, formatTokens } from '@platform/renderer/ui/format';

export function UsageTab({ session }: { session: SessionSnapshot }) {
  const { usage, provider } = session;
  const limits = useApp((state) => state.limits[provider]);
  const [rows, setRows] = useState<UsageRow[]>([]);
  useEffect(() => {
    void window.app.usageByProject().then(setRows);
  }, [usage]);
  return (
    <div className="usage-tab">
      <section>
        <h2>Esta conversa</h2>
        {usage ? (
          <dl className="facts">
            {usage.contextUsed !== null && usage.contextWindow !== null && (
              <>
                <dt>Contexto</dt>
                <dd>
                  <meter min={0} max={usage.contextWindow} high={usage.contextWindow * 0.8} value={usage.contextUsed} aria-label="Contexto usado" />
                  {formatTokens(usage.contextUsed)} de {formatTokens(usage.contextWindow)}
                </dd>
              </>
            )}
            <dt>Entrada</dt>
            <dd>
              {formatTokens(usage.input)}, sendo {formatTokens(usage.cached)} do cache
            </dd>
            <dt>Saída</dt>
            <dd>{formatTokens(usage.output)}</dd>
            {usage.costUsd !== null && (
              <>
                <dt>Custo</dt>
                <dd>≈ {formatCost(usage.costUsd)}, estimado pelo CLI</dd>
              </>
            )}
          </dl>
        ) : (
          <p className="muted">Os números aparecem depois da primeira resposta.</p>
        )}
      </section>
      {limits && (
        <section>
          <h2>Limites da conta no {PROVIDERS[provider].name}</h2>
          <dl className="facts">
            {limits.map(({ label, usedPercent, resetsAt }) => (
              <div key={label} className="contents">
                <dt>{label}</dt>
                <dd>
                  <meter min={0} max={100} high={80} value={usedPercent} aria-label={`Limite de ${label}`} />
                  {usedPercent}%{resetsAt !== null && `, renova ${formatTime(resetsAt)}`}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {rows.length > 0 && (
        <section>
          <h2>Por projeto, no IA Desktop</h2>
          <table>
            <thead>
              <tr>
                <th>Projeto</th>
                <th>Conversas</th>
                <th>Entrada</th>
                <th>Saída</th>
                <th>Custo</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.provider}-${row.cwd}`}>
                  <td title={row.cwd}>
                    {folderName(row.cwd)} <b data-provider={row.provider}>{PROVIDERS[row.provider].name}</b>
                  </td>
                  <td>{row.conversations}</td>
                  <td>{formatTokens(row.input)}</td>
                  <td>{formatTokens(row.output)}</td>
                  <td>{row.costUsd === null ? 'não informado' : `≈ ${formatCost(row.costUsd)}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
