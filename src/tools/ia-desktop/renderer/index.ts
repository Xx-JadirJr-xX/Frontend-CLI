import { sessionStatus } from '@platform/shared/session';
import type { RendererTool } from '@platform/renderer/tool';
import { IaDesktop } from './IaDesktop';
import { connect, useApp } from './store';

function useActivity(): ReturnType<NonNullable<RendererTool['useActivity']>> {
  const all = Object.values(useApp((state) => state.sessions)).map(sessionStatus);
  const waiting = all.filter((status) => status === 'waiting').length;
  const running = all.filter((status) => status === 'running').length;
  if (waiting) return { text: waiting === 1 ? '1 conversa espera você' : `${waiting} conversas esperam você`, tone: 'warn' };
  if (running) return { text: running === 1 ? '1 conversa trabalhando' : `${running} conversas trabalhando` };
  if (all.length) return { text: all.length === 1 ? '1 conversa aberta' : `${all.length} conversas abertas` };
  return null;
}

export const iaDesktop: RendererTool = { Screen: IaDesktop, start: connect, useActivity };
