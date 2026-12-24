import { useMemo, useState } from 'react';
import { formatTokens } from '@platform/renderer/ui/format';
import { PROVIDERS } from '@platform/shared/provider';
import { effortName, KIND_IDS, KINDS, type Kind } from '@tool/shared/comparison';
import { formatCost, formatDuration } from '@tool/shared/format';
import { scoreboard } from '@tool/shared/scoreboard';
import { useApp } from './store';

const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '—');

export function Scoreboard() {
  const history = useApp((state) => state.history);
  const [kind, setKind] = useState<Kind | null>(null);
  const [joinEfforts, setJoinEfforts] = useState(false);
  const scores = useMemo(() => scoreboard(history, { kind, joinEfforts }), [history, kind, joinEfforts]);
  const decided = history.filter((summary) => summary.winner !== null && (kind === null || summary.kind === kind)).length;
  return (
    <main className="page scoreboard">
      <h1>Placar</h1>
      <p className="hint">{decided === 1 ? '1 comparação decidida por você.' : `${decided} comparações decididas por você.`} As que ainda não têm a sua escolha só entram nas médias e nas falhas.</p>
      <div className="scoreboard-filters">
        <label>
          Tipo de pedido{' '}
          <select aria-label="Tipo de pedido" value={kind ?? ''} onChange={(event) => setKind((event.target.value || null) as Kind | null)}>
            <option value="">Todos</option>
            {KIND_IDS.map((id) => (
              <option key={id} value={id}>
                {KINDS[id]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={joinEfforts} onChange={(event) => setJoinEfforts(event.target.checked)} /> Juntar os esforços de cada modelo
        </label>
      </div>
      {scores.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Modelo</th>
                {!joinEfforts && <th scope="col">Esforço</th>}
                <th scope="col" title="De quantas disputas que você decidiu ele foi o melhor">
                  Vitórias
                </th>
                <th scope="col">Empates</th>
                <th scope="col" title="De quantas avaliações às cegas ele foi o escolhido. Vale a última de cada comparação">
                  Escolha da IA
                </th>
                <th scope="col">Tempo médio</th>
                <th scope="col" title="Tokens de saída por resposta">
                  Saída média
                </th>
                <th scope="col" title="Estimativa do Claude Code. O Codex não informa">
                  Custo médio
                </th>
                <th scope="col">Falhas</th>
              </tr>
            </thead>
            <tbody>
              {scores.map((score) => (
                <tr key={score.key}>
                  <th scope="row">
                    <b data-provider={score.provider}>{PROVIDERS[score.provider].name}</b> {score.modelName}
                  </th>
                  {!joinEfforts && <td>{effortName(score.effort)}</td>}
                  <td>
                    <b>{share(score.wins, score.disputes)}</b>{' '}
                    <span className="muted">
                      {score.wins} de {score.disputes}
                    </span>
                  </td>
                  <td>{score.ties}</td>
                  <td>{score.judged ? `${score.judgeWins} de ${score.judged}` : '—'}</td>
                  <td>{score.took === null ? '—' : formatDuration(score.took)}</td>
                  <td>{score.output === null ? '—' : formatTokens(score.output)}</td>
                  <td>{score.costUsd === null ? '—' : `≈ ${formatCost(score.costUsd)}`}</td>
                  <td>{score.failures}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">Nada para contar ainda. Faça uma comparação e escolha a melhor resposta.</p>
      )}
    </main>
  );
}
