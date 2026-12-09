# Задача: компактная раскладка и трассировка redstone-схемы (LogicCraft → Minecraft)

Документ для разбора «со стороны»: что решаем, что есть сейчас, чем плохо, какой результат нужен. Код: `src/core/mc/layout.ts` (раскладка + маршрутизатор), `src/core/mc/lower.ts` (схема → примитивы).

## 1. Зачем
Из схемы вентилей LogicCraft делаем настоящий redstone (Java 1.21.x, датапак с `.nbt`-структурой). Долгая цель: SHA-256 (двойной хеш биткоина) как redstone-схема. Сейчас для этого мала не скорость блоков, а **сам алгоритм раскладки**: он не масштабируется по времени и даёт очень рыхлые схемы.

## 2. Вход и выход
- **Вход:** нетлист примитивов после `lower.ts`: вентили `NOT / OR(n входов) / NOR / AND / XOR` (в redstone каждый сводится к «NOR-ячейкам»), входы (рычаг / кнопка / блок), выходы (лампа), цепи (net) с одним источником и несколькими приёмниками. Допустимы петли (защёлки). Макросы (вложенные части) — опционально «плитки».
- **Выход:** трёхмерная сетка блоков (`VoxelGrid`), в которой при включении входов лампы горят ровно так, как в симуляторе LogicCraft (проверено на реальном сервере).

## 3. Физика redstone, которую обязан учитывать раскладчик
- **Ячейка вентиля (NOR):** твёрдый блок + настенный редстоун-факел на восточной стороне; входы подходят пылью к блоку (слоты W / N / S), выход — пыль за факелом (x+2). Инверсия — свойство факела. Задержка 1 тик на вентиль.
- **Пыль:** сила 15 падает на 1 за блок; нужен **повторитель** каждые ≤14 блоков (в коде при силе ≤7, повторитель = +1 тик). Подъём/спуск на уровень — «рампа» из 2 блоков, стоит −2 силы; подряд ≤2 рампы, дальше плоская ячейка.
- **Соседние пыли одного уровня соединяются.** Разные цепи нельзя вести вплотную. Поэтому: узлы сетки на чётных координатах (x = 2i, z = 2j), между узлами «рёберные» ячейки; каждая цепь занимает узел/ребро целиком; пересечения — только на разных уровнях.
- **Уровни:** пыль на y = 2L+1 на опорном блоке y = 2L. Над пылью воздух (над нижним концом рампы на уровне L нельзя ставить провод уровня L+1).
- **Этажи (floors):** схема режется на этажи по K = 3 уровня проводов, чтобы расти вверх, а не вширь (лимит высоты мира большой, лимит чанков — нет: загрузка полосами /forceload ≤256 чанков за команду).
- Мощность/торчащие блоки: вентиль блокирует рёбра вокруг себя на нужных уровнях (выход гейта — на lv и lv+1: факел питает блок над собой).
- **Панель управления:** все рычаги (с табличками и лампами-индикаторами) и выходные лампы стоят на одной вертикальной стене западнее схемы, провода идут оттуда.

## 4. Что реализовано сейчас
1. **Размещение:** вентили по колонкам по логической глубине (depthsOf); порядок в колонке — барицентр (среднее y входов) + группировка по «какому выходу служит»; шаг сетки `pitch` ∈ {3,4,5,6,8,11}; колонки складываются в этажи (`fx` групп колонок друг над другом × `fy` стеков в колонке), план этажности выбирается из ≤4 кандидатов.
2. **Маршрутизация:** цепи по одной, порядок «ближние первыми» (`near`) или «дальние» (`far`). Для каждой цепи A* по состояниям (узел, уровень, число рамп подряд) от всего уже проложенного дерева цепи до очередного приёмника; стоимость: ребро 1, рампа 4; эвристика — манхэттен. Проложенное сразу занимает узлы/рёбра (жёсткая занятость). Данные — `Int32Array` по уровням (узлы, рёбра), поиск на типизированных массивах.
3. **Перебор параметров:** для каждого плана (этажность) перебираем `pitch × xgap × order`, **первая попытка, где все цепи легли, берётся**; из нескольких планов выбирается лучший по размеру. Любая неудача одной цепи ⇒ вся попытка пересчитывается заново с большим шагом.
4. **Сборка:** пыль → соединения/сила → повторители; факелы/лампы/рычаги получают начальные состояния; плитки (модули) укладываются штампом (по умолчанию отключено: экономят время, но не место).

## 5. Измерения (MacBook Air, Node, flat ripple-сумматор)
| схема | вентилей | время раскладки | габариты (X×Y×Z) | объём на вентиль |
|---|---|---|---|---|
| 4-бит | 160 | 0,7 с | 63×25×165 (раньше 99×25×107) | ≈ 1 600 блоков (bbox) |
| 8-бит | 320 | 5,4 с (было 23 с) | 305×37×201 | ≈ 7 000 |
| 16-бит | 640 | 17 с (было 198 с) | 821×49×465 | ≈ 29 000 |

Профиль 8-бит (старая версия): ≈ 70% времени — `route` (A*) и куча, остальное — сборка и GC. Но главный фактор не константа, а **число неудачных попыток**: на 8 битах ≈ 20 попыток, 16 из них падают на «could not route» (одна цепь не нашла путь), и каждая неудача стоит почти как целая раскладка. С ростом схемы нужный `pitch` растёт, схема раздувается вширь.

## 6. Чем плохо
1. **Жёсткая занятость + «одна неудача — всё заново».** Нет перекладки отдельных цепей, нет переговоров за ресурс.
2. **Плотность зависит от шага сетки.** Шаг одинаков для всех колонок; плотные места определяют шаг всей схемы.
3. **Размещение не знает о маршрутизируемости** (барицентр по колонкам, без оценки перегруженности каналов).
4. **Сложность по времени** растёт быстрее линейной по числу вентилей (каждый A* по сетке `W·H·NL·3` состояний, неудачи тоже обходят всё).
5. Все цепи на одной сетке — никакой иерархии; регулярность (32 одинаковых разряда сумматора) не используется (плитки есть, но дают рыхлую схему).
6. Панель на стене: все ~50–100 цепей входят в схему через узкий коридор у стены.

## 7. Что должно получиться (цели)
Метрики по порядку важности:
1. **Масштаб:** раскладка 1 000 вентилей ≤ 10 с, 10 000 ≤ 2 мин, 100 000 ≤ 30 мин (в браузере/Tauri, один поток, допускается Web Worker и инкрементальность с прогрессом).
2. **Плотность:** объём bbox ≤ ~500 блоков на вентиль на больших схемах (сейчас 1 600–29 000). Форма ближе к кубу/плите, а не к длинной ленте; число чанков — минимум.
3. **Корректность не обсуждается:** итог эквивалентен симулятору (все входные векторы на реальном сервере), без коротких замыканий между цепями, сигнал не затухает, рампы/повторители по правилам из п. 3.
4. **Детерминизм:** одна схема → одна раскладка.
5. Критический путь в тиках не должен резко расти (но он вторичен: не мешает SHA-256, если есть защёлки/тактирование).

