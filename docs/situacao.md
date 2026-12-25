# Situação do projeto

Atualizado em 24/12/2026.

## Resumo

- Versão pública: [a mais recente](https://github.com/Xx-JadirJr-xX/Frontend-CLI/releases/latest). Até a 0.4.0 ela baixa as ferramentas. A partir da 0.5.0, as sete vêm nela
- As seis ferramentas novas estão na primeira versão, ainda sem uso no dia a dia. A situação de cada uma está em [Ferramentas](ferramentas.md)

## Entregas e revisões

| PR | Entrega | Observações | Recusadas |
|---|---|---|---|
| [1](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/1) | Base do programa e diagnóstico dos CLIs | 3 | 0 |
| [2](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/2) | Conversas, aprovações e perguntas | 6 | 0 |
| [3](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/3) | Projetos, histórico e painel de trabalho | 7 | 0 |
| [4](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/4) | Trabalho em paralelo e passagem entre as IAs | 5 | 0 |
| [5](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/5) | Git | 8 | 0 |
| [6](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/6) | Merge, rebase e conflitos | 6 | 0 |
| [7](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/7) | Nome IA Desktop e instalador | 3 | 2 |
| [8](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/8) | 18 melhorias para o uso diário | 82 | 0 |
| [9](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/9) | Limites da tela Extensões | 5 | 0 |
| [10](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/10) | Dev Workstation e nova arquitetura | 5 | 0 |
| [12](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/12) | Ferramentas separadas, baixadas pela workstation | 6 | 0 |
| [13](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/13) | AI Compare | 5 | 1 |
| [14](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/14) | AI Test Generator | 8 | 0 |
| [15](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/15) | SVG e ícones | 8 | 0 |
| [16](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/16) | Vídeo | 13 | 1 |
| [17](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/17) | Imagem | 13 | 1 |
| [18](https://github.com/Xx-JadirJr-xX/Frontend-CLI/pull/18) | Designer Review | 8 | 0 |

As decisões, uma a uma, estão nos comentários de cada PR.

## O que ainda não foi testado

- **Claude real:** o CLI da máquina de desenvolvimento está sem login. Tudo foi testado com um CLI simulado. A ligação dos agentes foi testada com o Codex real.
- **Programas do Windows na Designer Review:** só os de exemplo, em WPF e WinForms, e alguns do próprio Windows. Falta um programa grande, um que rode como administrador e a tela em outra escala.
- **Ferramentas novas com material de verdade:** Imagem e Vídeo só com arquivos gerados pelos testes, os ícones fora do Xcode e do Android Studio, e a Designer Review sem um ZIP exportado pelo Claude Design.
- **Instalador:** é gerado a cada build, mas ninguém o executou, nem para atualizar a 0.1.0. O programa empacotado, sem instalar, é testado no GitHub.
- **Git com servidor que pede login:** pull e push só foram testados com um servidor local.
- **Windows 10**, e telas com escala alta.
- **Ubuntu com uma pessoa usando:** tudo foi testado nas máquinas do GitHub, em uma tela que ninguém vê. Faltam o Wayland, a bandeja, os avisos do sistema e os CLIs reais.

## O que depende de uma decisão

- Assinar o programa com uma chave guardada fora do GitHub, antes de distribuir para mais gente. Veja o limite em [Arquitetura](arquitetura.md)
