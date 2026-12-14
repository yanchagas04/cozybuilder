# AGENTS.md

Guia para agentes de código (Claude Code, Codex, Copilot etc.) que trabalham no CozyBuilder.
Leia também o [PLAN.md](PLAN.md) para saber o que está em andamento e o que vem a seguir.

## O projeto

City builder low-poly que roda no navegador. TypeScript estrito + Three.js + Vite, sem framework de UI
(a interface é DOM puro em `src/ui/UI.ts`). Não há backend: o save fica no `localStorage` ou em um
arquivo JSON exportado.

## Comandos

```bash
npm install
npm run dev        # servidor Vite em http://localhost:5173
npm test           # vitest (tests/)
npm run balance    # relatório de ritmo do jogo com um jogador automático (docs/fase-2.md)
npm run lint       # Biome: lint + formatação, só verifica (é o que o CI roda)
npm run format     # Biome: corrige formatação e lint seguro
npm run typecheck  # tsc (noEmit) em src/ e tests/; também roda dentro de `npm run build`
npm run build      # tsc + vite build → dist/
npm run translate -- fr   # gera src/i18n/locales/fr.json via API MyMemory (precisa de rede)
```

Antes de dar uma tarefa por concluída: `npm run lint`, `npm run typecheck` e `npm test` passando.
O estilo está em `biome.json` (aspas simples, ponto e vírgula, 2 espaços, linhas de até 140).
O CI (`.github/workflows/ci.yml`) roda os três em PRs para `main`.

## Mapa do código

| Pasta | Responsabilidade |
| --- | --- |
| `src/main.ts` | Ponto de entrada: cria cena, `Game`, câmera, UI; converte mouse em ponto no chão e despacha para a ferramenta ativa; atalhos de teclado; loop de render. |
| `src/core/Game.ts` | Estado do jogo e orquestração: estradas, zonas, prédios, dinheiro, empréstimo, `simDay()`, `serialize()`/`load()`. É o arquivo central. |
| `src/core/SaveSystem.ts` | Salvar/carregar (`localStorage` chave `cozybuilder-save`), exportar/importar JSON, validação do formato (`v: 2`; a v1 é migrada em `Game.load`). |
| `src/core/EventBus.ts` | Emissor de eventos tipado (`toast`, `month`, `changed`). |
| `src/roads/` | `RoadGraph`: grafo de nós/segmentos com curvas Bézier quadráticas, snap, planejamento (`plan`) e aplicação (`commit`) de estradas, divisão em cruzamentos, componentes conectadas. `RoadRenderer`: malhas das estradas. |
| `src/zoning/` | `ZoneGrid`: células de 8 m ao longo das estradas (até 4 de profundidade), reconstruídas quando a rede muda. `ZoneRenderer`: overlay das zonas. |
| `src/buildings/` | `BuildingDefs`: números de balanceamento (capacidade, consumo, custos, redes). `BuildingFactory`: geometria procedural. `BuildingRenderer`: malhas, ícones, destaque e animação. |
| `src/sim/` | Lógica sem Three.js: `Building` (estado), `Day` (um dia dos prédios), `Lifecycle` (ocupação, nível, abandono), `Growth` (prédios novos), `CityStats`, `Demand` (RCI), `Economy`, `Utilities` (quem é atendido), `Network` (postes, canos, distâncias), `Milestones`, `Difficulty`, `TerrainMaps`, `Pollution`, `AutoNetwork` (rede acompanhando ruas). |
| `src/tools/` | Ferramentas do jogador, implementando a interface `Tool` (`move/down/up/cancel/key`). |
| `src/render/` | Cena, câmera, terreno, árvores, materiais/paleta, ícones, `GeoBuilder` (mescla de geometrias), `NetworkRenderer` (postes, fios, vista subterrânea), `OverlayRenderer` (mapas de calor). |
| `src/math/` | `bezier.ts` (vetores 2D `{x, z}`, curvas, interseções), `random.ts` (`Rng` com semente) e `SpatialHash`. |
| `src/i18n/` | `t(key, params)`, troca de idioma, tradução automática com cache. Locales em `src/i18n/locales/*.json`. |
| `src/ui/` | HUD, barra de ferramentas, painéis, tooltips (`UI.ts`) e `styles.css`. |
| `tests/` | `core.test.ts`: geometria, grafo, zonas e funções de simulação. `game.test.ts`: o `Game` inteiro, sem renderização. `balance.test.ts`: guarda do ritmo, com o simulador de `tests/support/balance.ts`. |
| `scripts/translate.ts` | Gera arquivos de idioma revisáveis a partir do `en.json`. |