## 8. Ориентир по размеру целевой схемы (SHA-256)
- **Развёрнутый (один раунд = один слой):** ~64 раунда × (≈7 32-битных сумматоров по ~18 вентилей/бит + XOR/Ch/Maj) + расписание сообщения ≈ 0,3–0,5 млн вентилей на один блок сжатия, ~1 млн для двойного хеша биткоина.
- **Итеративный (один раунд переиспользуется 64 такта, регистры на защёлках):** ≈ 15–30 тыс. вентилей, зато нужны тактирование и состояние (защёлки уже работают). Для раскладчика это основной реалистичный целевой масштаб: **10–30 тыс. вентилей, много одинаковых 32-битных слоёв**.
- Поэтому критичны: (а) масштаб до ~30 тыс. вентилей, (б) использование регулярности (битовые срезы, 32-разрядные шины), (в) ширина шин при трассировке (32 параллельные цепи в одну сторону).

## 9. Идеи, которые я рассматривал (проверить / предложить лучше)
- **Negotiated congestion (PathFinder):** все цепи сразу, разрешить временное пересечение с растущей штрафной стоимостью «исторической перегрузки», перекладывать только спорные цепи. Убирает перебор `pitch` и «одна неудача — всё заново».
- **Глобальное размещение (min-cut / квадратичное / спектральное) + бисекция** вместо барицентра по колонкам; вывод габарита по плотности.
- **Каналы между колонками переменной ширины** (ширина = число цепей, проходящих через разрез / число уровней), вместо единого `pitch`.
- **Иерархия:** раскладывать модуль (битовый срез, сумматор) один раз с портами на границе (как плитки), но с учётом объёма: плитка = плотный регулярный блок + шины между плитками, вместо кольца свободных узлов вокруг каждой.
- **Тракты шин:** 32 параллельных цепи как один «толстый» маршрут (общая трасса, затем разведение).
- **Ограничение A* окном** (bbox дерева + цель ± запас) с запасным полным поиском; двунаправленный A*/Jump-point не подходит (стоимости ребра/рампы неоднородны).
- **Другие ячейки вентилей** (компактнее NOR-ячейка, 2-входовой вентиль «боком», вертикальные ячейки), если выигрыш в объёме больше, чем стоимость сложности.
- **Постобработка:** сжатие (удаление пустых строк/колонок узлов), замена цепочек повторителей, слияние близких параллельных цепей.

## 10. Как проверять
- Генераторы тестовых схем: `tools/mc/demos.ts` (`buildRippleAdder(n)`, гейты, защёлка), `tools/mc/probe.ts` — `node build/mc-probe.mjs <бит> <этажей> [шаг]` (собирать: `npx esbuild tools/mc/probe.ts --bundle --platform=node --format=esm --outfile=build/mc-probe.mjs`); `MCDEBUG=1` печатает каждую попытку.
- Юнит-тесты: `npx vitest run` (158).
- **Оракул — настоящий сервер:** `npm run mc:build`, затем `node tools/mc/e2e.mjs [схема]` (ванильный сервер 1.21.11 в `.mc-test/`, RCON, все векторы, лампы под рычагами, надписи). Любая новая раскладка обязана пройти все 16 схем.
- Первый шаг для нового алгоритма: добавить схемы 16/32-бит и 1 000+ вентилей в `tools/mc/build-circuit.ts` и измерять время/объём таблицей из п. 5.



---

# Приложение: код (TypeScript), чтобы можно было предлагать изменения без доступа к репозиторию

Файл `src/core/mc/layout.ts` (~1 100 строк). Ниже его ключевые части без изменений. Типы: `FREE = -1` (узел/ребро свободно), `BLOCK = -2` (закрыто), `n >= 0` — номер цепи-владельца, `-(n+3)` — «зарезервировано над терминалом цепи n». Направления `d`: 0 = восток (+i), 1 = юг (+j), 2 = запад, 3 = север; `DI = [1,0,-1,0]`, `DJ = [0,1,0,-1]`. Узел (i,j) лежит в блоке x = 2i, z = 2j; ребро между соседними узлами — блок между ними (x = 2i+1 и т. д.). Уровень L: пыль на высоте y = 2L+1.

## A. Входной нетлист (`src/core/mc/lower.ts`)
```ts
export type McInputKind = 'lever' | 'button' | 'block' | 'port';

export interface McInput {
  id: string;
  /** id of the LogicCraft part (after flattening) */
  partId: string;
  name: string;
  kind: McInputKind;
  net: number;
  initial: 0 | 1;
}

export interface McOutput {
  id: string;
  partId: string;
  name: string;
  net: number;
}

export interface McGate {
  id: string;
  /** 1..3 input nets */
  inputs: number[];
  output: number;
  /** the kind of LogicCraft gate this cell was made for (used to colour the blocks) */
  role: McRole;
}

export type McRole = 'and' | 'or' | 'xor' | 'not' | 'nor';

/** an instance of a module (a user-made part that is used several times and is built once as a tile) */
export interface McMacro {
  id: string;
  /** key in McNetlist.modules */
  module: string;
  /** nets that feed the module's input ports (same order as module.inputs) */
  inputs: number[];
  /** nets driven by the module's output ports (same order as module.outputs) */
  outputs: number[];
  label: string;
}

export interface McNetlist {
  netCount: number;
  macros: McMacro[];
  /** modules shared by all macros (also referenced from nested modules) */
  modules: Map<string, McNetlist>;
  inputs: McInput[];
  outputs: McOutput[];
  gates: McGate[];
```

