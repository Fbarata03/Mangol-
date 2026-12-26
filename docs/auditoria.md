# Auditoria do MANGOLÉ (26 dez 2026)

**Âmbito:**
- versão de desenvolvimento (`:5173`) e versão final (`:3001`);
- telemóvel simulado (390×760 e 760×360);
- código do servidor e testes.

## Resultado

| Área | Medido | Estado |
|---|---|---|
| Consola | 0 erros. Avisos: `toNonIndexed` (18×) e pedido de ecrã inteiro sem gesto (4×) | **corrigido**: 0 avisos |
| Desempenho (simulação) | ~56 fps, 94 chamadas de desenho, ~100 mil triângulos, 21 texturas, ~35 MB de memória JS | bom; falta medir num Android fraco |
| Lighthouse: boas práticas | 100 | ok |
| Lighthouse: acessibilidade | 87, por o zoom estar bloqueado (`maximum-scale=1`) | **corrigido**: zoom permitido nos menus; o jogo 3D continua sem zoom acidental. Depois: **100** |
| Lighthouse: SEO | 91, por o `robots.txt` ser inválido (o servidor devolvia a página do jogo) | **corrigido**: `robots.txt` real. Depois: **100** |
| Servidor: mensagens | limite de mensagens por segundo, 16 KB por mensagem, tempos de espera nas ações e trabalhos, validação de velocidade, scrypt, limite de tentativas de login | ok |
| Servidor: ficheiros estáticos | a proteção contra acesso fora da pasta aceitava pastas vizinhas começadas por `dist` | **corrigido** |
| Chat | nenhum filtro: telefones, emails, links e insultos passavam | **corrigido**: filtro no servidor, aviso ao jogador e silêncio de 5 min após 3 mensagens filtradas num minuto |
| Testes | 15 | **18** (filtro de chat e chat filtrado de ponta a ponta) |

## Ainda por fazer (do [design](design.md))

- **Denunciar, bloquear e moderadores:** a etapa 1 do design só ficou parcial (falta isto).
- **Faixa de idade no registo:** ainda não existe.
- **Qualidade gráfica:**
  - O jogo desenha com resolução 1× mesmo em ecrãs 2×. É rápido, mas menos nítido.
  - Uma opção "Qualidade alta" nas Definições resolveria isto.
- **Testes num telemóvel real:** Android fraco e iPhone.
