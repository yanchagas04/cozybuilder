import { NETWORK, type Resource, SERVICE_DEFS, SERVICE_KEYS, type ServiceKey, ZONE_DEFS } from '../buildings/BuildingDefs';
import type { Game } from '../core/Game';
import { LANGUAGES, applyDom, currentLanguage, isAutoTranslated, onLanguageChange, setLanguage, t } from '../i18n/i18n';
import type { OverlayKind } from '../render/OverlayRenderer';
import { ROAD_TYPES, type RoadType } from '../roads/RoadGraph';
import type { RoadMode } from '../tools/RoadTool';
import { money } from '../tools/Tool';
import { ZoneTool } from '../tools/ZoneTool';
import type { Zone } from '../zoning/ZoneGrid';
import { type Difficulty, DIFFICULTIES, DIFFICULTY_KEYS } from '../sim/Difficulty';
import { MILESTONES, unlockMilestone } from '../sim/Milestones';
import { isLinked, lossFactor } from '../sim/Network';

export type Category = 'roads' | 'zones' | 'power' | 'water' | 'bulldoze' | null;

export interface UIActions {
  road(type: RoadType, mode: RoadMode): void;
  zone(zone: Zone): void;
  service(key: ServiceKey): void;
  poles(): void;
  pipes(): void;
  bulldoze(pipesOnly: boolean): void;
  layer(kind: OverlayKind | null): void;
  inspect(): void;
  save(): void;
  load(): void;
  exportFile(): void;
  importFile(): void;
  newGame(difficulty: Difficulty): void;
}

const SERVICE_ICON: Record<ServiceKey, string> = {
  wind: '🌬️',
  solar: '☀️',
  coal: '🏭',
  gas: '🔥',
  nuclear: '⚛️',
  substation: '🔌',
  waterTower: '🗼',
  well: '🕳️',
  pump: '💧',
  treatment: '🚰',
  booster: '⏫',
};

const LAYERS: { kind: OverlayKind; icon: string; key: string }[] = [
  { kind: 'power', icon: '⚡', key: 'power' },
  { kind: 'water', icon: '💧', key: 'water' },
  { kind: 'wind', icon: '🌬️', key: 'layerWind' },
  { kind: 'aquifer', icon: '🪨', key: 'layerAquifer' },
  { kind: 'pollution', icon: '☁️', key: 'layerPollution' },
];

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel)!;

function el(html: string): HTMLElement {
  const d = document.createElement('div');
  d.innerHTML = html.trim();
  return d.firstElementChild as HTMLElement;
}

export class UI {
  category: Category = null;
  roadType: RoadType = 'street';
  roadMode: RoadMode = 'straight';
  zone: Zone = 'R';
  /** item selecionado em cada menu de rede */
  private utility: Record<Resource, ServiceKey | 'line'> = { power: 'line', water: 'line' };
  private removePipes = false;
  private layer: OverlayKind | null = null;
  private panel: 'budget' | 'settings' | 'info' | 'newGame' | null = null;
  private selected: number | null = null;
  private tooltipEl: HTMLElement;
  private hintKey = 'hintNone';