## B. Очередь, сегменты и маршрутизатор (A* по состоянию «узел, уровень, число рамп подряд»)
```ts
const FREE = -1;
const BLOCK = -2;
class Heap {
  private f = new Float64Array(1024);
  private v = new Int32Array(1024);
  size = 0;
  topV = 0;
  clear() {
    this.size = 0;
  }
  push(f: number, v: number) {
    if (this.size === this.f.length) {
      const nf = new Float64Array(this.size * 2);
      nf.set(this.f);
      this.f = nf;
      const nv = new Int32Array(this.size * 2);
      nv.set(this.v);
      this.v = nv;
    }
    const F = this.f;
    const V = this.v;
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (F[p] <= f) break;
      F[i] = F[p];
      V[i] = V[p];
      i = p;
    }
    F[i] = f;
    V[i] = v;
  }
  /** removes the smallest entry; its value is in topV */
  pop() {
    const F = this.f;
    const V = this.v;
    this.topV = V[0];
    const n = --this.size;
    if (n > 0) {
      const f = F[n];
      const v = V[n];
      let i = 0;
      for (;;) {
        let m = 2 * i + 1;
        if (m >= n) break;
        if (m + 1 < n && F[m + 1] < F[m]) m++;
        if (F[m] >= f) break;
        F[i] = F[m];
        V[i] = V[m];
        i = m;
      }
      F[i] = f;
      V[i] = v;
    }
  }
}

/** a routed connection of one net: either a plain edge on one level or a ramp between the levels */
interface Seg {
  /** node a and node b (a = parent side after orientation) with their levels */
  a: [number, number, number];
  b: [number, number, number];
  ramp: boolean;
  repeater?: boolean;
}

class Router {
  readonly W: number;
  readonly H: number;
  /** owner of node (level, i, j): FREE, BLOCK or a net id */
  nodeUse: Int32Array[];
  /** owner of the edge (horizontal then vertical) */
  edgeUse: Int32Array[];
  segs = new Map<number, Seg[]>();
  /** set when a ramp would have to share its low node with a level 1 wire of the same net */
  bad = false;
  readonly NL: number;
  // search state shared by all route() calls (a stamp tells which entries belong to the current search)
  private gArr: Int32Array;
  private stamp: Int32Array;
  private prevArr: Int32Array;
  private prevRamp: Uint8Array;
  private cur = 0;
  private heap = new Heap();
  constructor(W: number, H: number, NL: number) {
    this.W = W;
    this.H = H;
    this.NL = NL;
    this.nodeUse = Array.from({ length: NL }, () => new Int32Array(W * H).fill(FREE));
    this.edgeUse = Array.from({ length: NL }, () => new Int32Array(2 * W * H).fill(FREE));
    const n = 3 * NL * W * H;
    this.gArr = new Int32Array(n);
    this.stamp = new Int32Array(n);
    this.prevArr = new Int32Array(n);
    this.prevRamp = new Uint8Array(n);
  }
  node(i: number, j: number): number {
    return j * this.W + i;
  }
  /** edge id between (i,j) and its neighbour in direction d (0 E, 1 S, 2 W, 3 N) */
  edge(i: number, j: number, d: number): number {
    if (d === 0) return this.node(i, j);
    if (d === 1) return this.W * this.H + this.node(i, j);
    if (d === 2) return this.node(i - 1, j);
    return this.W * this.H + this.node(i, j - 1);
  }
  /** the node above a ramp's low end must stay empty (it may be reserved for the net itself) */
  private upFree(L: number, i: number, j: number, n: number): boolean {
    const u = this.nodeUse[L][this.node(i, j)];
    return u === FREE || u === -(n + 3); // -(n+3): kept free above a terminal of net n for its own ramp
  }
  inb(i: number, j: number): boolean {
    return i >= 0 && j >= 0 && i < this.W && j < this.H;
  }
  /** connect `sink` (a node on level tl) to the already routed part of net n; false when impossible */
  route(n: number, tree: Set<number>, tl: number, ti: number, tj: number): boolean {
    const { W, H } = this;
    const S = W * H;
    const NLS = this.NL * S;
    // a state is (ramps in a row, level, node): a climb needs a flat cell (with a repeater) after two ramps, the signal would die
    const goalNode = tl * S + tj * W + ti;
    if (tree.has(goalNode)) return true;
    const { gArr, stamp, prevArr, prevRamp, heap } = this;
    const cur = ++this.cur;
    heap.clear();
    const h = (i: number, j: number) => Math.abs(i - ti) + Math.abs(j - tj);
    for (const s0 of tree) {
      gArr[s0] = 0;
      stamp[s0] = cur;
      prevArr[s0] = -1;
      const L = Math.floor(s0 / S);
      const r = s0 - L * S;
      heap.push(h(r % W, Math.floor(r / W)), s0);
    }
    const nodeUse = this.nodeUse;
    const edgeUse = this.edgeUse;
    const NL = this.NL;
    const relax = (from: number, to: number, cost: number, ramp: number, hh: number) => {
      if (stamp[to] === cur && gArr[to] <= cost) return;
      stamp[to] = cur;
      gArr[to] = cost;
      prevArr[to] = from;
      prevRamp[to] = ramp;
      heap.push(cost + hh, to);
    };
    while (heap.size) {
      heap.pop();
      const v = heap.topV;
      const c = Math.floor(v / NLS);
      const vn = v - c * NLS;
      if (vn === goalNode) {
        // walk back to the tree and commit every step
        let at = v;
        for (;;) {
          const pf = prevArr[at];
          if (pf < 0) break;
          this.commit(n, pf % NLS, at % NLS, prevRamp[at] === 1);
          tree.add(at % NLS);
          at = pf;
        }
        tree.add(goalNode);
        return !this.bad;
      }
      const L = Math.floor(vn / S);
      const r = vn - L * S;
      const j = Math.floor(r / W);
      const i = r - j * W;
      const gv = gArr[v];
      const from = prevArr[v];
      const fromR = from < 0 ? -1 : (from % NLS) % S;
      const nuL = nodeUse[L];
      const euL = edgeUse[L];
      for (let d = 0; d < 4; d++) {
        const ni = i + DI[d];
        const nj = j + DJ[d];
        if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
        const nn = nj * W + ni;
        if (nn === fromR) continue; // never go back over the edge we just used (on another level)
        const e = d === 0 ? r : d === 1 ? S + r : d === 2 ? r - 1 : S + r - W;
        if (euL[e] !== FREE) continue;
        const hh = h(ni, nj);
        // a plain edge cell on level L, a ramp cell uses the two levels it joins
        const o = nuL[nn];
        if (o === FREE || o === n) relax(v, L * S + nn, gv + 1, 0, hh);
        if (c >= 2) continue;
        // ramps to the neighbouring levels: the level above the low end must stay free (air above the dust)
        if (L + 1 < NL && edgeUse[L + 1][e] === FREE && this.upFree(L + 1, i, j, n)) {
          const o2 = nodeUse[L + 1][nn];
          if (o2 === FREE || o2 === n) relax(v, (c + 1) * NLS + (L + 1) * S + nn, gv + 4, 1, hh);
        }
        if (L > 0 && edgeUse[L - 1][e] === FREE && this.upFree(L, ni, nj, n)) {
          const o2 = nodeUse[L - 1][nn];
          if (o2 === FREE || o2 === n) relax(v, (c + 1) * NLS + (L - 1) * S + nn, gv + 4, 1, hh);
        }
      }
    }
    return false;
  }
  private commit(n: number, from: number, to: number, ramp: boolean) {
    const S = this.W * this.H;
    const dec = (s: number) => {
      const L = Math.floor(s / S);
      const r = s - L * S;
      return [L, r % this.W, Math.floor(r / this.W)] as [number, number, number];
    };
    const a = dec(from);
    const b = dec(to);
    let d = 0;
    for (; d < 4; d++) if (a[1] + DI[d] === b[1] && a[2] + DJ[d] === b[2]) break;
    const e = this.edge(a[1], a[2], d);
    for (const L of ramp ? [a[0], b[0]] : [a[0]]) {
      if (this.edgeUse[L][e] !== FREE) this.bad = true; // the same cell used twice in one path
      this.edgeUse[L][e] = n;
    }
    this.nodeUse[a[0]][this.node(a[1], a[2])] = n;
    this.nodeUse[b[0]][this.node(b[1], b[2])] = n;
    if (ramp) {
      // the low end needs air above its dust: nobody may use the next level there
      const low = a[0] < b[0] ? a : b;
      const up = this.nodeUse[low[0] + 1][this.node(low[1], low[2])];
      if (up !== FREE && up !== -(n + 3)) this.bad = true;
      if (up === FREE) this.nodeUse[low[0] + 1][this.node(low[1], low[2])] = BLOCK;
    }
    const list = this.segs.get(n) ?? [];
    list.push({ a, b, ramp });
    this.segs.set(n, list);
  }
}

/** logic depth of every gate (index 0..G-1) and macro (index G..G+M-1) */
```

