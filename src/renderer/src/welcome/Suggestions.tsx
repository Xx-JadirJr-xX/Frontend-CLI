import { Bug, FlaskConical, Map, ScanSearch, type LucideIcon } from 'lucide-react';

interface Suggestion {
  icon: LucideIcon;
  title: string;
  prompt: string;
  /** About work without a commit, which a separate copy of the project does not have. */
  inPlace?: boolean;
}

const SUGGESTIONS: Suggestion[] = [
  { icon: Map, title: 'Conhecer o projeto', prompt: 'Explique o que este projeto faz, como está organizado e por onde começar a ler o código. Não altere nada.' },
  { icon: ScanSearch, title: 'Revisar minhas alterações', prompt: 'Revise as alterações que ainda não têm commit. Aponte só problemas reais, com arquivo e linha, do mais grave ao menos grave.', inPlace: true },
  { icon: Bug, title: 'Investigar um erro', prompt: 'Preciso de ajuda com este erro. Encontre a causa antes de propor uma correção:\n\n' },
  { icon: FlaskConical, title: 'Escrever testes', prompt: 'Encontre a parte mais importante deste projeto que está sem testes e escreva-os, seguindo o estilo dos que já existem.' },
];

/** Starting points. They fill the field, so the user can still change the text before sending. */
export function Suggestions({ onChoose }: { onChoose: (prompt: string, inPlace: boolean) => void }) {
  return (
    <ul className="suggestions" aria-label="Sugestões">
      {SUGGESTIONS.map(({ icon: Icon, title, prompt, inPlace = false }) => (
        <li key={title}>
          <button type="button" className="button" onClick={() => onChoose(prompt, inPlace)}>
            <Icon size={15} aria-hidden /> {title}
          </button>
        </li>
      ))}
    </ul>
  );
}
