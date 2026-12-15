# Fase 2: redes, fontes e economia

Especificação da fase 2. As decisões de design marcadas como **Decidido** foram tomadas com o dono do projeto
em 2026-12-14. Os números são **proposta inicial**: serão ajustados com o simulador de balanceamento (etapa 2.0)
e qualquer mudança neles vai para o registro no fim deste arquivo.

## Por que mudar: o que a simulação mostrou

Medição da v0.1.0 com 4 anos de jogo simulado (4 ruas de 500 m, ~2.100 lotes zoneados):

| Cenário | Mês 6 | Mês 12 | Mês 48 |
| --- | --- | --- | --- |
| $60 mil iniciais, 2 eólicas + 2 caixas d'água | 135 hab., +$216/mês | 135 hab., +$221/mês | 135 hab., +$251/mês |
| Dinheiro sem limite, 2 usinas a carvão + 2 bombeamentos | 1.894 hab., +$9.039/mês | 2.185 hab., +$10.245/mês | 2.255 hab., +$10.595/mês |

Problemas encontrados:

1. **Prédios nascem sem energia e água.** O crescimento só olha a demanda. Com pouca produção, ~100 prédios ficam
   sem serviço, são abandonados e substituídos sem parar; a população trava.
2. **Subir de nível não confere a capacidade.** O consumo quase triplica no nível 2 e o prédio perde o serviço.
   No cenário com usinas, os prédios de nível 2 caíram de 75 para 1.
3. **Economia sem meio-termo.** No começo o saldo é quase zero; com a cidade grande, passa de +$10 mil/mês sem ter
   em que gastar. Uma usina a carvão ($9.000) se paga em menos de um mês.
4. **Distância não importa.** Qualquer prédio ligado por rua a uma fonte recebe energia e água.

## Decisões

| Tema | Decidido |
| --- | --- |
| Redes | **Um nível + extensor.** Postes (energia) e canos (água) colocados pelo jogador; subestação e estação elevatória renovam o alcance. |
| Distância | **Perda + alcance.** Entregar longe consome mais produção, existe um alcance máximo por fonte/extensor e, quando falta produção, os prédios mais distantes ficam sem primeiro. |
| Fontes | **Poluição, desbloqueio por população e restrições de local.** |
| Ritmo | **Marcos de população** e **dificuldade + sandbox**. |
| Não escolhido | Custos que crescem com a cidade. O excesso de dinheiro no fim do jogo será tratado só pelos números (ver Riscos). |

## Etapas

Cada etapa termina com lint, tipos e testes passando e deixa o jogo jogável. A ordem importa: 2.0 vem primeiro
porque mede todas as outras.

### 2.0 Simulador de balanceamento

**Feito.** `npm run balance` roda três cidades (pequena, média, grande) com um jogador automático que amplia energia
e água quando o consumo passa de 80% da produção (`tests/support/balance.ts`). O relatório mostra em que mês cada
meta é atingida. `tests/balance.test.ts` roda no CI como guarda: 2 anos sem falir, sem abandono e sem consumo acima
da produção. As metas viram asserções na etapa 2.6. Cenários por dificuldade entram com a 2.5.

### 2.1 Correções na simulação

**Feito** (confirmado em 2026-12-14).

- Um lote só recebe prédio se a rede tiver energia e água sobrando para o nível 1.
- Um prédio só sobe de nível se houver sobra para o consumo a mais do nível seguinte.
- Enquanto a rede estiver em déficit, nada novo nasce nela.
- O jogador recebe um aviso (no máximo um por mês) quando há lotes parados por falta de energia ou água.

Ritmo medido depois das correções, ainda com os números antigos (mês em que a população é atingida):

| Cidade | 500 | 2.000 | 5.000 | 15.000 | Dinheiro no mês 120 |
| --- | --- | --- | --- | --- | --- |
| Meta | 6–12 | 24–36 | 48–72 | 120–180 | — |
| Pequena | 5 | 8 | 12 | não atinge | $6 milhões |
| Média | 5 | 8 | 12 | 22 | $14 milhões |
| Grande | 9 | 19 | 23 | 34 | $23 milhões |

Ou seja: o jogo está de 3 a 5 vezes mais rápido que a meta, e o dinheiro sobra sem limite.

### 2.2 Redes de energia e água

**Feito** (2026-12-14), com os ajustes abaixo em relação à proposta:

- Poste atende lotes a até **44 m** (era 20) e cano a até **36 m** (era 16). Os lotes vão até ~36 m do eixo da rua;
  com os valores propostos uma linha na rua atendia só uma ou duas fileiras.