## C. Глубина вентилей и планы этажности
```ts
function depthsOf(nl: McNetlist): number[] {
  const G = nl.gates.length;
  const total = G + nl.macros.length;
  const driver = new Map<number, number>();
  nl.gates.forEach((g, i) => driver.set(g.output, i));
  nl.macros.forEach((m, k) => m.outputs.forEach((o) => driver.set(o, G + k)));
  const level: number[] = new Array(total).fill(-1);
  const visiting = new Set<number>();
  const insOf = (n: number) => (n < G ? nl.gates[n].inputs : nl.macros[n - G].inputs);
  const calc = (n: number): number => {
    if (level[n] >= 0) return level[n];
    if (visiting.has(n)) return 0;
    visiting.add(n);
    let m = 0;
    for (const net of insOf(n)) {
      const d = driver.get(net);
      if (d !== undefined) m = Math.max(m, calc(d));
    }
    visiting.delete(n);
    return (level[n] = m + 1);
  };
  for (let i = 0; i < total; i++) calc(i);
  return level;
}

/** The blocks of one circuit (or module) before the signal states are known. Modules are built once and stamped. */
interface Geo {
  W: number;
  H: number;
  grid: VoxelGrid;
  dust: { x: number; y: number; z: number; net: number }[];
  torches: { x: number; y: number; z: number; net: number }[];
  /** dust cells that a torch or a device powers directly */
  sources: { x: number; y: number; z: number; net: number }[];
  macros: { geo: Geo; module: McNetlist; ox: number; oz: number; inNets: number[]; outNets: number[] }[];
  inPorts: { j: number }[];
  outPorts: { j: number }[];
  repeaters: number;
  critical: number;
  inputs: LayoutResult['inputs'];
  outputs: PlacedPort[];
  signs: LayoutResult['signs'];
}

interface Params {
  pitch: number;
  order: 'near' | 'far';
  NL: number;
  colors: boolean;
  /** floors: the circuit is cut into fx groups of columns on top of each other, and every column into fy stacks */
  fx: number;
  fy: number;
  /** extra nodes between the columns of a folded circuit (room for wires that change floors) */
  xgap: number;
  modules: Map<string, Geo>;
}

type Plan = { fx: number; fy: number };

/** how to stack the circuit so that the footprint is roughly square: a long circuit is cut in its length (groups of columns on top of each other), a tall one in its height, usually both */
function foldPlans(nl: McNetlist, pitch: number, forced?: number): Plan[] {
  if (nl.macros.length) return [{ fx: 1, fy: 1 }];
  const level = depthsOf(nl);
  const maxLevel = level.reduce((m, x) => Math.max(m, x), 0);
  const count = new Array(maxLevel + 2).fill(0);
  count[0] = nl.inputs.length;
  level.forEach((l) => count[l]++);
  count[maxLevel + 1] = nl.outputs.length;
  const width = count.length * pitch;
  const height = Math.max(...count) * pitch;
  const target = Math.max(Math.round(height / width), Math.round(width / height), Math.round(Math.sqrt(nl.gates.length / 12)));
  const main = Math.max(1, Math.min(12, forced ?? target));
  const ns = forced ? [main] : [main, Math.ceil((main * 2) / 3), Math.ceil(main / 2), Math.ceil(main / 4)];
  const plans: Plan[] = [];
  for (const k of ns) {
    if (k <= 1) continue;
    const fx = Math.max(1, Math.min(k, Math.round(Math.sqrt((k * width) / height))));
    plans.push({ fx, fy: Math.ceil(k / fx) }, { fx: k, fy: 1 }, { fx: 1, fy: k });
  }
  if (!forced || main === 1) plans.push({ fx: 1, fy: 1 });
  const seen = new Set<string>();
  return plans.filter((p) => !seen.has(`${p.fx}x${p.fy}`) && !!seen.add(`${p.fx}x${p.fy}`));
}

```

## D. Верхний цикл: перебор планов и параметров
```ts
export function layoutNetlist(nl: McNetlist, opts: LayoutOptions = {}): LayoutResult | { error: string } {
  const pitches = opts.pitch ? [opts.pitch] : [3, 4, 5, 6, 8, 11];
  const levels = Math.max(2, Math.min(6, opts.levels ?? 4));
  const colors = opts.colors ?? true;
  let last = 'routing failed';
  // as many floors as fit (fewer chunks, shorter wires); fewer floors or a wider pitch when the wires do not fit
  const plans = foldPlans(nl, pitches[0], opts.floors || undefined);
  if ((globalThis as { MCDEBUG?: boolean }).MCDEBUG) console.log('plans', JSON.stringify(plans));
  // every plan gets its first layout that routes; the one with the smallest footprint wins (a few plans are tried, not all)
  let best: LayoutResult | undefined;
  let tried = 0;
  // a failed attempt costs as much as a whole routing: big circuits try fewer plans (the first plans are the most likely ones to fit)
  const maxTried = nl.gates.length > 400 ? 1 : nl.gates.length > 200 ? 2 : 4;
  const area = (r: LayoutResult) => Math.sqrt(r.stats.sizeX * r.stats.sizeZ) * 0.6 + Math.max(r.stats.sizeX, r.stats.sizeZ) * 0.4;
  // pass 1 tries the 'near' order only (a failed attempt costs as much as a whole routing); the 'far' order is a last resort when nothing routed at all
  for (const orders of [['near'], ['far']] as const) {
    if (best) break;
    for (const plan of plans) {
      if (tried >= maxTried) break;
      let found: LayoutResult | undefined;
      search: for (const pitch of pitches) {
        for (const xgap of plan.fy > 1 ? [0, 2, 4] : [0]) {
          for (const order of orders) {
            const prm: Params = { pitch, order, NL: levels, colors, fx: plan.fx, fy: plan.fy, xgap, modules: new Map() };
            const t0 = Date.now();
            const g = buildGeo(nl, prm, false);
            if ((globalThis as { MCDEBUG?: boolean }).MCDEBUG) console.log('try', JSON.stringify(plan), pitch, xgap, order, 'error' in g ? g.error.slice(0, 60) : 'ok', Date.now() - t0, 'ms');
            if ('error' in g) {
              last = g.error;
              continue;
            }
            const r = assemble(nl, g, prm);
            if ('error' in r) {
              last = r.error;
              continue;
            }
            found = r;
            break search;
          }
        }
      }
      if (!found) continue;
      tried++;
      if (!best || area(found) < area(best)) best = found;
    }
  }
  return best ?? { error: last };
}

```

