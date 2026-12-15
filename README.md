# CozyBuilder

Jogo de construção de cidades low-poly que roda no navegador (Three.js + TypeScript + Vite).

## Rodar

```bash
npm install
npm run dev      # abre em http://localhost:5173
npm run build    # gera a versão estática em dist/
npm test         # testes de geometria e simulação
```

## Como jogar

- **Estradas**: rua ou avenida, modo reto ou curvo. Cruzamentos são criados automaticamente.
- **Zoneamento**: pinte Residencial, Comercial ou Industrial nas células ao longo das estradas (`[` e `]` mudam o pincel).
- **Energia**: construa uma fonte (eólica, solar, carvão, gás ou nuclear) e leve a energia com **postes** até os lotes.
  Uma **subestação** renova o alcance.
- **Água**: construa uma fonte (caixa d'água, poço, bombeamento ou tratamento) e desenhe **canos** até os lotes.
  A **estação elevatória** renova o alcance.
- Quanto mais longe da fonte, maior a perda. A produção da eólica depende do vento, e poços dependem do lençol
  freático. Os botões à esquerda mostram os mapas; carvão e gás poluem as casas próximas.
- Atingir 500, 2.000, 5.000 e 15.000 habitantes libera construções, dá um bônus e aumenta o empréstimo.
- Ao começar, escolha Fácil, Normal, Difícil ou Sandbox.
- Prédios crescem sozinhos conforme a demanda R/C/I e sobem de nível com a população.
  Sem energia ou água por muito tempo, eles são abandonados.
- **Orçamento**: ajuste os impostos e peça empréstimos.

Câmera: WASD/setas movem, Q/E ou botão direito giram, scroll aproxima, botão do meio arrasta.
Atalhos: Espaço pausa, 1/2/3 mudam a velocidade, B demole, Esc cancela.

## Idiomas

Português, inglês e espanhol vêm prontos em `src/i18n/locales/`. Os outros idiomas do seletor são
traduzidos na hora pela API gratuita MyMemory e guardados em cache no navegador.
Para gerar um arquivo revisável de um idioma: `npm run translate -- fr`.
