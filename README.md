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
- **Serviços**: turbinas e usina geram energia, a caixa d'água e a estação de bombeamento fornecem água.
  Energia e água chegam aos prédios pela rede de estradas conectada ao serviço.
- Prédios crescem sozinhos conforme a demanda R/C/I e sobem de nível com a população.
  Sem energia ou água por muito tempo, eles são abandonados.
- **Orçamento**: ajuste os impostos e peça empréstimos.

Câmera: WASD/setas movem, Q/E ou botão direito giram, scroll aproxima, botão do meio arrasta.
Atalhos: Espaço pausa, 1/2/3 mudam a velocidade, B demole, Esc cancela.

## Idiomas

Português, inglês e espanhol vêm prontos em `src/i18n/locales/`. Os outros idiomas do seletor são
traduzidos na hora pela API gratuita MyMemory e guardados em cache no navegador.
Para gerar um arquivo revisável de um idioma: `npm run translate -- fr`.
