# Roteiro

| Etapa | Estado |
|---|---|
| 1. Motor 3D, movimento, câmara, ambiente | ✅ |
| 2. Primeiro bairro jogável de Luanda | ✅ zona central |
| 3. Veículos e condução | ✅ |
| 4. NPCs, trânsito, interações | ✅ |
| 5. Missões e história original | ✅ capítulo 1 ("Filho da Banda", 6 missões + trabalhos) |
| 6. Multijogador e jogadores sincronizados | ✅ base (instâncias, AOI, validação) |
| 7. Chat de texto e voz por proximidade | ✅ texto · 🟡 voz (testar com microfones reais, juntar STUN/TURN) |
| 8. Economia, empregos, propriedades | ✅ base: banco, casas, carros, combustível, 5 empregos, roupa, hospital, polícia |
| 9. Outras cidades | ⏳ |
| 10. Otimização e lançamento público | ⏳ |

## Próximos passos (por prioridade)

1. **Vida real, parte 2:** interiores das casas com decoração, negócios próprios (cantina, barbearia) com empregados, mais empregos (pescador na Ilha, DJ, professor), escola/cursos, futebol na praia, igreja e festas com hora marcada, relações entre jogadores.
2. **Polícia, parte 2:** polícias a pé, bloqueios na estrada, missões como agente da polícia; capítulo 2 da história (o confronto com o Mabeco).
3. **Social:** amigos, grupos, missões cooperativas (ex.: duas pessoas num candongueiro), eventos da comunidade (festa de kuduro na Ilha com hora marcada).
4. **Rede para Angola:** protocolo binário com deltas; previsão do lado do cliente para veículos de outros jogadores; modo "dados móveis" com snapshots a 5 Hz.
5. **Mapa real:** ferramenta de importação OpenStreetMap (Overpass → `CityMap`), elevação (SRTM) para Lubango/Huambo; mais bairros de Luanda (Talatona, Kilamba, Viana, Cazenga, Sambizanga).
6. **Outras cidades:** Benguela/Lobito, Huambo, Lubango (Cristo Rei, Serra da Leba), Namibe (deserto), Cabinda — com viagens entre cidades.
7. **Servidores:** processos por região, Redis para sessões e diretório de instâncias, SFU para voz, CI com load tests.
8. **Gráficos:** WebGPU quando disponível, modelos de personagem mais detalhados, interiores.
