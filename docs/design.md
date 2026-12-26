# MANGOLÉ: documento de design (Fase 2)

Base:
- a análise em [analise.md](analise.md);
- o código que já existe neste repositório.

Regra de ouro: **tudo grátis**.
- Não há moeda paga, compras com dinheiro real, anúncios nem Stripe.
- O Kwanza do jogo (**Kz**) é dinheiro de jogo: não vale nada fora do jogo, não se compra nem se vende.

Estado: **proposta, à espera da tua aprovação.** A Fase 3 só começa depois de aprovares.

---

## 1. O que já existe no MANGOLÉ (e se reaproveita)

| Área | Já feito | Onde |
|---|---|---|
| Mundo | Luanda 3D com geografia real (dados abertos), bairros, trânsito, peões, semáforos, praia da Ilha | `shared/src/world/`, `client/src/world/` |
| Personagem | Criador com corpo, cabelo, roupa e origem; animações | `shared/src/character.ts`, `client/src/player/` |
| Economia | Kz no bolso e no banco; comida, combustível, hospital, stand de carros, roupa, multas; tudo decidido por funções puras partilhadas | `shared/src/economy.ts`, `shared/src/street.ts` |
| Trabalhos | 5 trabalhos (entregador, candongueiro, mecânico, zungueiro, segurança) com limites anti-batota | `shared/src/economy.ts` (JOBS), `client/src/life/Jobs.ts` |
| Casa | 3 casas para arrendar ou comprar; dormir, tomar banho, cozinhar, guarda-roupa, garagem; interiores | `economy.ts`, `client/src/life/Interiors.ts` |
| Necessidades | Fome, energia, higiene, forma física | `shared/src/profile.ts` |
| Multijogador | Servidor com autoridade, instâncias, área de interesse de 250 m, 10 snapshots/s, voz por proximidade (WebRTC), chat global e chat de perto | `server/src/game/GameServer.ts` |
| Contas | Registo e login com scrypt; perfis em ficheiro ou PostgreSQL | `server/src/auth/`, `server/src/storage/` |
| Telemóvel | Barra de baixo, telemóvel do jogo, mapa, missões, mochila, gestos; controlos por teclado, toque e comando; vertical e horizontal | `client/src/ui/` |
| App | PWA instalável; o servidor serve o jogo | `client/public/`, `server/src/index.ts` |

**Conclusão:** a versão mínima pedida (personagem, 1 bairro, 2 trabalhos, casa e chat) **já existe e joga-se**. O que falta para ela ser um bom jogo social e seguro está na secção 8.

---

## 2. Mecânica a mecânica: manter, melhorar ou deixar de fora

| Mecânica da referência | Decisão | Porquê |
|---|---|---|
| Jogar antes de criar conta | **Manter** (já existe: modo local sem conta) | Menos fricção nos primeiros minutos. |
| Criador em 3 passos + "Surpreende-me" | **Manter** (já existe) | É um padrão comum e funciona. |
| Visita guiada à cidade | **Melhorar** | Em vez de diapositivos: uma primeira missão a conduzir, com o Tio Zeca a mostrar 4 sítios a sério (ATM, roulotte, Centro de Emprego, casa). |
| Trabalho por turnos ("receber turno") | **Melhorar** | No MANGOLÉ trabalha-se **a jogar** (conduzir o candongueiro, entregar, reparar), não à espera. O turno passa a ser "trabalhar X tarefas" e recebe-se no fim, com bónus. |
| Moeda grátis transferível | **Manter, com limites** | Enviar Kz a amigos, com limite diário e registo no servidor, para impedir lavagem de contas e batota. |
| Moeda premium paga | **Deixar de fora** | Tudo grátis. Os cosméticos ganham-se a jogar. |
| Raspadinha, lotaria, apostas | **Deixar de fora** | Jogo de sorte, mesmo com moeda falsa, é mau para menores e não acrescenta nada à vida real. Em troca: "Kermesse de bairro" com jogos de habilidade. |
| Anúncios no jogo | **Deixar de fora** | Sem publicidade. Os outdoors mostram negócios dos próprios jogadores. |
| Casa com modo decorar | **Manter e melhorar** | Grelha 3D dentro do interior que já existe; móveis feitos por artesãos angolanos (ver diferença 3). |
| Visitas e portas trancadas | **Manter** | Privacidade: só entra quem convidas. |
| Empregados de casa | **Deixar de fora (por agora)** | Não é essencial; fica para depois. |
| Rede social interna | **Melhorar, mais tarde** | "Mural do bairro" com moderação forte. Fora da versão mínima. |
| Namoro e casamento entre jogadores | **Manter, só adultos e com consentimento** | Ver a secção 6 (proteção de menores). |
| Chat e voz | **Manter e melhorar** (já existem) | Falta o filtro, denunciar, bloquear e silenciar. É a etapa 1. |
| Jet ski, kart, minijogos | **Melhorar** | O MANGOLÉ já tem condução livre; as corridas acontecem na cidade real (Marginal, Ilha). |
| Câmara de cima / primeira pessoa | **Melhorar** | Câmara de terceira pessoa livre, a pé e a conduzir (já existe). |