## E. Размещение и подготовка к маршрутизации (`buildGeo`: колонки, этажи, панель, терминалы, цикл маршрутизации)
```ts
function buildGeo(nl: McNetlist, prm: Params, isModule: boolean): Geo | { error: string } {
  const { pitch, colors } = prm;
  const K = 3; // wire levels per floor
  const PX = pitch;
  const PY = pitch;
  const G = nl.gates.length;
  const level = depthsOf(nl);
  const maxLevel = level.reduce((m, x) => Math.max(m, x), 0);

  // child geometry of every macro (built once per module)
  const childGeo: Geo[] = [];
  for (const m of nl.macros) {
    let g = prm.modules.get(m.module);
    if (!g) {
      const r = buildGeo(nl.modules.get(m.module)!, prm, true);
      if ('error' in r) return r;
      g = r;
      prm.modules.set(m.module, g);
    }
    childGeo.push(g);
  }

  // ---- placement: columns by logic depth, rows by barycentre of the nets that feed an item ----
  const cols: Item[][] = Array.from({ length: maxLevel + 2 }, () => []);
  nl.inputs.forEach((_, idx) => cols[0].push({ kind: 'in', idx, col: 0, ni: 0, nj: 0, lv: 0 }));
  nl.gates.forEach((_, idx) => cols[level[idx]].push({ kind: 'gate', idx, col: level[idx], ni: 0, nj: 0, lv: 0 }));
  nl.macros.forEach((_, idx) => cols[level[G + idx]].push({ kind: 'macro', idx, col: level[G + idx], ni: 0, nj: 0, lv: 0 }));
  // the lamps stand in the first column below the switches: inputs and outputs are in one place (tiles keep the lamps at the end)
  const lampsFirst = !isModule && nl.macros.length === 0;
  const outCol = lampsFirst ? 0 : maxLevel + 1;
  nl.outputs.forEach((_, idx) => cols[outCol].push({ kind: 'out', idx, col: outCol, ni: 0, nj: 0, lv: 0 }));
  // which output does each item (mostly) serve? Items of one output stay together: inputs are ordered by it
  const keyOf = new Map<string, number>();
  {
    const drv = new Map<number, string>();
    nl.gates.forEach((g, i) => drv.set(g.output, `g${i}`));
    nl.macros.forEach((m, k) => m.outputs.forEach((o) => drv.set(o, `m${k}`)));
    const inOf = new Map<number, number>();
    nl.inputs.forEach((i, idx) => inOf.set(i.net, idx));
    nl.outputs.forEach((o, k) => {
      const stack = [o.net];
      const seenNets = new Set<number>();
      while (stack.length) {
        const net = stack.pop()!;
        if (seenNets.has(net)) continue;
        seenNets.add(net);
        const idn = inOf.get(net);
        if (idn !== undefined && !keyOf.has(`i${idn}`)) keyOf.set(`i${idn}`, k);
        const d = drv.get(net);
        if (!d || keyOf.has(d)) continue;
        keyOf.set(d, k);
        stack.push(...(d[0] === 'g' ? nl.gates[+d.slice(1)].inputs : nl.macros[+d.slice(1)].inputs));
      }
    });
  }
  const keyFor = (it: Item): number => keyOf.get(`${it.kind === 'in' ? 'i' : it.kind === 'gate' ? 'g' : 'm'}${it.idx}`) ?? 1e6 + it.idx;
  const hasMacro = nl.macros.length > 0;
  // floors: columns without tiles are cut into F stacks standing on top of each other (levels 0, K, 2K, ...)
  const foldable = (c: number) => !isModule && !cols[c].some((it) => it.kind === 'macro');
  let F = 1;
  if (!isModule) {
    F = Math.max(1, Math.min(12, prm.fx * prm.fy));
  }
  // control panel: a vertical wall west of the circuit, switches in rows on top, lamps below (4 blocks between rows)
  const panel = lampsFirst;
  const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
  const nPanel = nl.inputs.length + nl.outputs.length;
  const perRow = Math.max(12, Math.ceil(Math.sqrt(nPanel) * 2.5));
  const outRows = Math.ceil(nl.outputs.length / perRow);
  const inRows = Math.ceil(nl.inputs.length / perRow);
  const panelTop = panel ? 2 * Math.max(0, outRows + inRows - 1) + 3 : 0;
  const NL = isModule ? prm.NL : Math.max(prm.NL, F > 1 ? F * K : 0, panelTop);
  let startX = 0; // first node column of the gates
  const CH = Math.max(PX, 5); // free channels around tiles: wires of other nets run there
  const yOf = new Map<number, number>(); // net -> node row of its driver
  const colX: number[] = [0];
  let maxCursor = 0;
  let maxRight = 0;
  const FX = isModule ? 1 : prm.fx;
  const FY = isModule ? 1 : prm.fy;
  const cols_mode = FX > 1 && !hasMacro;
  const groupOf = (c: number) => (cols_mode ? Math.min(FX - 1, Math.floor((c * FX) / cols.length)) : 0);
  for (let c = 0; c < cols.length; c++) {
    const items = cols[c];
    const inputYs = (it: Item): number[] => {
      const nets = it.kind === 'gate' ? nl.gates[it.idx].inputs : it.kind === 'macro' ? nl.macros[it.idx].inputs : it.kind === 'out' ? [nl.outputs[it.idx].net] : [];
      return nets.map((n) => yOf.get(n)).filter((y): y is number => y !== undefined);
    };
    const desired = (it: Item): number | undefined => {
      const ys = inputYs(it);
      return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : undefined;
    };
    const bary = (it: Item): number => (lampsFirst && it.kind === 'out' ? 1e9 + it.idx : (desired(it) ?? keyFor(it) * 1000 + it.idx));
    const keyed = items.map((it) => ({ it, b: bary(it) }));
    keyed.sort((x, y) => x.b - y.b || keyFor(x.it) - keyFor(y.it) || x.it.idx - y.it.idx);
    cols[c] = keyed.map((k) => k.it);
    if (panel && c === 0) {
      const ins = cols[0].filter((it) => it.kind === 'in').sort((a, b) => natural(nl.inputs[a.idx].name, nl.inputs[b.idx].name));
      const outs = cols[0].filter((it) => it.kind === 'out').sort((a, b) => natural(nl.outputs[a.idx].name, nl.outputs[b.idx].name));
      let endRow = 0;
      const put = (list: Item[], firstRow: number) =>
        list.forEach((it, k) => {
          const row = firstRow + Math.floor(k / perRow);
          it.ni = 1;
          it.nj = 1 + (k % perRow) * PY;
          it.lv = 2 * row;
          endRow = Math.max(endRow, it.nj + PY);
          if (it.kind === 'in') yOf.set(nl.inputs[it.idx].net, it.nj);
        });
      put(outs, 0);
      put(ins, outRows);
      cols[0] = [...outs, ...ins];
      maxCursor = Math.max(maxCursor, endRow);
      const w0 = PX + 3 + Number((globalThis as { PGAP?: number }).PGAP ?? 0) * Math.ceil(nPanel / 4); // the wall stands a little apart from the circuit; the wires of all its switches and lamps need room to fan out
      maxRight = Math.max(maxRight, w0);
      colX.push(w0);
      startX = w0;
      continue;
    }
    if (cols_mode && c > 0 && groupOf(c) !== groupOf(c - 1)) colX[c] = startX; // the next group of columns starts a new floor above the first one
    let colW = PX + (FY > 1 && foldable(c) ? prm.xgap : 0);
    for (const it of cols[c]) if (it.kind === 'macro') colW = Math.max(colW, childGeo[it.idx].W + CH);
    // the first column (switches and lamps) stays on the ground floor unless it is much taller than the others
    const tallOther = cols.reduce((m, col, k) => (k === 0 ? m : Math.max(m, col.length)), 1);
    const nF = foldable(c) && (c > 0 || !lampsFirst || cols[0].length > 1.5 * tallOther) ? FY : 1;
    const start = isModule ? 1 : hasMacro ? CH : 0; // a module keeps its top ring row free
    const curs: number[] = new Array(nF).fill(start);
    const total = cols[c].length;
    let cursor = start;
    cols[c].forEach((it, k) => {
      const fl = Math.min(nF - 1, Math.floor((k * nF) / total));
      it.lv = (groupOf(c) * FY + fl) * K;
      cursor = curs[fl];
      it.ni = colX[c] + 1;
      if (it.kind === 'macro') {
        const g = childGeo[it.idx];
        it.ni = colX[c];
        const want = desired(it);
        it.nj = Math.max(cursor, want === undefined ? 0 : Math.round(want - g.H / 2));
        cursor = it.nj;
        nl.macros[it.idx].outputs.forEach((o, k) => yOf.set(o, cursor + g.outPorts[k].j));
        cursor += g.H + CH;
      } else {
        const want = desired(it);
        it.nj = Math.max(cursor + 1, want === undefined ? 0 : Math.round(want));
        const out = it.kind === 'gate' ? nl.gates[it.idx].output : it.kind === 'in' ? nl.inputs[it.idx].net : -1;
        if (out >= 0) yOf.set(out, it.nj);
        cursor = it.nj - 1 + PY;
      }
      curs[fl] = cursor;
    });
    maxCursor = Math.max(maxCursor, ...curs);
    maxRight = Math.max(maxRight, colX[c] + colW);
    colX.push(colX[c] + colW);
  }
  const lastCol = cols.length - 1;
  const W = isModule ? colX[lastCol] + 3 : maxRight + 2;
  const H = isModule ? maxCursor + 1 : maxCursor + 2;

  const R = new Router(W, H, NL);
  const nets: Net[] = Array.from({ length: nl.netCount }, (_, id) => ({ id, sinks: [] }));
  const gateSlots = new Map<number, { dir: number; net: number }[]>(); // gate -> input slots (dir: 2 W, 3 N, 1 S)
  /** close the cell between node (i,j) and its neighbour on levels lo..hi (default: all) */
  const blockEdge = (i: number, j: number, d: number, lo = 0, hi = NL - 1) => {
    for (let L = lo; L <= Math.min(hi, NL - 1); L++) R.edgeUse[L][R.edge(i, j, d)] = BLOCK;
  };
  const blockNode = (i: number, j: number, lv = 0) => {
    // without floors the whole column is closed; with floors only the span of the floor (wires of other floors pass elsewhere)
    const lo = F > 1 ? lv : 0;
    const hi = F > 1 ? Math.min(NL - 1, lv + K - 1) : NL - 1;
    for (let L = lo; L <= hi; L++) R.nodeUse[L][R.node(i, j)] = BLOCK;
  };
  if (isModule) {
    // the ring of nodes around a module belongs to whoever places it: no wire of the module may use it
    for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) {
      if (i !== 0 && j !== 0 && i !== W - 1 && j !== H - 1) continue;
      blockNode(i, j);
      for (let d = 0; d < 4; d++) if (R.inb(i + DI[d], j + DJ[d])) blockEdge(i, j, d);
    }
  }
  for (const col of cols) {
    for (const it of col) {
      const { ni, nj } = it;
      if (it.kind === 'macro') {
        const g = childGeo[it.idx];
        const m = nl.macros[it.idx];
        // the inside of the tile is closed for the parent; only the ring around it can be used
        for (let i = ni + 1; i <= ni + g.W - 2; i++) for (let j = nj + 1; j <= nj + g.H - 2; j++) {
          blockNode(i, j);
          for (let d = 0; d < 4; d++) blockEdge(i, j, d);
        }
        m.inputs.forEach((net, k) => nets[net].sinks.push({ i: ni, j: nj + g.inPorts[k].j, lv: 0 }));
        m.outputs.forEach((net, k) => {
          nets[net].source = { i: ni + g.W - 1, j: nj + g.outPorts[k].j, lv: 0, kind: 'macro' };
        });
        continue;
      }
      if (panel && (it.kind === 'in' || it.kind === 'out')) {
        blockEdge(ni, nj, 0, it.lv, it.lv);
        if (it.kind === 'in') nets[nl.inputs[it.idx].net].source = { i: ni + 1, j: nj, lv: it.lv, kind: 'in' };
        else nets[nl.outputs[it.idx].net].sinks.push({ i: ni + 1, j: nj, lv: it.lv });
        continue;
      }
      blockNode(ni, nj, it.lv);
      if (it.kind === 'gate') {
        const g = nl.gates[it.idx];
        const dirs = [2, 3, 1];
        const sl = g.inputs.map((net, k) => ({ dir: dirs[k], net }));
        gateSlots.set(it.idx, sl);
        for (const s of sl) {
          blockEdge(ni, nj, s.dir, it.lv, it.lv);
          nets[s.net].sinks.push({ i: ni + DI[s.dir], j: nj + DJ[s.dir], lv: it.lv });
        }
        blockEdge(ni, nj, 0, it.lv, it.lv + 1);
        nets[g.output].source = { i: ni + 1, j: nj, lv: it.lv, kind: 'gate' };
      } else if (it.kind === 'in') {
        blockEdge(ni, nj, 0, it.lv, it.lv);
        if (!isModule) blockEdge(ni, nj, 2, it.lv, it.lv);
        nets[nl.inputs[it.idx].net].source = { i: ni + 1, j: nj, lv: it.lv, kind: 'in' };
      } else {
        blockEdge(ni, nj, 2, it.lv, it.lv);
        nets[nl.outputs[it.idx].net].sinks.push({ i: ni - 1, j: nj, lv: it.lv });
      }
    }
  }
  if (panel) {
    // the wall: no wire may cross the two node columns of the panel
    for (let i = 0; i < 2; i++) for (let j = 0; j < H; j++) for (let L = 0; L < NL; L++) R.nodeUse[L][R.node(i, j)] = BLOCK;
  }
  // terminal nodes belong to their net (or stay blocked when the net is not routed)
  const routed = (n: Net) => !!n.source && n.sinks.length > 0;
  for (const n of nets) {
    const terms = [...(n.source ? [n.source] : []), ...n.sinks];
    for (const t of terms) {
      const idx = R.node(t.i, t.j);
      const cur = R.nodeUse[t.lv][idx];
      if (cur !== FREE && cur !== n.id) return { error: `two terminals collide at node ${t.i},${t.j} (owner ${cur}, net ${n.id}, ${isModule ? 'module' : 'top'})` };
      R.nodeUse[t.lv][idx] = routed(n) ? n.id : BLOCK;
      // nobody may cross over a terminal on the next level: its own wire needs a way up
      if (routed(n) && t.lv + 1 < NL && R.nodeUse[t.lv + 1][idx] === FREE) R.nodeUse[t.lv + 1][idx] = -(n.id + 3);
    }
  }

  // ---- routing ----
  const todo = nets.filter(routed);
  const dist = (n: Net) => Math.max(...n.sinks.map((s) => Math.abs(s.i - n.source!.i) + Math.abs(s.j - n.source!.j)));
  todo.sort((a, b) => (prm.order === 'near' ? dist(a) - dist(b) : dist(b) - dist(a)));
  for (const n of todo) {
    const tree = new Set<number>([n.source!.lv * W * H + R.node(n.source!.i, n.source!.j)]);
    const sinks = [...n.sinks].sort((a, b) => Math.abs(a.i - n.source!.i) + Math.abs(a.j - n.source!.j) - (Math.abs(b.i - n.source!.i) + Math.abs(b.j - n.source!.j)));
    for (const t of sinks) if (!R.route(n.id, tree, t.lv, t.i, t.j)) {
      if ((globalThis as { MCDEBUG?: boolean }).MCDEBUG) {
        const o = (i: number, j: number) => [...Array(NL).keys()].map((L) => (R.inb(i, j) ? R.nodeUse[L][R.node(i, j)] : 'x')).join('/');
        const e = (i: number, j: number, d: number) => (R.inb(i + DI[d], j + DJ[d]) ? R.edgeUse[0][R.edge(i, j, d)] : 'x');
        console.log('sink', t.i, t.j, 'net', n.id, 'self', o(t.i, t.j));
        for (let d = 0; d < 4; d++) console.log(' dir', d, 'node', o(t.i + DI[d], t.j + DJ[d]), 'edge', e(t.i, t.j, d));
        console.log('src', n.source!.i, n.source!.j, 'tree size', tree.size);
      }
      return { error: `could not route net ${n.id} from ${n.source!.kind} ${n.source!.i},${n.source!.j} to ${t.i},${t.j}${R.bad ? ' (conflict)' : ''}${isModule ? ' in a module' : ''}` };
    }
  }

```

