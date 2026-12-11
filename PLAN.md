# PLAN.md

Plano de trabalho do CozyBuilder. Agentes: leiam junto com o [AGENTS.md](AGENTS.md), peguem itens
na ordem das seções, marquem `[x]` ao concluir e registrem decisões relevantes no fim do arquivo.

## Estado atual (v0.1.0)

Já funciona:

- [x] Estradas (rua/avenida), retas e curvas, com cruzamentos e junções em T automáticos
- [x] Zoneamento R/C/I em células ao longo das estradas, com pincel ajustável
- [x] Crescimento de prédios guiado pela demanda RCI, 3 níveis, 6 variantes procedurais
- [x] Energia (turbina eólica, usina a carvão) e água (caixa d'água, bombeamento) pela rede de estradas
- [x] Abandono por falta de serviço e recuperação
- [x] Orçamento mensal, impostos por zona, empréstimo
- [x] Salvar/carregar no navegador, exportar/importar JSON
- [x] i18n: pt, en, es prontos; demais idiomas traduzidos sob demanda
- [x] 20 testes (geometria, grafo, zonas, demanda, economia, utilidades, `Game`)

## Próximos passos

### 1. Base técnica

- [x] CI (GitHub Actions) rodando lint, checagem de tipos e testes em PRs para `main`
- [x] Linter/formatador (Biome) com a configuração do estilo atual
- [x] Simulação determinística: `Rng` com semente (`src/math/random.ts`), estado guardado no save
- [x] `src/core/Game.ts` dividido: ciclo de vida e dia dos prédios em `src/sim/`, visual em `BuildingRenderer`
- [x] Testes do `Game` sem renderização: crescimento, abandono, fim de mês, ida e volta do save

### 2. Jogabilidade

- [ ] Serviços com raio de cobertura: bombeiros, polícia, saúde, educação
- [ ] Valor do terreno e poluição (indústria e usina a carvão reduzem o valor residencial ao redor)
- [ ] Parques e praças como serviço que aumenta a demanda residencial próxima
- [ ] Marcos de população que desbloqueiam prédios e serviços
- [ ] Painéis de visualização (overlays) de energia, água, valor do terreno e poluição

### 3. Visual e experiência

- [ ] Tráfego simples (carros decorativos percorrendo os segmentos)
- [ ] Ciclo dia/noite com luzes nas janelas
- [ ] Desfazer (Ctrl+Z) para estradas, zonas e demolições
- [ ] Tutorial curto na primeira partida
- [ ] Salvamento automático periódico

### 4. Distribuição

- [ ] Publicar o build estático (GitHub Pages ou similar)
- [ ] Revisar e versionar traduções geradas para fr, de e it

## Regras para mexer no plano

- Um item = uma entrega pequena e testável. Se ficar grande, quebre em subitens.
- Mudança no formato do save exige migração (ver AGENTS.md, seção Save).
- Mudança de balanceamento: descreva antes/depois no PR.

## Registro de decisões

- 2026-12-11: criados AGENTS.md e PLAN.md. O `CLAUDE.md` só importa o AGENTS.md para não duplicar conteúdo.
- 2026-12-11: Biome em vez de ESLint + Prettier (uma dependência só, não depende da API do TypeScript).
- 2026-12-11: o save ganhou `rng` e `abandonedDays` como campos opcionais, mantendo `v: 1`;
  antes, o prazo de abandono zerava ao carregar.