  constructor(
    private game: Game,
    private act: UIActions,
  ) {
    document.body.append(
      el(`<div id="hud" class="ui">
        <div class="logo">🏘️ CozyBuilder</div>
        <div class="stat"><small data-i18n="money"></small><b id="s-money"></b><small id="s-balance"></small></div>
        <div class="stat"><small data-i18n="population"></small><b id="s-pop"></b><small id="s-milestone"></small></div>
        <div class="stat"><small id="s-date"></small>
          <div class="speed" id="speed">
            <button data-speed="0" data-i18n-title="speedPause">⏸</button>
            <button data-speed="1">▶</button>
            <button data-speed="2">▶▶</button>
            <button data-speed="3">▶▶▶</button>
          </div>
        </div>
        <div class="stat"><small data-i18n="demand"></small>
          <div class="rci">
            <div class="bar"><i id="d-R" style="background:var(--R)"></i><span>R</span></div>
            <div class="bar"><i id="d-C" style="background:var(--C)"></i><span>C</span></div>
            <div class="bar"><i id="d-I" style="background:var(--I)"></i><span>I</span></div>
          </div>
        </div>
        <div class="meter"><span>⚡ <span data-i18n="power"></span> <b id="m-power"></b></span><div class="track"><i id="t-power"></i></div></div>
        <div class="meter"><span>💧 <span data-i18n="water"></span> <b id="m-water"></b></span><div class="track"><i id="t-water"></i></div></div>
        <div class="spacer"></div>
        <button class="btn" id="b-budget" data-i18n="budget"></button>
        <button class="btn" id="b-save" data-i18n="save"></button>
        <button class="btn" id="b-load" data-i18n="load"></button>
        <button class="btn" id="b-settings">⚙️</button>
      </div>`),
      el(`<div id="toolbar" class="ui">
        <div class="sub" id="sub"></div>
        <div class="cats">
          <button class="cat" data-cat="roads"><span class="ico">🛣️</span><span data-i18n="toolRoads"></span></button>
          <button class="cat" data-cat="zones"><span class="ico">🏘️</span><span data-i18n="toolZones"></span></button>
          <button class="cat" data-cat="power"><span class="ico">⚡</span><span data-i18n="power"></span></button>
          <button class="cat" data-cat="water"><span class="ico">💧</span><span data-i18n="water"></span></button>
          <button class="cat" data-cat="bulldoze"><span class="ico">🚜</span><span data-i18n="toolBulldoze"></span></button>
        </div>
      </div>`),
      el(`<div id="hint" class="ui"></div>`),
      el(`<div id="layers" class="ui">${LAYERS.map((l) => `<button data-layer="${l.kind}">${l.icon}</button>`).join('')}</div>`),
      el(`<div id="controls" class="ui" data-i18n="controls"></div>`),
      el(`<div id="toasts" class="ui"></div>`),
      el(`<div id="panel" class="ui panel hidden"></div>`),
      (this.tooltipEl = el(`<div id="tooltip" class="ui"></div>`)),
    );

    $('#speed').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-speed]');
      if (b) this.setSpeed(Number(b.dataset.speed));
    });
    document
      .querySelectorAll<HTMLElement>('.cat')
      .forEach((b) =>
        b.addEventListener('click', () => this.openCategory(this.category === b.dataset.cat ? null : (b.dataset.cat as Category))),
      );
    $('#layers').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-layer]');
      if (!b) return;
      const kind = b.dataset.layer as OverlayKind;
      this.layer = this.layer === kind ? null : kind;
      document.querySelectorAll<HTMLElement>('#layers button').forEach((x) => x.classList.toggle('on', x.dataset.layer === this.layer));
      act.layer(this.layer);
    });
    $('#b-budget').onclick = () => this.togglePanel('budget');
    $('#b-settings').onclick = () => this.togglePanel('settings');
    $('#b-save').onclick = () => act.save();
    $('#b-load').onclick = () => act.load();

    game.events.on('toast', (e) => this.toast(t(e.key, e.params), e.kind));
    game.events.on('month', (b) => {
      this.toast(t('monthReport', { amount: (b.balance >= 0 ? '+' : '') + money(b.balance) }));
      if (this.panel === 'budget') this.renderPanel();
    });
    game.events.on('milestone', (i) => {
      const m = MILESTONES[i];
      this.toast(t('milestoneReached', { name: t(m.key), items: m.unlocks.map((k) => t(k)).join(', '), bonus: money(m.bonus) }));
      this.renderSub();
      if (this.panel) this.renderPanel();
    });
    onLanguageChange(() => this.relabel());
    this.relabel();
    this.refresh();
  }

  // ------------------------------------------------------------------ geral

  relabel(): void {
    applyDom();
    for (const l of LAYERS) $(`#layers [data-layer="${l.kind}"]`).title = t(l.key);
    $('#speed [data-speed="1"]').title = t('speedN', { n: 1 });
    $('#speed [data-speed="2"]').title = t('speedN', { n: 2 });
    $('#speed [data-speed="3"]').title = t('speedN', { n: 3 });
    this.renderSub();
    this.setHint(this.hintKey);
    if (this.panel) this.renderPanel();
  }

  setSpeed(n: number): void {
    this.game.speed = n;
    this.refresh();
  }

  setHint(key: string): void {
    this.hintKey = key;
    $('#hint').textContent = t(key);
  }

  toast(text: string, kind: 'info' | 'error' = 'info'): void {
    const box = $('#toasts');
    // evita repetir a mesma mensagem empilhada
    if ([...box.children].some((c) => c.textContent === text)) return;
    const n = el(`<div class="toast ${kind === 'error' ? 'error' : ''}"></div>`);
    n.textContent = text;
    box.append(n);
    setTimeout(() => n.remove(), kind === 'error' ? 2200 : 3200);
  }

  tooltip(text: string | null, bad = false, x = 0, y = 0): void {
    const tt = this.tooltipEl;
    if (!text) {
      tt.style.display = 'none';
      return;
    }
    tt.textContent = text;
    tt.classList.toggle('bad', bad);
    tt.style.display = 'block';
    tt.style.left = `${x + 18}px`;
    tt.style.top = `${y + 18}px`;
  }

  /** Atualiza os números da barra superior (chamado algumas vezes por segundo). */
  refresh(): void {
    const g = this.game;
    const st = g.stats;
    $('#s-money').textContent = g.sandbox ? '∞' : money(g.money);
    $('#s-money').className = !g.sandbox && g.money < 0 ? 'neg' : '';
    const next = MILESTONES[g.milestone + 1];
    $('#s-milestone').textContent = next
      ? `${t(MILESTONES[g.milestone].key)} → ${next.population.toLocaleString()}`
      : t(MILESTONES[g.milestone].key);
    const bal = g.budget.balance;
    const be = $('#s-balance');
    be.textContent = `${bal >= 0 ? '+' : ''}${money(bal)}`;
    be.className = bal >= 0 ? 'pos' : 'neg';
    $('#s-pop').textContent = Math.round(st.residents).toLocaleString();
    $('#s-date').textContent = t('date', g.date());
    document.querySelectorAll<HTMLElement>('#speed button').forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === g.speed));
    for (const z of ['R', 'C', 'I'] as const) $(`#d-${z}`).style.height = `${Math.round(g.demand[z])}%`;
    const meter = (id: string, use: number, prod: number) => {
      $(`#m-${id}`).textContent = `${use.toFixed(0)}/${prod.toFixed(0)}`;
      const tr = $(`#t-${id}`);
      const r = prod > 0 ? Math.min(1, use / prod) : use > 0 ? 1 : 0;
      tr.style.width = `${r * 100}%`;
      tr.style.background = use > prod ? 'var(--bad)' : r > 0.85 ? 'var(--I)' : 'var(--good)';
    };
    meter('power', st.powerUse, st.powerProd);
    meter('water', st.waterUse, st.waterProd);
    if (this.panel === 'info') this.renderPanel();
  }

  // ------------------------------------------------------------------ ferramentas

  openCategory(cat: Category): void {
    this.category = cat;
    document.querySelectorAll<HTMLElement>('.cat').forEach((b) => b.classList.toggle('on', b.dataset.cat === cat));
    this.renderSub();
    this.applyTool();
  }

  applyTool(): void {
    if (this.category === 'roads') this.act.road(this.roadType, this.roadMode);
    else if (this.category === 'zones') this.act.zone(this.zone);
    else if (this.category === 'power' || this.category === 'water') {
      let item = this.utility[this.category];
      // depois de uma cidade nova, a construção escolhida pode estar bloqueada
      if (item !== 'line' && !this.game.isUnlocked(item)) item = this.utility[this.category] = 'line';
      if (item !== 'line') this.act.service(item);
      else if (this.category === 'power') this.act.poles();
      else this.act.pipes();
    } else if (this.category === 'bulldoze') this.act.bulldoze(this.removePipes);
    else this.act.inspect();
  }

  private renderSub(): void {
    const sub = $('#sub');
    sub.innerHTML = '';
    const opt = (label: string, on: boolean, fn: () => void, extra = '', small = '') => {
      const b = el(
        `<button class="opt ${on ? 'on' : ''}">${extra}<span class="lbl"></span>${small ? `<small>${small}</small>` : ''}</button>`,
      );
      b.querySelector('.lbl')!.textContent = label;
      b.onclick = () => {
        fn();
        this.renderSub();
        this.applyTool();
      };
      sub.append(b);
      return b as HTMLButtonElement;
    };
    const sep = () => sub.append(el('<div class="sep"></div>'));

    if (this.category === 'roads') {
      for (const [type, icon] of [
        ['street', '🛤️'],
        ['avenue', '🛣️'],
      ] as const)
        opt(
          t(type),
          this.roadType === type,
          () => (this.roadType = type),
          `<span class="ico">${icon}</span>`,
          `$${+(ROAD_TYPES[type].costPerM * DIFFICULTIES[this.game.difficulty].cost).toFixed(1)}/m`,
        );
      sep();
      opt(t('straight'), this.roadMode === 'straight', () => (this.roadMode = 'straight'), '<span class="ico">📏</span>');
      opt(t('curved'), this.roadMode === 'curved', () => (this.roadMode = 'curved'), '<span class="ico">〰️</span>');
    } else if (this.category === 'zones') {
      const sw = (c: string) => `<span class="swatch" style="background:${c}"></span>`;
      opt(t('zoneR'), this.zone === 'R', () => (this.zone = 'R'), sw('var(--R)'));
      opt(t('zoneC'), this.zone === 'C', () => (this.zone = 'C'), sw('var(--C)'));
      opt(t('zoneI'), this.zone === 'I', () => (this.zone = 'I'), sw('var(--I)'));
      opt(t('zoneNone'), this.zone === 'none', () => (this.zone = 'none'), sw('#e5e5e5'));
      sep();
      ['S', 'M', 'L', 'XL'].forEach((s, i) => opt(s, ZoneTool.sizeIndex === i, () => ZoneTool.setSize(i), '', i === 0 ? t('brush') : ''));
    } else if (this.category === 'power' || this.category === 'water') {
      const res = this.category;
      const factor = DIFFICULTIES[this.game.difficulty].cost;
      const lineCost = res === 'power' ? money(this.game.price(NETWORK.poleCost)) : `$${+(NETWORK.pipeCostPerM * factor).toFixed(2)}/m`;
      opt(
        t(res === 'power' ? 'poles' : 'pipes'),
        this.utility[res] === 'line',
        () => (this.utility[res] = 'line'),
        `<span class="ico">${res === 'power' ? '🪵' : '〰️'}</span>`,
        lineCost,
      );
      sep();
      for (const k of SERVICE_KEYS) {
        const d = SERVICE_DEFS[k];
        if (d.resource !== res) continue;
        const prod = d.extender ? t('extender') : d.power ? `⚡ ${d.power} MW` : `💧 ${d.water} m³`;
        const locked = !this.game.isUnlocked(k);
        const need = MILESTONES[unlockMilestone(k)].population.toLocaleString();
        const button = opt(
          t(k),
          this.utility[res] === k,
          () => (this.utility[res] = k),
          `<span class="ico">${locked ? '🔒' : SERVICE_ICON[k]}</span>`,
          locked ? t('unlockAt', { n: need }) : `${money(this.game.price(d.cost))} · ${prod}`,
        );
        button.disabled = locked;
      }
    } else if (this.category === 'bulldoze') {
      opt(t('toolBulldoze'), !this.removePipes, () => (this.removePipes = false), '<span class="ico">🚜</span>');
      opt(t('removePipes'), this.removePipes, () => (this.removePipes = true), '<span class="ico">〰️</span>');
    }
  }

  // ------------------------------------------------------------------ painéis

  select(id: number | null): void {
    this.selected = id;
    if (id === null) {
      if (this.panel === 'info') this.closePanel();
    } else {
      this.panel = 'info';
      this.renderPanel();
    }
  }

  showNewGame(): void {
    this.panel = 'newGame';
    this.renderPanel();
  }

  togglePanel(p: 'budget' | 'settings'): void {
    if (this.panel === p) this.closePanel();
    else {
      this.panel = p;
      this.renderPanel();
    }
  }

  closePanel(): void {
    this.panel = null;
    $('#panel').classList.add('hidden');
  }

  private renderPanel(): void {
    const p = $('#panel');
    p.classList.remove('hidden');
    if (this.panel === 'budget') this.renderBudget(p);
    else if (this.panel === 'settings') this.renderSettings(p);
    else if (this.panel === 'info') this.renderInfo(p);
    else if (this.panel === 'newGame') this.renderNewGame(p);
    p.querySelector<HTMLElement>('[data-close]')?.addEventListener('click', () => this.closePanel());
  }

  private header(title: string): string {
    return `<h3><span>${title}</span><button data-close title="${t('close')}">×</button></h3>`;
  }

  private renderNewGame(p: HTMLElement): void {
    p.innerHTML = `${this.header(t('newGame'))}
      <div class="note">${t('chooseMode')}</div>
      <div class="stack">${DIFFICULTY_KEYS.map((k) => {
        const d = DIFFICULTIES[k];
        const money0 = d.free ? '∞' : money(d.startMoney);
        return `<button class="btn" data-mode="${k}"><b>${t(`mode_${k}`)}</b> · ${money0}<br><small>${t(`modeHint_${k}`)}</small></button>`;
      }).join('')}</div>`;
    p.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => {
      b.onclick = () => this.act.newGame(b.dataset.mode as Difficulty);
    });
  }

  private renderBudget(p: HTMLElement): void {
    const g = this.game;
    const b = g.budget;
    const row = (k: string, v: number, cls = '') =>
      `<div class="row ${cls}"><span>${k}</span><b class="${v >= 0 ? 'pos' : 'neg'}">${money(v)}</b></div>`;
    p.innerHTML = `${this.header(t('budget'))}
      <div class="note">${t('mode')}: ${t(`mode_${g.difficulty}`)}</div>
      <h4>${t('taxes')}</h4>
      ${(['R', 'C', 'I'] as const)
        .map(
          (z) =>
            `<div class="slider"><span>${t(`tax${z}`)}</span><input type="range" min="1" max="29" value="${g.taxes[z]}" data-tax="${z}"/><b id="tax-${z}">${g.taxes[z]}%</b></div>`,
        )
        .join('')}
      <h4>${t('income')}</h4>
      ${row(t('zoneR'), b.incomeR)}${row(t('zoneC'), b.incomeC)}${row(t('zoneI'), b.incomeI)}
      <h4>${t('expenses')}</h4>
      ${row(t('roadsUpkeep'), -b.roads)}${row(t('servicesUpkeep'), -b.services)}${row(t('networkUpkeep'), -b.network)}${b.loan ? row(t('loanPayment'), -b.loan) : ''}
      ${row(t('balance'), b.balance, 'total')}
      <h4>${t('loan')}</h4>
      ${
        g.loan
          ? `<div class="note">${t('loanInfo', { amount: money(g.loan.remaining) })}</div><button class="btn" id="loan-repay">${t('repayLoan', { amount: money(g.loan.remaining) })}</button>`
          : `<button class="btn primary" id="loan-take">${t('takeLoan', { amount: money(g.loanAmount) })}</button>`
      }`;
    p.querySelectorAll<HTMLInputElement>('[data-tax]').forEach((inp) => {
      inp.oninput = () => {
        const z = inp.dataset.tax as 'R' | 'C' | 'I';
        g.taxes[z] = Number(inp.value);
        $(`#tax-${z}`).textContent = `${inp.value}%`;
        g.budget = g.computeBudget();
      };
      inp.onchange = () => this.renderPanel();
    });
    const take = p.querySelector<HTMLElement>('#loan-take');
    if (take)
      take.onclick = () => {
        g.takeLoan();
        this.renderPanel();
      };
    const repay = p.querySelector<HTMLElement>('#loan-repay');
    if (repay)
      repay.onclick = () => {
        g.repayLoan();
        this.renderPanel();
      };
  }

  private renderSettings(p: HTMLElement): void {
    const cur = currentLanguage();
    p.innerHTML = `${this.header(t('settings'))}
      <h4>${t('language')}</h4>
      <select id="lang">${LANGUAGES.map((l) => `<option value="${l.code}" ${l.code === cur ? 'selected' : ''}>${l.name}${isAutoTranslated(l.code) ? ' ✨' : ''}</option>`).join('')}</select>
      <div class="note" id="lang-note">${isAutoTranslated(cur) ? t('autoNote') : ''}</div>
      <h4>${t('save')}</h4>
      <div class="stack">
        <button class="btn" id="st-export">💾 ${t('exportSave')}</button>
        <button class="btn" id="st-import">📂 ${t('importSave')}</button>
        <button class="btn" id="st-new">🆕 ${t('newGame')}</button>
      </div>
      <div class="note" style="margin-top:14px">${t('controls')}</div>`;
    const sel = p.querySelector<HTMLSelectElement>('#lang')!;
    sel.onchange = async () => {
      const note = p.querySelector<HTMLElement>('#lang-note')!;
      sel.disabled = true;
      note.textContent = t('translating');
      const res = await setLanguage(sel.value, (d, tot) => (note.textContent = `${t('translating')} ${d}/${tot}`));
      if (!res.ok) this.toast(t('translateFailed'), 'error');
    };
    p.querySelector<HTMLElement>('#st-export')!.onclick = () => this.act.exportFile();
    p.querySelector<HTMLElement>('#st-import')!.onclick = () => this.act.importFile();
    p.querySelector<HTMLElement>('#st-new')!.onclick = () => {
      if (confirm(t('confirmNew'))) this.showNewGame();
    };
  }

  private renderInfo(p: HTMLElement): void {
    const b = this.selected !== null ? this.game.buildings.get(this.selected) : undefined;
    if (!b) {
      this.closePanel();
      return;
    }
    if (b.kind === 'service') {
      const d = SERVICE_DEFS[b.service!];
      const { power, water, factor } = this.game.productionOf(b.service!, b.x, b.z, b.fullOutput);
      const output = d.extender ? t('extender') : d.power ? `⚡ ${power.toFixed(1)} MW` : `💧 ${water.toFixed(1)} m³`;
      const terrain =
        d.terrain && !b.fullOutput
          ? `<div class="row"><span>${t(d.terrain === 'wind' ? 'layerWind' : 'layerAquifer')}</span><b>${Math.round(factor * 100)}%</b></div>`
          : '';
      p.innerHTML = `${this.header(`${SERVICE_ICON[b.service!]} ${t(b.service!)}`)}
        <div class="row"><span>${t('status')}</span><b>${t('service')}</b></div>
        <div class="row"><span>${t('production')}</span><b>${output}</b></div>${terrain}
        <div class="row"><span>${t('upkeep', { n: money(this.game.price(d.upkeep)) })}</span></div>`;
      return;
    }
    const def = ZONE_DEFS[b.zone!][b.level - 1];
    const name = t(`zone${b.zone}`);
    // explica por que falta um recurso: sem ligação, fora do alcance ou produção insuficiente
    const reason = (link: typeof b.powerLink) => t(isLinked(link) ? 'lowProduction' : link);
    const status = b.abandoned
      ? t('abandoned')
      : !b.powered
        ? `${t('noPower')} (${reason(b.powerLink)})`
        : !b.watered
          ? `${t('noWater')} (${reason(b.waterLink)})`
          : t('statusOk');
    const loss = [b.powerLink, b.waterLink].map((l) => (isLinked(l) ? `+${Math.round((lossFactor(l.dist) - 1) * 100)}%` : '—'));
    const ok = !b.abandoned && b.powered && b.watered;
    p.innerHTML = `${this.header(`${name} · ${t('level', { n: b.level })}`)}
      <div class="row"><span>${t('status')}</span><b class="${ok ? 'pos' : 'neg'}">${status}</b></div>
      <div class="row"><span>${b.zone === 'R' ? t('residents') : t('jobs')}</span><b>${Math.round(b.occupants)} / ${def.capacity}</b></div>
      <div class="row"><span>⚡ ${t('consumption')}</span><b>${def.power} MW</b></div>
      <div class="row"><span>💧 ${t('consumption')}</span><b>${def.water} m³</b></div>
      <div class="row"><span>${t('networkLoss')}</span><b>⚡ ${loss[0]} · 💧 ${loss[1]}</b></div>
      ${b.zone === 'R' ? `<div class="row"><span>${t('layerPollution')}</span><b>${Math.round(this.game.pollution.at(b.x, b.z) * 100)}%</b></div>` : ''}`;
  }
}
