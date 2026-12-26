# MANGOLÉ

Jogo de mundo aberto angolano, multijogador, que corre no browser. Primeira área jogável: **Luanda central** — Marginal, Baixa, Mutamba, Ilha, Chicala, Kinaxixi, Largo da Independência, Fortaleza de São Miguel, Memorial e Porto.

Tudo corre **localmente**, sem servidores pagos nem serviços externos obrigatórios.

## Arrancar

Requisitos: **Node.js 20+** (testado com Node 24) e um browser com WebGL 2 (Chrome, Edge, Firefox).

```bash
npm install
npm run dev
```

Abre **http://localhost:5173**. O comando arranca:

- o cliente (Vite) em `:5173`, com atualização automática ao editar código;
- o servidor de jogo (Node + WebSocket) em `:3001` — o Vite faz proxy de `/api` e `/ws`.

Sem configurar nada, contas e perfis ficam em `server/data/mangole-db.json`.

| Comando | O que faz |
|---|---|
| `npm run dev` | Cliente + servidor em modo desenvolvimento |
| `npm run dev:client` / `npm run dev:server` | Só um dos dois |
| `npm test` | Testes (mundo, colisões, missões, contas, multijogador real com 2 clientes) |
| `npm run typecheck` | Verificação de tipos TypeScript dos 3 pacotes |
| `npm run build` | Build de produção do cliente (`client/dist`) |
| `npm run loadtest -- 100` | 100 jogadores-bot durante 30 s; mostra tick e largura de banda |
| `npm run loadtest -- 1 --stay` | Um bot a andar na Mutamba (para ver o multijogador sozinho) |
| `npm run db:up` | PostgreSQL (e Redis reservado) via Docker — opcional |

### Web app (produção local, telemóvel e instalação)

```bash
npm run build      # compila o jogo para client/dist
npm start          # um só endereço: http://localhost:3001 (jogo + API + multijogador)
```

- **Telemóvel/tablet na mesma rede Wi-Fi:** abre `http://<IP-do-PC>:3001` (ou `:5173` em desenvolvimento). Aparecem controlos táteis: joystick à esquerda, arrastar à direita para a câmara, botões Saltar, Carro, Ação, Correr, Buzina e Pausa.
- **Instalar como app:** no build de produção o menu mostra **Instalar a app** (Chrome/Edge/Android). O service worker guarda o jogo em cache para abrir rápido em internet lenta; a API e o multijogador nunca são guardados em cache.

### PostgreSQL (opcional)

```bash
npm run db:up                 # precisa do Docker Desktop a correr
cp .env.example .env          # e descomenta DATABASE_URL
npm run dev
```

O esquema (`server/db/schema.sql`) é aplicado automaticamente no arranque. *Ainda não foi testado contra uma base de dados real neste computador (o Docker não estava a correr); o modo ficheiro é o testado.*

## Controlos

| Ação | Teclado / rato | Comando (PS4/PS5/Xbox/genérico) |
|---|---|---|
| Andar · conduzir | WASD / setas | Analógico esquerdo · R2 acelerar, L2 travar/marcha-atrás |
| Câmara | Rato (clica para capturar) ou arrastar · roda = zoom | Analógico direito |
| Correr | Shift | L3 ou analógico no máximo |
| Saltar · travão de mão | Espaço | ✕ / A |
| Entrar / sair de veículo | F | △ / Y |
| Falar · interagir | E | ▢ / X |
| Buzina · sirene · rádio | H · G · R | ○ · L1 · R1 |
| Mapa · missões · mochila · telemóvel · gestos | M · J · I · P · B | Share · ↑ · ↓ · — · — |
| Terminar turno de trabalho | K | — |
| Chat · voz (online) | T · V | ← · → |
| Pausa | Esc | Options |

Comandos de PlayStation 3 no Windows precisam de um driver (ex.: DsHidMini) para o browser os ver. Qualquer comando com "standard mapping" funciona.

## O que já existe

**Estado honesto** — ✅ funcional · 🟡 base funcional, a evoluir · ⏳ ainda não implementado.

