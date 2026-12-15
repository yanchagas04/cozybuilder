# PLAN.md

Plano de trabalho do CozyBuilder. Agentes: leiam junto com o [AGENTS.md](AGENTS.md), peguem itens
na ordem das seções, marquem `[x]` ao concluir e registrem decisões relevantes no fim do arquivo.

## Estado atual (v0.1.0)

Já funciona:

- [x] Estradas (rua/avenida), retas e curvas, com cruzamentos e junções em T automáticos
- [x] Zoneamento R/C/I em células ao longo das estradas, com pincel ajustável
- [x] Crescimento de prédios guiado pela demanda RCI, 3 níveis, 6 variantes procedurais
- [x] Energia por postes e água por canos, com alcance e perda por distância; fontes variadas, extensores,
      mapas de vento e lençol freático, poluição
- [x] Abandono por falta de serviço e recuperação
- [x] Orçamento mensal, impostos por zona, empréstimo, marcos de população, dificuldades e sandbox
- [x] Salvar/carregar no navegador, exportar/importar JSON
- [x] i18n: pt, en, es prontos; demais idiomas traduzidos sob demanda
- [x] Testes (geometria, grafo, zonas, demanda, economia, utilidades, `Game`, balanceamento)

## Próximos passos

### 1. Base técnica

- [x] CI (GitHub Actions) rodando lint, checagem de tipos e testes em PRs para `main`
- [x] Linter/formatador (Biome) com a configuração do estilo atual
- [x] Simulação determinística: `Rng` com semente (`src/math/random.ts`), estado guardado no save
- [x] `src/core/Game.ts` dividido: ciclo de vida e dia dos prédios em `src/sim/`, visual em `BuildingRenderer`
- [x] Testes do `Game` sem renderização: crescimento, abandono, fim de mês, ida e volta do save

### 2. Redes, fontes e economia

Especificação completa, com números e metas: [docs/fase-2.md](docs/fase-2.md).

- [x] 2.0 Simulador de balanceamento (`npm run balance`) e guarda de regressão do ritmo
- [x] 2.1 Correções: lote só recebe prédio e prédio só sobe de nível com serviço disponível, com aviso ao jogador
- [x] 2.2 Redes: postes, canos, subestação e elevatória; alcance e perda por distância; mapas de calor; save v2 com migração
- [x] 2.3 Novas fontes (solar, gás, nuclear, poço, tratamento), mapas de vento e lençol freático, poluição
- [x] 2.4 Marcos de população que desbloqueiam construções, dão bônus e aumentam o empréstimo
- [x] 2.5 Dificuldade (fácil, normal, difícil) e sandbox
- [x] 2.6 Balanceamento do ritmo com o simulador

### 3. Serviços urbanos

Meta da fase: dar destino ao dinheiro que sobra no fim do jogo, investindo no bem-estar da população.
Construção e manutenção desses itens devem pesar no orçamento de uma cidade grande; medir com `npm run balance`
(na fase 2 o caixa final do modo Normal ficou em 63–92 meses de receita).

Requisito: **todo serviço tem taxa de manutenção mensal** (bombeiros, polícia, saúde, educação, parques), alta o
bastante para consumir boa parte da receita de uma cidade grande, não só o custo de construção.

- [ ] Serviços com raio de cobertura: bombeiros, polícia, saúde, educação
- [ ] Valor do terreno (a partir da poluição da fase 2)
- [ ] Parques e praças como serviço que aumenta a demanda residencial próxima

### 4. Visual e experiência

- [ ] Tráfego simples (carros decorativos percorrendo os segmentos)
- [ ] Ciclo dia/noite com luzes nas janelas
- [ ] Desfazer (Ctrl+Z) para estradas, zonas e demolições
- [ ] Tutorial curto na primeira partida
- [ ] Salvamento automático periódico

### 5. Distribuição

- [ ] Publicar o build estático (GitHub Pages ou similar)
- [ ] Revisar e versionar traduções geradas para fr, de e it

## Regras para mexer no plano

- Um item = uma entrega pequena e testável. Se ficar grande, quebre em subitens.
- Mudança no formato do save exige migração (ver AGENTS.md, seção Save).
- Mudança de balanceamento: descreva antes/depois no PR.

## Registro de decisões

- 2026-12-11: criados AGENTS.md e PLAN.md. O `CLAUDE.md` só importa os dois, para não duplicar conteúdo.
- 2026-12-11: Biome em vez de ESLint + Prettier (uma dependência só, não depende da API do TypeScript).
- 2026-12-11: o save ganhou `rng` e `abandonedDays` como campos opcionais, mantendo `v: 1`;
  antes, o prazo de abandono zerava ao carregar.
- 2026-12-14: fase 2 definida (ver docs/fase-2.md): redes de um nível com extensores, perda + alcance por distância,
  fontes diferenciadas por poluição, desbloqueio e local, ritmo por marcos de população e dificuldade/sandbox.
  Serviços urbanos, parques e valor do terreno passam para a fase 3.
- 2026-12-14: o dinheiro que sobra no fim do jogo não será contido com custos por habitante; será gasto em
  bem-estar da população (fase 3). A meta de até 24 meses de receita acumulada passa para a fase 3.
- 2026-12-14: os serviços da fase 3 terão taxa de manutenção mensal.
