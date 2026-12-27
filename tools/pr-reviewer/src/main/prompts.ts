import { base, build, type Material } from '@platform/main/pull/prompts';
import { DATA_MARK, type Review, type Scenario } from '@tool/shared/review';
import commands from './skills/comandos.md?raw';
import create from './skills/criar-cenarios.md?raw';
import execute from './skills/executar-cenario.md?raw';
import design from './skills/visual-ux.md?raw';

const LEVEL = '"critical" | "high" | "medium" | "low"';
const OUTCOME = '"passed" | "failed" | "blocked" | "untested"';
const DRIVING = 'Nesta tarefa você também usa o aplicativo, com as ações `app_`, `ui_`, `data_`, `read_log` e `scenario_step`. As que começam com `code_` leem o código.';

export const commandsPrompt = (material: Material) => build([base, commands], material, 'Descubra os comandos deste projeto.', '{"folder": ".", "install": "", "build": "", "test": "", "run": "", "notes": ""}');

export const scenariosPrompt = (material: Material, { findings }: Review, most: number) =>
  build(
    [base, create],
    material,
    `Crie até ${most} cenários para este PR. Menos é melhor, se já cobrirem tudo. Os achados já levantados estão no fim do material, para orientar o que vale exercitar.`,
    `{"scenarios": [{"title": "...", "category": "smoke" | "function" | "error" | "edge" | "data" | "regression" | "interface", "priority": ${LEVEL}, "kind": "ui" | "tests", "before": "...", "steps": ["..."], "expected": "...", "why": "..."}]}`,
    findings.filter(({ status }) => status !== 'refuted').map(({ title, scenario }) => ({ title, scenario })),
  );

/** What the review already told, so it is not told again with other words. */
const known = ({ findings, scenarios }: Review) => [...new Set([...findings.filter(({ status }) => status !== 'refuted').map(({ title }) => title), ...scenarios.flatMap(({ problems }) => problems.map(({ title }) => title))])];

/** An application that is told its folder of data does not use the ones that Windows would give it. */
const where = (run: string) => (run.includes(DATA_MARK) ? `\n\nO comando que abre o app recebe a própria pasta de dados no lugar de \`${DATA_MARK}\`: \`${run}\`. O que ele grava fica a partir dela, e não de \`Roaming\` ou \`Local\`. Corrija por isso os caminhos do cenário antes de usar \`data_write\` e \`data_read\`.` : '');

/** `run` tells where the application keeps its data, which the scenario may have written in another way. */
export const executePrompt = (material: Material, review: Review, run: string, { title, category, kind, before, steps, expected }: Scenario) =>
  build(
    [base, execute],
    material,
    `Execute o cenário que está no fim do material. O que está em \`known\` já foi registrado nesta revisão: não repita em \`problems\`, nem com outras palavras.${kind === 'tests' ? '\n\nEste cenário é coberto pelos testes automatizados do projeto, que já rodaram. Confira com `read_log` se o teste certo existe, rodou e passou. Não abra o app.' : where(run)}`,
    `{"status": ${OUTCOME}, "observed": "...", "steps": [{"step": 1, "status": ${OUTCOME}, "note": "..."}], "problems": [{"title": "...", "severity": ${LEVEL}, "text": "..."}]}`,
    { scenario: { title, category, before, steps: steps.map(({ text }, index) => `${index + 1}. ${text}`), expected }, known: known(review) },
    DRIVING,
  );

export const designPrompt = (material: Material, review: Review, run: string) =>
  build(
    [base, design],
    material,
    `Avalie o visual, o uso e a acessibilidade do app, com foco nas telas que o PR mudou. O que está em \`known\`, no fim do material, já foi registrado nesta revisão.${where(run)}`,
    `{"items": [{"area": "visual" | "ux" | "accessibility", "criterion": "...", "status": "ok" | "problem" | "unverified", "severity": ${LEVEL}, "note": "...", "fix": "...", "pictures": ["visual-01-tela.png"]}]}`,
    { known: known(review) },
    DRIVING,
  );