## F. Сборка: превращение проложенных цепей в блоки (ячейка вентиля, пыль, повторители, рампы)
```ts
  // ---- blocks ----
  const sx = 2 * W - 1;
  const sz = 2 * H - 1;
  const conc = (c: string) => `minecraft:${c}_concrete`;
  const floorBlock = colors ? conc(FLOOR_COLOR) : STONE;
  const supportBlock = (lv: number) => (colors ? conc(LEVEL_COLOR[Math.min(lv, LEVEL_COLOR.length - 1)]) : STONE);
  const gateBlock = (role: McRole) => (colors ? conc(ROLE_COLOR[role]) : STONE);
  const grid = new VoxelGrid(sx, 2 * NL + 1, sz);
  for (let x = 0; x < sx; x++) for (let z = 0; z < sz; z++) grid.set(x, 0, z, floorBlock);
  const cell = (i: number, j: number, d: number): [number, number] => [2 * i + (d === 0 ? 1 : d === 2 ? -1 : 0), 2 * j + (d === 1 ? 1 : d === 3 ? -1 : 0)];
  const geo: Geo = { W, H, grid, dust: [], torches: [], sources: [], macros: [], inPorts: [], outPorts: [], repeaters: 0, critical: 0, inputs: [], outputs: [], signs: [] };
  geo.inPorts = nl.inputs.map(() => ({ j: 0 }));
  geo.outPorts = nl.outputs.map(() => ({ j: 0 }));
  const putDust = (x: number, y: number, z: number, net: number) => {
    grid.set(x, y, z, 'minecraft:redstone_wire');
    geo.dust.push({ x, y, z, net });
  };
  const portRepeater = blockString('minecraft:repeater', { facing: 'west', delay: 1, locked: false, powered: false });

  for (const col of cols) {
    for (const it of col) {
      if (it.kind === 'macro') {
        const g = childGeo[it.idx];
        const m = nl.macros[it.idx];
        geo.macros.push({ geo: g, module: nl.modules.get(m.module)!, ox: 2 * it.ni, oz: 2 * it.nj, inNets: m.inputs, outNets: m.outputs });
        // the cells between the ring and the port repeaters of the tile carry the parent's wires
        m.inputs.forEach((net, k) => {
          if (nets[net].source) putDust(2 * it.ni + 1, 1, 2 * (it.nj + g.inPorts[k].j), net);
        });
        m.outputs.forEach((net, k) => {
          if (nets[net].sinks.length) putDust(2 * (it.ni + g.W - 2) + 1, 1, 2 * (it.nj + g.outPorts[k].j), net);
        });
        continue;
      }
      const x = 2 * it.ni;
      const z = 2 * it.nj;
      const y = 2 * it.lv + 1;
      // on an upper floor everything stands on a support block of that floor's colour
      const under = (ux: number, uz: number) => {
        if (it.lv > 0) grid.set(ux, y - 1, uz, supportBlock(it.lv));
      };
      if (it.kind === 'gate') {
        const g = nl.gates[it.idx];
        under(x, z);
        grid.set(x, y, z, gateBlock(g.role));
        geo.torches.push({ x: x + 1, y, z, net: g.output });
        grid.set(x + 1, y, z, blockString('minecraft:redstone_wall_torch', { facing: 'east', lit: false }));
        if (nets[g.output].sinks.length) geo.sources.push({ x: x + 2, y, z, net: g.output });
        for (const s of gateSlots.get(it.idx)!) {
          const [cx, cz] = cell(it.ni, it.nj, s.dir);
          if (nets[s.net].source) {
            under(cx, cz);
            putDust(cx, y, cz, s.net);
          }
        }
      } else if (panel && it.kind === 'in') {
        const inp = nl.inputs[it.idx];
        const back = colors ? conc(INPUT_COLOR) : STONE;
        // wall panel: the lever is on the west face of a solid block (it powers the block and the dust beside it), the indicator lamp is right below, the sign on the block above
        grid.set(x, y, z, inp.kind === 'block' ? 'minecraft:redstone_block' : back);
        if (inp.kind !== 'block') grid.set(x, y - 1, z, blockString('minecraft:redstone_lamp', { lit: false }));
        grid.set(x, y + 1, z, back);
        const dev = inp.kind === 'lever' ? blockString('minecraft:lever', { face: 'wall', facing: 'west', powered: false }) : inp.kind === 'button' ? blockString('minecraft:stone_button', { face: 'wall', facing: 'west', powered: false }) : '';
        if (dev) grid.set(x - 1, y, z, dev);
        grid.set(x - 1, y + 1, z, blockString('minecraft:oak_wall_sign', { facing: 'west', waterlogged: false }));
        geo.signs.push({ x: x - 1, y: y + 1, z, text: inp.name });
        geo.inputs.push({ id: inp.id, name: inp.name, partId: inp.partId, kind: inp.kind, initial: inp.initial, x: x - 1, y, z, face: 'wall', facing: 'west', lamp: inp.kind === 'block' ? undefined : [x, y - 1, z], sign: [x - 1, y + 1, z] });
        if (nets[inp.net].sinks.length) {
          under(x + 1, z);
          putDust(x + 1, y, z, inp.net);
          geo.sources.push({ x: x + 1, y, z, net: inp.net });
        }
      } else if (panel && it.kind === 'out') {
        const o = nl.outputs[it.idx];
        const back = colors ? conc(OUTPUT_COLOR) : STONE;
        grid.set(x, y, z, blockString('minecraft:redstone_lamp', { lit: false }));
        grid.set(x, y + 1, z, back);
        grid.set(x - 1, y + 1, z, blockString('minecraft:oak_wall_sign', { facing: 'west', waterlogged: false }));
        geo.signs.push({ x: x - 1, y: y + 1, z, text: o.name });
        geo.outputs.push({ id: o.id, name: o.name, partId: o.partId, x, y, z, sign: [x - 1, y + 1, z] });
        if (nets[o.net].source) {
          under(x + 1, z);
          putDust(x + 1, y, z, o.net);
        }
      } else if (it.kind === 'in') {
        const inp = nl.inputs[it.idx];
        geo.inPorts[it.idx].j = it.nj;
        if (isModule) {
          grid.set(x, y, z, portRepeater);
        } else {
          const block = inp.kind === 'lever' ? blockString('minecraft:lever', { face: 'floor', facing: 'east', powered: false }) : inp.kind === 'button' ? blockString('minecraft:stone_button', { face: 'floor', facing: 'east', powered: false }) : 'minecraft:redstone_block';
          grid.set(x, y, z, block);
          // the lever stands on a lamp: it lights up while the switch is on
          grid.set(x, y - 1, z, inp.kind === 'block' ? (colors ? conc(INPUT_COLOR) : STONE) : blockString('minecraft:redstone_lamp', { lit: false }));
          // a sign with the name stands west of it
          under(x - 1, z);
          grid.set(x - 1, y, z, blockString('minecraft:oak_sign', { rotation: 4, waterlogged: false }));
          geo.signs.push({ x: x - 1, y, z, text: inp.name });
          geo.inputs.push({ id: inp.id, name: inp.name, partId: inp.partId, kind: inp.kind, initial: inp.initial, x, y, z, face: 'floor', facing: 'east', lamp: [x, y - 1, z], sign: [x - 1, y, z] });
        }
        if (nets[inp.net].sinks.length) {
          under(x + 1, z);
          putDust(x + 1, y, z, inp.net);
          if (!isModule) geo.sources.push({ x: x + 1, y, z, net: inp.net });
        }
      } else {
        const o = nl.outputs[it.idx];
        geo.outPorts[it.idx].j = it.nj;
        if (isModule) grid.set(x, y, z, portRepeater);
        else {
          grid.set(x, y, z, blockString('minecraft:redstone_lamp', { lit: false }));
          grid.set(x, y - 1, z, colors ? conc(OUTPUT_COLOR) : STONE);
          grid.set(x, y + 1, z, blockString('minecraft:oak_sign', { rotation: 4, waterlogged: false }));
          geo.signs.push({ x, y: y + 1, z, text: o.name });
          geo.outputs.push({ id: o.id, name: o.name, partId: o.partId, x, y, z });
        }
        if (nets[o.net].source) {
          under(x - 1, z);
          putDust(x - 1, y, z, o.net);
        }
      }
    }
  }

  // routed wires: the nodes first
  const putNode = (L: number, i: number, j: number, net: number) => {
    const x = 2 * i;
    const z = 2 * j;
    const y = 2 * L + 1;
    if (grid.name(x, y, z) === AIR) {
      if (L > 0) grid.set(x, y - 1, z, supportBlock(L));
      putDust(x, y, z, net);
    }
  };
  for (const n of nets) {
    if (!n.source || !n.sinks.length) continue;
    putNode(n.source.lv, n.source.i, n.source.j, n.id);
    for (const s of n.sinks) putNode(s.lv, s.i, s.j, n.id);
  }
  for (const [net, segs] of R.segs) {
    for (const s of segs) {
      putNode(s.a[0], s.a[1], s.a[2], net);
      putNode(s.b[0], s.b[1], s.b[2], net);
    }
  }

  // edge cells: orient every net as a tree from its source; plain edges become dust, or a repeater when the signal gets weak
  const repDelay = new Map<number, number>();
  const dirBetween = (a: [number, number, number], b: [number, number, number]) => {
    for (let d = 0; d < 4; d++) if (a[1] + DI[d] === b[1] && a[2] + DJ[d] === b[2]) return d;
    return -1;
  };
  const key = (s: [number, number, number]) => `${s[0]},${s[1]},${s[2]}`;
  for (const [net, segs] of R.segs) {
    const n = nets[net];
    const adj = new Map<string, { to: [number, number, number]; seg: Seg }[]>();
    const link = (a: [number, number, number], b: [number, number, number], seg: Seg) => {
      const l = adj.get(key(a)) ?? [];
      l.push({ to: b, seg });
      adj.set(key(a), l);
    };
    for (const seg of segs) {
      link(seg.a, seg.b, seg);
      link(seg.b, seg.a, seg);
    }
    const root: [number, number, number] = [n.source!.lv, n.source!.i, n.source!.j];
    const stack = [{ s: root, p: n.source!.kind === 'gate' ? 15 : 14, reps: 0 }];
    const seen = new Set([key(root)]);
    let maxReps = 0;
    while (stack.length) {
      const cur = stack.pop()!;
      for (const { to, seg } of adj.get(key(cur.s)) ?? []) {
        if (seen.has(key(to))) continue;
        seen.add(key(to));
        const d = dirBetween(cur.s, to);
        const [cx, cz] = cell(cur.s[1], cur.s[2], d);
        let p = cur.p;
        let reps = cur.reps;
        if (seg.ramp) {
          const lowL = Math.min(cur.s[0], to[0]);
          grid.set(cx, 2 * lowL + 1, cz, supportBlock(lowL + 1));
          putDust(cx, 2 * lowL + 2, cz, net);
          if (p < 4) return { error: 'a ramp was routed on a weak signal' };
          p -= 2;
        } else {
          const y = 2 * cur.s[0] + 1;
          if (cur.s[0] > 0) grid.set(cx, y - 1, cz, supportBlock(cur.s[0]));
          if (p <= 7) {
            // facing = the side the signal comes from
            grid.set(cx, y, cz, blockString('minecraft:repeater', { facing: ['west', 'north', 'east', 'south'][d], delay: 1, locked: false, powered: false }));
            p = 15;
            reps++;
            geo.repeaters++;
          } else {
            putDust(cx, y, cz, net);
            p -= 2;
          }
        }
        maxReps = Math.max(maxReps, reps);
        stack.push({ s: to, p, reps });
      }
    }
    repDelay.set(net, maxReps);
  }

  // critical path in redstone ticks: gates + repeaters (+ the two port repeaters and the inside of a tile), longest chain
  const driver = new Map<number, { gate?: number; macro?: number }>();
  nl.gates.forEach((g, i) => driver.set(g.output, { gate: i }));
  nl.macros.forEach((m, k) => m.outputs.forEach((o) => driver.set(o, { macro: k })));
  const memo = new Map<string, number>();
  const visiting = new Set<string>();
  const arrival = (net: number): number => {
    const d = driver.get(net);
    if (!d) return 0;
    const id = d.gate !== undefined ? `g${d.gate}` : `m${d.macro}`;
    if (memo.has(id)) return memo.get(id)!;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const ins = d.gate !== undefined ? nl.gates[d.gate].inputs : nl.macros[d.macro!].inputs;
    let m = 0;
    for (const i of ins) m = Math.max(m, arrival(i) + (repDelay.get(i) ?? 0));
    visiting.delete(id);
    visiting.delete(id);
    const v = m + (d.gate !== undefined ? 1 : 2 + childGeo[d.macro!].critical);
    memo.set(id, v);
    return v;
  };
  for (const o of nl.outputs) geo.critical = Math.max(geo.critical, arrival(o.net) + (repDelay.get(o.net) ?? 0));
  return geo;
}
```