- Fonte de água se liga a canos a até **16 m** da sua área (bastava tocar); fonte de energia, a postes a até 40 m.
- Fontes continuam precisando ficar perto de uma estrada.
- Saves v1: fontes antigas mantêm a produção cheia (`fullOutput`). Sem isso, um bombeamento em área sem lençol
  freático passava a produzir 1 m³ e a cidade era abandonada (visto com um save gerado pela versão anterior).
  Cidades que usavam quase toda a produção ficam com alguns prédios sem energia por causa da perda.
- Correção de um defeito antigo: prédio abandonado nunca voltava a ser ocupado.

Modelo (em `src/sim/` / `src/networks/`, sem Three.js):

- **Energia.** Postes são nós; dois postes se ligam se estiverem a até **40 m**. Um prédio está conectado se houver
  poste a até **20 m** do lote. Uma fonte se liga ao poste a até 40 m da sua área.
- **Água.** Canos são segmentos retos desenhados pelo jogador, com junções nos encontros. Um prédio está conectado
  se um cano passa a até **16 m** do lote. Uma fonte se liga ao cano que toca sua área.
- **Distância** = caminho mais curto pela rede (Dijkstra a partir das fontes e extensores), recalculada só quando a
  rede muda (contador de versão, como `graph.version`).
- **Alcance**: 600 m (energia) e 500 m (água) a partir da fonte ou do extensor mais próximo. Fora do alcance = sem serviço.
- **Perda**: cada unidade entregue a `d` metros consome `1 + 0,05 × d / 100` da produção (+5% a cada 100 m; no limite do alcance, +30%).
- **Distribuição**: por componente conectada da rede, os prédios são atendidos do mais próximo para o mais distante
  até acabar a produção. Substitui a ordem por id usada hoje em `allocateUtilities`.
- **Extensores**: subestação (energia) e estação elevatória (água) zeram a distância para alcance e perda a partir
  delas. Não produzem nada; custam construção e manutenção.
- As **ruas deixam de levar** energia e água.

Ferramentas e interface:

- Ferramenta **Postes**: clicar e arrastar coloca postes a cada ≤40 m, com encaixe nos postes existentes.
- Ferramenta **Canos**: desenhar segmentos retos com encaixe em pontas e no meio de canos; com ela ativa, a câmera
  mostra a **vista subterrânea** (chão translúcido, canos visíveis).
- Dica sobre o prédio: "fora do alcance da rede", "sem conexão", "produção insuficiente".
- **Mapas de calor** de energia e água com a eficiência por lote (cobre o item de overlays da fase 2).
- Demolição de postes, canos e extensores.

Save: **v2**. Migração de saves v1: gerar automaticamente postes e canos ao longo das ruas que hoje levam serviço
(componentes com alguma fonte), sem cobrar, para a cidade não apagar ao carregar.

### 2.3 Novas fontes e restrições de local

**Feito** (2026-12-14), com os custos e produções das tabelas abaixo. A coluna **Desbloqueio** ainda não vale:
entra na etapa 2.4, então hoje tudo (inclusive nuclear) está disponível desde o início.
A poluição é recalculada todo dia.

Mapas do terreno, gerados a partir da semente da partida e mostrados como mapas de calor:

- **Vento** (0,5 a 1,0): ruído suave, mais forte perto das bordas do mapa. Multiplica a produção da eólica.
- **Lençol freático** (0 a 1,0): manchas. Multiplica a produção de poços e da estação de bombeamento;
  abaixo de 0,3 eles não podem ser construídos.

Poluição:

- Grade de 16 m. Cada fonte poluidora espalha poluição até seu raio, caindo com a distância. A indústria também
  polui um pouco (raio pequeno).
- Efeitos: reduz a demanda residencial local; lote residencial poluído não passa do nível 1 (alta) ou 2 (média);
  prédio residencial muito poluído perde moradores.
- Mapa de calor de poluição.

**Energia** (proposta inicial)

| Fonte | Custo | Manut./mês | Produção | Custo por MW | Local | Poluição | Desbloqueio |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Eólica | $2.000 | $40 | 10 MW × vento | $200–400 | Vento | — | Início |
| Solar | $9.000 | $90 | 20 MW | $450 | — | — | 500 hab. |
| Carvão | $22.000 | $700 | 100 MW | $220 | — | Alta, raio 150 m | 2.000 hab. |
| Gás | $45.000 | $1.200 | 180 MW | $250 | — | Média, raio 90 m | 5.000 hab. |
| Nuclear | $250.000 | $5.000 | 1.000 MW | $250 | Longe de lotes R (≥120 m) | — | 15.000 hab. |