---

## 3. Cinco diferenças fortes, com identidade angolana

1. **Luanda a sério, para conduzir.**
   - Mapa 3D com a geografia real: Marginal, Mutamba, Kinaxixi, Ilha, Rangel.
   - Trânsito e candongueiros.
   - Vais de um bairro a outro **a conduzir**, não por teletransporte.
2. **Trabalhos jogáveis, não temporizadores.**
   - Candongueiro: apanhar passageiros e gritar a rota.
   - Zungueira: vender a pé.
   - Kupapata: entregas.
   - Mecânico de rua: reparar carros na berma.
   - Ganha-se pela habilidade e pelo tempo jogado, nunca por pagar.
3. **Kitanda e artesanato.**
   - Os móveis e as roupas vêm de "artesãos" do jogo: cestaria, panos e padrões Sona, mobiliário de madeira.
   - Os jogadores podem abrir uma **kitanda** na rua para vender o que produzem a outros jogadores, por Kz de jogo.
4. **Rádio e cultura de bairro.**
   - Rádio procedimental (Kuduro, Semba, Kizomba; já existe).
   - Festas de bairro ao sábado, com dança por gestos.
   - Futebol na praia da Ilha.
   - Eventos marcados pelo relógio do jogo.
5. **Para toda a família, com segurança.**
   - Ao contrário da referência (só 18+), o MANGOLÉ tem **dois modos de idade**: menores jogam com chat filtrado e sem namoro.
   - Sem jogos de sorte e sem compras. Os pais podem deixar os filhos jogar.

---

## 4. Modelo de dados

Hoje o servidor guarda o perfil como um documento JSON (`profiles.data`), mais `users` e `reward_log` em `server/db/schema.sql`. Proposta:

```text
users        (id, username, password_hash, created_at,
              age_band ENUM('minor','adult'),   -- declarado no registo; menor por defeito se não responder
              muted_until, banned_until, role ENUM('player','mod','admin'))
profiles     (user_id PK, data JSONB, money BIGINT, updated_at)          -- já existe
  data: { name, look, origin, money, bank, inventory, stats, needs,
          houses[], rentals{}, vehicles[], completedMissions[],      -- já existe
          furniture: { [houseId]: [{ item, x, z, rot }] } }         -- novo
friendships  (a, b, status ENUM('pending','accepted'), created_at)   -- novo; a<b
relationship (a, b, kind ENUM('dating','married'), since, proposed_by) -- novo; só adultos
blocks       (blocker, blocked, created_at)                          -- novo
reports      (id, reporter, target, reason, context JSONB, created_at, status, handled_by) -- novo
chat_log     (id, user_id, channel, text, created_at)  -- guardado 30 dias, só para denúncias -- novo
reward_log   (id, user_id, reason, amount, created_at) -- já existe; passa a registar TODO o Kz que entra ou sai
transfers    (id, from, to, amount, created_at)        -- novo; envio de Kz entre jogadores
```

- Os itens (`FOODS`, `ITEMS`, móveis, roupas) ficam em código partilhado (`shared/src/`), para o cliente e o servidor terem a mesma lista e os mesmos preços.
- Não se guarda email nem data de nascimento: só a faixa de idade (o mínimo necessário).

---

## 5. Arquitetura multijogador

O que já existe mantém-se:

```text
Browser (Three.js + TS)  ──WebSocket──▶  Node (GameServer)  ──▶  PostgreSQL (ou ficheiro)
        │  ◀── snapshots 10/s, AOI 250 m ──┘          │
        └── WebRTC voz por proximidade (sinalização pelo servidor)
```

- **Autoridade do servidor** (regra fixa):
  - O cliente só envia **intenções**: `act`, `job`, `sact`, `buy`, `chat`.
  - O servidor corre as mesmas funções puras (`performAction`, `performStreetAction`) e devolve o perfil corrigido.
  - Dinheiro, recompensas, compras, transferências e móveis colocados **são sempre decididos no servidor**.
  - O movimento é previsto no cliente e validado no servidor (velocidade e limites; já existe).
- **Anti-batota:**
  - Os trabalhos têm intervalo mínimo e distância mínima entre tarefas (já existe).
  - Transferências: limite diário e registo.
  - Todo o Kz entra pelo `reward_log`.
- **Escala:** instâncias de até N jogadores; Redis para várias máquinas, quando for preciso (está no roteiro).
- **Tudo local e grátis:**
  - Corre no teu PC (`npm run dev` ou `npm start`).
  - Não usa Vercel, Supabase, Stripe nem Resend. Sem email, a palavra-passe esquecida é reposta por um administrador local.

---

## 6. Moderação e proteção de menores

**Chat:**
- **Filtro no servidor** antes de enviar a mensagem a outros jogadores:
  - lista de palavras (português, inglês e calão angolano), com tolerância a l33t e espaços;
  - bloqueio de números de telefone, emails, links e moradas: **ninguém partilha dados pessoais**;
  - menores: filtro mais estrito, e só chat com frases rápidas ou de perto.
