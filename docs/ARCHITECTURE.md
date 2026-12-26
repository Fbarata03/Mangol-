# Arquitetura do MANGOLÉ

## Visão geral

```
 Browser (client/)                         Servidor (server/)                 Armazenamento
 ┌──────────────────────────────┐  /api   ┌──────────────────────────┐      ┌─────────────────┐
 │ UI (HTML/CSS)  Menus, HUD,   │ ──────► │ HTTP: registo, login,    │ ───► │ FileStorage     │
 │ dock, chat, missões          │  REST   │ perfil, personagem       │      │ (JSON, default) │
 │                              │         │                          │      │   ou            │
 │ Game loop (Three.js)         │  /ws    │ GameServer               │      │ PostgreSQL      │
 │  World · Player · Vehicles   │ ◄─────► │  instâncias · AOI ·      │      └─────────────────┘
 │  Traffic · Pedestrians ·     │  JSON   │  validação · chat ·      │
 │  Missions · Audio · Net      │         │  recompensas · loja ·    │      (Redis: reservado para
 └──────────────────────────────┘         │  sinalização WebRTC      │       várias instâncias de
            ▲  WebRTC áudio P2P           └──────────────────────────┘       servidor)
            └──── entre jogadores próximos
```

O pacote `shared/` é importado tal como está pelo cliente (via Vite) e pelo servidor (via `tsx`): o mesmo código gera a cidade, as colisões, as regras dos veículos e as missões nos dois lados. É isto que permite ao servidor validar o que os clientes dizem.

## Mundo

- **Dados do mapa** (`shared/src/world/luanda.ts`): retângulos de terra, estradas com nome e largura, bairros com estilo de arquitetura, áreas reservadas (praças, monumentos), pontos de referência. Coordenadas em metros; x = este, z = sul. A origem geográfica de cada cidade é uma latitude/longitude real (`shared/src/geo.ts`), para que futuras cidades fiquem na posição relativa certa.
- **Gerador** (`shared/src/world/cityGen.ts`): divide a terra em quarteirões pelas estradas, subdivide quarteirões em lotes (BSP) com parâmetros por estilo (torres na Marginal, coloniais na Baixa, casas de chapa no musseque), constrói o grafo de estradas e as colisões (grelha espacial de AABBs). É determinístico (PRNG com semente): cliente e servidor obtêm exatamente a mesma cidade.
- **Renderização** (`client/src/world/`): geometria escrita diretamente num `BufferGeometry` por chunk de 160 m (poucas draw calls). Texturas geradas em canvas (fachadas com janelas e mapa emissivo noturno, asfalto, areia, bandeira, padrões de pano) — zero downloads. Vegetação, imbondeiros e postes com `InstancedMesh`.
- **Streaming e LOD**: chunks construídos quando a câmara se aproxima (orçamento de N chunks por frame) e destruídos quando longe; detalhe de telhado só perto; peões longe são substituídos por impostores de 2 caixas; veículos e personagens fundem as peças por material.

## Simulação no cliente

- `core/Game.ts` — renderer, cena, ciclo principal, modos (`menu` cinematográfico, `creator`, `play`), resolução adaptativa.
- `core/Input.ts` — teclado, rato e comandos (Gamepad API, mapeamento standard → os mesmos códigos de tecla).
- `player/` — controlador (andar/correr/saltar/nadar, colisão círculo-vs-AABB) e modelo procedural com animação por código.
- `vehicles/` — física arcade (modelo de bicicleta + aderência lateral + travão de mão), colisões com a cidade e entre veículos (troca de momento por massa), danos.
- `npc/Traffic.ts` — carros seguem faixas do grafo pela direita, curvas de Bézier nos cruzamentos, travam para obstáculos e semáforos. Os semáforos dependem só do relógio (`Date.now()`), por isso todos os clientes vêem as mesmas cores sem mensagens de rede.
- `npc/Pedestrians.ts` — grafo de esquinas de passeio derivado das estradas; esperam pelo vermelho para atravessar; reagem a carros e ao jogador.
- `missions/` — executor de missões a partir de dados (`shared/src/missions.ts`).
- `audio/GameAudio.ts` — Web Audio: rádio com música original gerada por sequenciador, motores, ambiente.

## Multijogador

**Modelo de autoridade (atual):** o cliente simula o seu próprio movimento (resposta imediata mesmo com latência alta) e o servidor **valida** cada estado: forma, limites do mapa, velocidade máxima física (a pé ou pelo tipo de veículo) e frequência. Estados impossíveis são rejeitados e o cliente é puxado de volta (`correct`). Tudo o que tem valor — dinheiro, recompensas de missões (pré-requisitos, duração mínima, posição de fim), compras (proximidade do vendedor, saldo) e persistência — é decidido **só no servidor**.

**Instâncias:** cada `Instance` é uma sessão de mundo partilhada com limite configurável; quando enche, abre-se outra automaticamente. Hoje várias instâncias vivem num processo; o próximo passo é processos/máquinas separados por região, com Redis para sessões e um diretório de instâncias.

**Área de interesse:** a cada snapshot (10 Hz) o servidor envia a cada cliente só os jogadores num raio de 250 m. Da primeira vez que alguém entra no raio envia-se `info` (nome, aparência); depois só arrays compactos quantizados (posição em dm, ângulos em centi-radianos). O cliente desenha os outros ~120 ms no passado com interpolação.

**Proteções:** token bucket por ligação, limite de tamanho de mensagens, chat com rate limit e limpeza de caracteres de controlo, uma ligação por conta, scrypt + `timingSafeEqual` para palavras-passe, bloqueio após falhas de login, dados de clientes sempre sanitizados (`sanitizeLook`, `sanitizeProfile`, `sanitizeName`), texto de outros jogadores só via `textContent`.

**Voz:** WebRTC P2P (mesh). O servidor diz a cada cliente quem está a menos de 45 m e só reencaminha sinalização entre jogadores próximos. O volume desce com a distância. Para multidões será preciso um SFU (ex.: mediasoup/LiveKit) — mesh não escala.

## Desempenho e Angola

- Sem ficheiros de assets para descarregar: geometria, texturas e áudio gerados no browser. (As fontes vêm do Google Fonts com fallback de sistema.)
- Presets Baixo/Médio/Alto (sombras, distância de desenho, nº de peões e carros, partículas de chuva) e deteção automática pela memória/CPU.
- Resolução adaptativa quando os FPS caem abaixo de 40.
- Rede: só se envia estado quando muda; a AOI limita a largura de banda ao que está perto. Próximo passo: protocolo binário com deltas.

## Preparação para a cloud

- Configuração por variáveis de ambiente (`.env.example`), sem valores fixos.
- `Storage` é uma interface (ficheiro/PostgreSQL); as sessões estão isoladas em `Auth` para trocar por Redis.
- Health check em `/api/health` com nº de jogadores, instâncias e tempo de tick.
- `ALLOWED_ORIGINS` para restringir o WebSocket em produção.
- O cliente é um build estático (`npm run build`) servível por qualquer CDN.