**Água** (proposta inicial)

| Fonte | Custo | Manut./mês | Produção | Custo por m³ | Local | Poluição | Desbloqueio |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Caixa d'água | $1.500 | $30 | 10 m³ | $150 | — | — | Início |
| Poço | $4.000 | $60 | 25 m³ × lençol | $160–530 | Lençol ≥ 0,3 | — | 500 hab. |
| Bombeamento | $20.000 | $500 | 90 m³ × lençol | $220–740 | Lençol ≥ 0,3 | — | 2.000 hab. |
| Tratamento | $60.000 | $1.400 | 300 m³ | $200 | — | Baixa, raio 60 m | 5.000 hab. |

**Rede** (proposta inicial)

| Item | Custo | Manut./mês | Desbloqueio |
| --- | --- | --- | --- |
| Poste | $30 | $0,50 | Início |
| Cano | $3 por m | $0,03 por m | Início |
| Subestação | $3.000 | $60 | 500 hab. |
| Estação elevatória | $2.500 | $50 | 500 hab. |

Lógica dos números: hoje cada MW consumido rende cerca de $55/mês em impostos (média de R/C/I a 10%). A proposta
mira manutenção de ~10–15% dessa receita e retorno do investimento em 10–20 meses de jogo; fontes grandes têm
custo por MW parecido ou menor, mas exigem muito capital de uma vez, poluem ou dependem do local.

### 2.4 Marcos de população

**Feito** (2026-12-14). `LEVEL_POP` passou de 0/350/1.400 para 0/500/2.000. Saves sem marco registrado o deduzem
da população, sem pagar bônus. O empréstimo oferecido é sempre o máximo do marco.

| Marco | Bônus | Empréstimo máximo | Libera |
| --- | --- | --- | --- |
| Início | — | $30.000 | Ruas, avenidas, R/C/I, eólica, caixa d'água, postes, canos |
| 500 hab. (Vila) | $10.000 | $50.000 | Solar, poço, subestação, elevatória |
| 2.000 hab. (Cidade pequena) | $25.000 | $100.000 | Carvão, bombeamento |
| 5.000 hab. (Cidade) | $50.000 | $200.000 | Gás, tratamento |
| 15.000 hab. (Metrópole) | $100.000 | $400.000 | Nuclear |

- O nível 3 dos prédios continua ligado à população (`LEVEL_POP`), alinhado aos marcos.
- Itens bloqueados aparecem no menu com cadeado e a população necessária.
- Aviso ao atingir um marco, com o que foi liberado. Os marcos atingidos vão no save.
- Um marco nunca é perdido, mesmo se a população cair.

### 2.5 Dificuldade e sandbox

**Feito** (2026-12-14). Construção, manutenção, reembolsos e preços na interface seguem o modo. O modo é
escolhido na primeira partida e em "Nova cidade". Os bônus de marco não mudam com o modo.

Escolhida ao iniciar uma partida nova; fica no save e aparece no painel de orçamento.

| Modo | Dinheiro inicial | Receita | Construção e manutenção | Marcos |
| --- | --- | --- | --- | --- |
| Fácil | $100.000 | ×1,25 | ×0,8 | Normais |
| Normal | $60.000 | ×1 | ×1 | Normais |
| Difícil | $40.000 | ×0,8 | ×1,25 | Normais |
| Sandbox | Infinito | ×1 | ×1 | Tudo liberado |

Saves v1 carregam como Normal.

### 2.6 Balanceamento final

**Feito** (2026-12-14): o ritmo está ajustado. A regra do dinheiro acumulado passou para a fase 3
(ver "Resultado da 2.6" no fim).

- Rodar `npm run balance` em todos os modos e ajustar os números até cumprir as metas abaixo.
- Registrar antes/depois neste arquivo.

## Economia: metas de ritmo (modo Normal)

Em tempo de jogo; na velocidade 1 um mês dura 30 s e um ano, 6 min. Na velocidade 3, um ano dura 1 min.

| Meta | Tempo de jogo |
| --- | --- |
| 500 hab. | 6 a 12 meses |
| 2.000 hab. | 2 a 3 anos |
| 5.000 hab. | 4 a 6 anos |
| 15.000 hab. | 10 a 15 anos |

Regras que o simulador verifica:

- Nenhum cenário de referência fica mais de 12 meses seguidos sem dinheiro para a próxima construção útil.
- Com imposto em 10%, o saldo mensal é positivo depois do 3º mês em uma cidade com serviço suficiente.
- O dinheiro acumulado não passa de ~24 meses de receita no cenário grande (limite contra o excesso no fim do jogo).
  **Adiada para a fase 3**: o excedente será gasto em bem-estar da população.