- **Limites:** 1 mensagem a cada 0,7 s (já existe); silêncio automático de 5 min após 3 mensagens filtradas.
- **Denunciar:** um toque no nome do jogador. Guarda as últimas 20 mensagens como contexto.
- **Bloquear:** deixas de ver as mensagens dessa pessoa e de a ouvir, e ela não te pode convidar para nada.
- **Silenciar e banir:** comandos de moderador (`/mute`, `/ban`) e um painel local simples para rever denúncias.
- **Voz:** desligada por defeito; nunca disponível para menores.

**Namoro e casamento:**
- **Só entre duas contas adultas.** O servidor recusa o pedido se alguma for `minor`, mesmo que o cliente seja alterado.
- **Consentimento explícito:** pedido → aceitar ou recusar. Recusar é privado e definitivo durante 7 dias para o mesmo par.
- **Sem conteúdo sexual:** o namoro é ir juntos a sítios, gestos (dar a mão, abraço), morar na mesma casa e casamento com festa.
- **Fim:** qualquer um termina com um toque; bloquear termina automaticamente.
- **Menores não veem estas opções** e não podem receber pedidos.

---

## 7. Economia (valores atuais do código e propostas novas)

Os valores atuais estão em `shared/src/economy.ts` e `shared/src/culture.ts`.

| Categoria | Item | Valor (Kz de jogo) | Estado |
|---|---|---|---|
| **Ganhar** | Zungueiro(a) | 500 por venda (mínimo de 12 s entre vendas) | atual |
| | Segurança do banco | 700 por minuto | atual |
| | Entregador de kupapata | 900 por entrega | atual |
| | Candongueiro | 1 100 por corrida | atual |
| | Mecânico de rua | 1 300 por reparação | atual |
| | Missões da história | variável, por missão | atual |
| | Bónus de turno (10 tarefas seguidas) | +20% | **proposta** |
| | Kitanda (vender a jogadores) | preço definido por quem vende, menos 5% de taxa (o Kz sai do jogo) | **proposta** |
| **Gastar** | Comida de rua | 50 a 3 000 (água 50, ginguba 200, muamba 3 000) | atual |
| | Combustível | 300 por litro | atual |
| | Hospital | 2 500 | atual |
| | Multa | 5 000 | atual |
| | Roupa e cabelo | 3 500 | atual |
| | Casa no Rangel | 1 500 por semana ou 60 000 | atual |
| | Apartamento na Baixa | 4 000 por semana ou 180 000 | atual |
| | Penthouse na Marginal | 12 000 por semana ou 600 000 | atual |
| | Kupapata, carro, táxi, candongueiro, jipe, camião | 25 000, 60 000, 70 000, 90 000, 150 000, 250 000 | atual |
| | Móveis | 500 a 20 000 por peça | **proposta** |
| **Limites** | Enviar Kz a outro jogador | até 10 000 por dia | **proposta** |
| | Dinheiro perdido ao ser preso ou hospitalizado | parte do bolso; o banco está seguro | atual |

- **Ritmo:** com um trabalho do meio da tabela (cerca de 1 000 Kz a cada 25 s de jogo ativo), a casa mais barata compra-se em cerca de 30 min de trabalho. A penthouse é um objetivo de semanas.
- Ajustar depois de jogar.
- **Sem sorvedouros pagos:** o dinheiro sai do jogo por renda, comida, combustível, multas e taxa da kitanda.

---

## 8. Versão mínima e etapas da Fase 3

**Já existe (verificado):** personagem, Luanda (vários bairros), 5 trabalhos, casa (arrendar, comprar, dormir, cozinhar) e chat.

Cada etapa abaixo é pequena e jogável, com testes, verificação no telemóvel e commit.

1. **Chat seguro:**
   - filtro no servidor, bloqueio de dados pessoais, denunciar, bloquear, silenciar, faixa de idade no registo;
   - testes de servidor para o filtro e para o bloqueio.
2. **Primeiros 10 minutos:**
   - primeira missão guiada pelos 4 sítios-chave;
   - o "Como jogar" já existe; ligar as duas coisas.
3. **Turnos de trabalho:** o painel "Turno" mostra o progresso (X de 10 tarefas) e o bónus, recebido no servidor.
4. **Decorar a casa:** catálogo de móveis, colocar, rodar e guardar; o servidor valida a compra e a posição.
5. **Amigos:** pedir, aceitar, lista no telemóvel, ver onde está no mapa e convidar para casa.
6. **Namoro e casamento (só adultos):** pedidos com consentimento e verificação no servidor.
7. **Kitanda:** vender itens a outros jogadores, com troca segura no servidor.

Depois disto (fora da versão mínima): mural do bairro, festas de sábado, corridas na Marginal, mais cidades.

---

**Para aprovar:** diz "aprovado", ou o que queres mudar (por exemplo, a ordem das etapas, os valores da economia ou se queres o modo para menores).