| Área | Estado |
|---|---|
| Motor 3D (Three.js/WebGL 2), câmara 3.ª pessoa com colisão | ✅ |
| Luanda central gerada proceduralmente a partir de dados geográficos aproximados | ✅ |
| Streaming de edifícios por chunks + LOD (telhados/caixas de água só perto) | ✅ |
| Dia/noite, sol com sombras, chuva tropical, trovoada, janelas iluminadas | ✅ |
| Qualidade Baixo/Médio/Alto + resolução adaptativa + medidor de FPS | ✅ |
| Personagem: andar, correr (energia), saltar, nadar, animações, gestos | ✅ |
| Criação de personagem (corpo, pele, 7 cabelos, roupa com padrões de pano, origem) | ✅ |
| 9 veículos com condução diferente, danos, fumo/fogo, afundar | ✅ |
| Entrar/sair com animação, tirar o carro a um condutor do trânsito | ✅ |
| Trânsito pela direita com semáforos sincronizados, peões com reações e falas | ✅ |
| História "Filho da Banda": 6 missões + 2 trabalhos repetíveis + 9 descobertas | ✅ |
| Tipos de missão: diálogo, ir a, conduzir, apanhar passageiros, entregar, corrida, perseguição, dança | ✅ |
| Contas (scrypt), sessões, perfis persistentes | ✅ |
| Multijogador: instâncias, AOI, interpolação, validação de velocidade, carros sincronizados | ✅ |
| Recompensas e compras validadas pelo servidor (autoritativo para a economia) | ✅ |
| Chat global e de proximidade | ✅ |
| Voz por proximidade (WebRTC P2P, sinalização pelo servidor) | 🟡 falta testar com 2 microfones reais; sem STUN/TURN só funciona em LAN/localhost |
| Som: motores, buzinas, ambiente, rádio com Kuduro/Semba/Kizomba originais | ✅ |
| Comandos de consola com vibração | ✅ (testado o mapeamento; sem comando físico ligado durante o desenvolvimento) |
| **Vida real:** fome e energia, comer, dormir em casa (passa 8 h) | ✅ |
| Casas para arrendar (semanal) ou comprar: Rangel, Baixa, Marginal · garagem | ✅ |
| Entrar em casa: interiores 3D com cama, chuveiro, fogão (cozinhar com mantimentos + gás), frigorífico, TV, sofá, guarda-roupa | ✅ |
| Rua viva (300+ objetos): grelhadores, coco, água, kitandas, recargas, engraxadores, lavadores de carros, oficinas e barbeiros de rua, dominó, chafarizes, botijas, cantinas, kínguilas, roboteiros, geradores | ✅ compras validadas no servidor |
| Pesca de canoa na Ilha, ginásio ao ar livre na Marginal, futebol na praia com bola com física, lombas e buracos que estragam o carro | ✅ |
| Higiene (banho, chafariz) e forma física | ✅ |
| Banco: caixas ATM, depositar/levantar; dinheiro no bolso perde-se se fores preso/hospitalizado | ✅ |
| Empregos por turno: entregador, candongueiro, mecânico, zungueiro, segurança | ✅ salário validado no servidor |
| Stand de automóveis (6 modelos), carros próprios, combustível e bombas de gasolina | ✅ |
| Loja de roupa e barbearia (mudar visual a pagar) | ✅ |
| Hospital (tratamento, acordar lá ao desmaiar) | ✅ |
| Polícia: estrelas de procurado, perseguição com sirenes, prisão e multas, esquadra | ✅ (perseguição só a carro) |
| Negócios próprios, decoração da casa, relações/namoro, interiores de lojas | ⏳ |
| Amigos e grupos | ⏳ |
| Polícia (perseguições, nível de procurado) e missões cooperativas | ⏳ |
| Outras cidades (Benguela, Huambo, Lubango…) | ⏳ coordenadas reais já registadas em `shared/src/geo.ts` |
| Importação de ruas do OpenStreetMap | ⏳ |
| Movimento 100% autoritativo no servidor (hoje: cliente simula, servidor valida) | ⏳ |
| Protocolo binário/delta para poupar dados | ⏳ |

### Capacidade medida (não estimada)

`npm run loadtest -- 100` neste computador de desenvolvimento: 100 bots repartidos automaticamente em 2 instâncias (64 + 36), **tick do servidor 0–4 ms** (orçamento 50 ms), **11–19 KB/s recebidos por jogador** num cenário muito denso (todos a ver todos). O limite de 64 jogadores por instância é configurável (`MAX_PLAYERS_PER_INSTANCE`) e **não foi medido para além de 100 jogadores** — faz load tests no hardware de produção antes de o subir.

## Estrutura

```
shared/   Dados e lógica partilhados cliente/servidor (mapa, gerador da cidade, colisões,
          veículos, personagens, missões, protocolo de rede, cultura/falas)
server/   Servidor Node: HTTP (contas, perfis) + WebSocket (jogo), armazenamento ficheiro/PostgreSQL
client/   Jogo no browser: Vite + TypeScript + Three.js, UI em HTML/CSS
docs/     ARCHITECTURE.md (como funciona) e ROADMAP.md (próximas etapas)
```

Mais detalhe: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/ROADMAP.md](docs/ROADMAP.md) · [docs/analise.md](docs/analise.md) (análise de referência) · [docs/design.md](docs/design.md) (design) · [docs/auditoria.md](docs/auditoria.md) (auditoria)

## Cultura e direitos

Personagens, história, veículos, música e sons são originais (gerados por código). Sem marcas reais, sem imagens do Google Maps, sem conteúdo do GTA. O mapa de Luanda é uma aproximação feita à mão inspirada na geografia real. Sem compras com dinheiro real: o kumbu é só dinheiro do jogo.