## Riscos e pontos em aberto

- **Excesso de dinheiro no fim do jogo.** Decidido em 2026-12-14: será gasto em bem-estar da população (fase 3),
  sem custos que cresçam com a cidade.
- **Trabalho manual da rede.** Colocar postes em toda rua pode cansar. A ferramenta arrasta e coloca vários de uma vez;
  se não bastar, avaliar um atalho "acompanhar a rua".
- **Desempenho.** Dijkstra e mapas de calor recalculam só quando a rede muda; poluição é recalculada quando fontes
  mudam ou uma vez por mês.
- **Saves antigos.** A migração para v2 precisa de teste com um save real da v0.1.0.
- **Itens da fase 2 original** (serviços com raio, parques, valor do terreno completo) ficam para a fase 3; a poluição
  desta fase é a base do valor do terreno.

## Registro de mudanças nos números

- 2026-12-14: proposta inicial.
- 2026-12-14: etapas 2.0 e 2.1 concluídas; números de balanceamento ainda não mudaram.
- 2026-12-14: etapas 2.2 e 2.3 concluídas. Alcance do poste 20 → 44 m, do cano 16 → 36 m.
  Eólica $700 → $2.000; caixa d'água $900 → $1.500; carvão $9.000/90 MW → $22.000/100 MW;
  bombeamento $7.000/80 m³ → $20.000/90 m³.

Ritmo depois das etapas 2.2 e 2.3 (mês em que a população é atingida):

| Cidade | 500 | 2.000 | 5.000 | 15.000 |
| --- | --- | --- | --- | --- |
| Meta | 6–12 | 24–36 | 48–72 | 120–180 |
| Pequena | 7 | 26 | não atinge | não atinge |
| Média | 27 | 57 | 71 | 86 |
| Grande (começa com $150 mil) | 9 | 32 | 51 | 67 |

As redes encarecem muito o começo (a cidade média fica quase parada nos 2 primeiros anos) e o fim do jogo
ainda sobra dinheiro. Ajustar na etapa 2.6.
- 2026-12-14: etapas 2.4, 2.5 e 2.6.

## Resultado da 2.6

Mudanças nos números (antes → depois):

| Número | Antes | Depois |
| --- | --- | --- |
| `GROWTH.demandPerBuilding` | 45 | 130 |
| Chance diária de subir para nível 2 | 1,5% | 0,8% |
| Chance diária de subir para nível 3 | 1,5% | 0,06% |
| Eólica | 8 MW | 10 MW |
| Caixa d'água | 6 m³ | 10 m³ |

O simulador também mudou: em vez de construir todas as ruas no primeiro dia, o jogador automático abre uma rua
por vez quando faltam lotes residenciais e há dinheiro. Os números abaixo não são comparáveis com as tabelas
anteriores deste arquivo.

Mês em que a população é atingida (semente fixa):

| Modo e cidade | 500 | 2.000 | 5.000 | 15.000 |
| --- | --- | --- | --- | --- |
| Meta (Normal) | 6–12 | 24–36 | 48–72 | 120–180 |
| Normal, pequena | 11 | 29 | — | — |
| Normal, média | 11 | 31 | 55 | — |
| Normal, grande | 11 | 31 | 46 | 90 |
| Fácil, pequena / média / grande | 11 / 11 / 11 | 27 / 24 / 24 | — / — / 48 | — |
| Difícil, pequena / média / grande | 12 / 13 / 16 | 45 / 46 / 43 | — / 69 / 82 | — / — / 143 |

- **500 e 2.000 habitantes** ficam dentro da meta no Normal nas três cidades; o CI exige isso
  (`tests/balance.test.ts`), além de saldo positivo, sem falência e sem abandono.
- **5.000 e 15.000** variam muito com o mapa (em outras sementes, 5.000 entre o mês 45 e o 94, e 15.000 entre o
  86 e nunca em 15 anos). Ficam só no relatório. A cidade pequena não tem lotes para chegar lá em 15 anos.
- **Dinheiro acumulado (meta: até 24 meses de receita): não cumprida.** No Normal o caixa final é de 63 a 92 meses de
  receita. Só com custos fixos o saldo continua sendo ~75% da receita depois que a cidade para de crescer.
  **Decidido:** o excedente será gasto em bem-estar da população na fase 3, onde a meta volta a ser medida.
- O dinheiro ainda pode ficar negativo sem consequência (não há falência).