## Conceitos e convenções

- **Coordenadas**: o mundo é o plano XZ, Y para cima. Vetores 2D são `V2 = { x, z }`. Unidade = metro.
  O mapa construível vai de `-MAP_HALF` a `MAP_HALF` (600) em X e Z.
- **Separação lógica/visual**: `RoadGraph`, `ZoneGrid` e `src/sim/*` não dependem do Three.js e são testáveis
  em Node. Mantenha assim: nada de `THREE` em `src/sim`, `src/math`, `RoadGraph` ou `ZoneGrid`.
  O visual (`RoadRenderer`, `ZoneRenderer`, `BuildingRenderer`) é derivado do estado lógico.
- **Aleatoriedade**: na simulação, nunca use `Math.random()`; receba o gerador (`random`) por parâmetro.
  O `Game` guarda um `Rng` cujo estado vai no save, então a partida carregada continua igual.
- **Fluxo de mudanças**: alterações em estradas ou serviços passam por `Game.refreshLayout()`, que
  reconstrói as células (preservando zona e prédio via `CellMemo`), remove prédios que perderam o lote
  e invalida as redes. Postes e canos mudam `networks.version`. As distâncias e ligações dos lotes são
  recalculadas sob demanda (`ensureGrids`); estradas não levam energia nem água.
- **Simulação**: `Game.update(dt)` avança dias conforme a velocidade (`DAYS_PER_SEC`); cada dia roda
  `simDay()` (`simulateBuildings` → `planGrowth` → demanda → orçamento) e,
  a cada `DAYS_PER_MONTH` (30) dias, `endOfMonth()` aplica o saldo.
- **Balanceamento**: números ficam em `BuildingDefs.ts`, `Economy.ts`, `Demand.ts`, `Milestones.ts`, `Difficulty.ts`, `LIFECYCLE`, `GROWTH` e `ROAD_TYPES`.
  Não espalhe constantes mágicas novas por `Game.ts`; centralize-as nesses arquivos.
- **Textos**: toda string visível ao jogador passa por `t('chave')`. Ao criar uma chave, adicione-a em
  **`en.json`, `pt.json` e `es.json`** (o `en` é a fonte da tradução automática e o fallback).
  No HTML use `data-i18n` / `data-i18n-title` e `applyDom()`.
- **Mensagens ao jogador**: `game.toast(chave, params, 'info' | 'error')`.
- **Dinheiro**: preços base passam por `game.price(base)` (dificuldade); gaste com `game.spend(preço)`, que já
  recusa e avisa quando falta. Use `game.canAfford`, nunca `game.money >= x` (sandbox).
- **Construção nova**: precisa estar no `unlocks` de um marco em `src/sim/Milestones.ts`.
- **Novas ferramentas**: implemente `Tool` em `src/tools/`, registre o callback em `main.ts` (objeto passado
  ao `UI`) e o botão em `UI.ts`.
- **Save**: qualquer campo novo de estado persistente entra em `SaveData`, `serialize()` e `load()`.
  Se mudar o formato de forma incompatível, suba `v` e escreva a migração em `parseSave` —
  saves antigos dos jogadores não podem simplesmente quebrar.
- **Idioma dos comentários e commits**: português. Commits no estilo Conventional Commits
  (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`).

## Testes

- Não há testes de renderização; valide mudanças visuais rodando `npm run dev`.
- Testes do `Game` usam `new Game(new THREE.Scene(), semente)` e `game.simDay()`. Para repetir uma partida nova,
  passe a semente a `game.reset(modo, semente)`.
  `src/render/Icons` precisa de mock (desenha em `<canvas>`); veja `tests/game.test.ts`.
- Compare saves depois de passar por JSON (há diferenças como `-0` e `0`).
- Mudou números de balanceamento? Rode `npm run balance` antes e depois e registre em `docs/fase-2.md`.

## Cuidados

- `dist/` e `node_modules/` não são versionados.
- A tradução automática chama uma API externa gratuita (MyMemory) com limite diário; não a chame em testes.
- Performance: o mapa pode ter milhares de células e prédios. Evite varreduras O(n²) por frame;
  use `SpatialHash` e as flags de "sujo" existentes.
