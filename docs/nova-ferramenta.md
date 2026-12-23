# Criar uma ferramenta

As ferramentas planejadas já estão no catálogo, em `src/platform/shared/tools.ts`. Este é o caminho para uma delas ficar pronta. O exemplo usa `ai-compare`.

## 1. A pasta

```
src/tools/ai-compare/
  shared/ipc.ts       o que a página pode pedir (se precisar do processo principal)
  main/index.ts       a parte no processo principal (se precisar)
  renderer/index.ts   a parte na página
  renderer/global.d.ts
```

O nome da pasta é o mesmo do catálogo.

## 2. A página

`renderer/index.ts` exporta um `RendererTool`:

```ts
import type { RendererTool } from '@platform/renderer/tool';
import { AiCompare } from './AiCompare';

export const aiCompare: RendererTool = { Screen: AiCompare };
```

A tela começa por `ToolFrame`, que traz a barra de título, a paleta e os atalhos:

```tsx
<ToolFrame name="AI Compare" commands={commands} searchLabel="Buscar comandos">
  <main>…</main>
</ToolFrame>
```

- Quando o usuário vai para outra ferramenta, a tela fica escondida, não é desmontada. O que ele escreveu continua lá, mas os efeitos (`useEffect`) são desligados e voltam quando ela reaparece. O que precisa continuar enquanto isso vai para `start` ou para um store.
- `start` roda uma vez, ao abrir o programa, para o que continua com a ferramenta fechada.
- `useActivity` diz à tela inicial o que está acontecendo, como "2 comparações em andamento".
- Avisos usam `tell` e `attempt`, de `@platform/renderer/notices`. Arquivos não salvos usam `reportUnsaved`.
- As classes de CSS são globais. Comece as da ferramenta com o nome dela, como `.compare-grid`.

## 3. O processo principal, se precisar

`shared/ipc.ts` declara os métodos e um canal para cada um. Os canais começam com o nome da ferramenta:

```ts
export interface AiCompareApi {
  compare(prompt: string): Promise<string>;
}
export const AI_COMPARE_CHANNELS = { compare: 'ai-compare:compare' } as const satisfies Record<keyof AiCompareApi, string>;
```

`main/index.ts` exporta uma função `StartTool`. Ela recebe o `ToolHost`, com as configurações, os CLIs das IAs e a pasta de dados, e devolve como encerrar:

```ts
export const startAiCompare: StartTool = (host) => {
  host.register<AiCompareApi>(AI_COMPARE_CHANNELS, { compare: async (prompt) => … });
  return { dispose: async () => {} };
};
```

Valide com zod tudo o que vem da página.

`renderer/global.d.ts` faz `window.app` conhecer os métodos:

```ts
import type { AiCompareApi } from '../shared/ipc';
declare global {
  interface AppBridge extends AiCompareApi {}
}
```

## 4. Ligar ao programa

| Arquivo | O que mudar |
|---|---|
| `src/platform/shared/tools.ts` | `status: 'ready'` |
| `src/app/renderer/tools.ts` | Incluir o `RendererTool` |
| `src/app/renderer/main.tsx` | Importar o CSS da ferramenta |
| `src/app/main/tools.ts` | Incluir o `StartTool`, se houver |
| `src/app/preload/index.ts` | Incluir os canais, se houver |
| `tests/architecture.test.ts` | Incluir os canais na verificação de nomes repetidos |

## 5. Pronta de verdade

- Testes unitários em `tests/ai-compare` e um roteiro em `e2e`, incluído em `scripts/e2e.mjs`
- Uma página em `docs`, e a situação atualizada no README e em [Ferramentas](ferramentas.md)
- `npm run check` e `npm run e2e` passando
