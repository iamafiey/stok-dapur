import { useEffect, useRef, useState } from 'react';
import { GoodMark, Icon, InstallHint, Sheet } from './ui.jsx';
import { WeekStrip, useDayLabel } from './plan.jsx';
import { Cover, EmptyArt, FoodTile, Blob } from './Art.jsx';
import { useLang } from './lang.jsx';
import { DOW, GROUP_ORDER, SEED_TEXT, keyFromName } from './i18n.js';
import {
  activeBatches, agoLabel, BUCKETS, cookableNow, cookedLabel, countInStock, dayMap, daysLeft, fmtDate, fmtMonthYear,
  isOnToBuy, lastCooked, sourceLine, needToBuy, planFor, recipeBucket, leftLabel, leftTone, libraryView, mainKeys, monthGrid, oneShort, recipeMatch, toBuyList,
  useFirst, wasteSummary, basketList, inBasket,
} from './logic.js';

/* ======================= My Stock ======================= */

// Show the first few main ingredients, then "+N more", so a long list never swamps a card.
function mainsLine(list, name, t, max = 3) {
  const names = list.map(name);
  if (names.length <= max) return names.join(', ');
  return `${names.slice(0, max).join(', ')} ${t('rc.more', { n: names.length - max })}`;
}

// Same food bought twice becomes one tile: soonest date shown, "×2" in the corner.
function StockTile({ stack, today, onOpen, onOpenStack }) {
  const { t, name, lang } = useLang();
  const batch = stack[0];
  const n = daysLeft(batch.expiresOn, today);
  const many = stack.length > 1;
  const label = many
    ? t('stack.aria', { name: `${name(batch)}${batch.frozen ? `, ${t('stock.frozen')}` : ''}`, n: stack.length, left: leftLabel(n, lang) })
    : `${name(batch)}${batch.frozen ? `, ${t('stock.frozen')}` : ''}, ${leftLabel(n, lang)}`;
  return (
    <button className="stile" onClick={() => (many ? onOpenStack(stack.map((b) => b.id)) : onOpen(batch.id))} aria-label={label}>
      {many && <span className="stack-n" aria-hidden="true">×{stack.length}</span>}
      <FoodTile entry={batch} size={64} />
      <span className="sname">{name(batch)}</span>
      {batch.frozen && (
        <span className="frozen-tag">
          <Icon name="snow" size={13} stroke={2.5} /> {t('stock.frozen')}
        </span>
      )}
      <span className={`chip sm ${leftTone(n)}`}>{leftLabel(n, lang)}</span>
    </button>
  );
}

function stacksOf(list) {
  const map = new Map();
  for (const b of list) {
    const id = `${b.itemId || b.key || b.name.trim().toLowerCase()}|${b.frozen ? 'frozen' : 'fresh'}`;
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(b);
  }
  return [...map.values()];
}

// Every group starts open; tap a heading to fold it.
function StockGroups({ stock, today, onOpen, onOpenStack }) {
  const { t } = useLang();
  const [open, setOpen] = useState({});
  const groups = GROUP_ORDER.map((g) => [g, stock.filter((b) => (GROUP_ORDER.includes(b.group) ? b.group : 'lain') === g)]).filter(([, l]) => l.length);
  return (
    <>
      <JumpBar prefix="stk-" sections={groups.map(([g, list]) => ({ id: g, label: t(`group.${g}`), n: list.length }))} />
      {groups.map(([g, list]) => {
        const isOpen = open[g] !== false;
        return (
          <section key={g} id={`stk-${g}`} className="sgroup jump-target">
            <button className="sgroup-head" aria-expanded={isOpen} onClick={() => setOpen((o) => ({ ...o, [g]: !isOpen }))}>
              <span>{t(`group.${g}`)} <span className="count">{list.length}</span></span>
              <Icon name={isOpen ? 'up' : 'down'} size={20} />
            </button>
            {isOpen && (
              <div className="sgrid">
                {stacksOf(list).map((st) => (
                  <StockTile key={st[0].id} stack={st} today={today} onOpen={onOpen} onOpenStack={onOpenStack} />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

export function StokScreen({ state, today, onOpenBatch, onOpenStack, onOpenRecipe, onOpenDay, onAddToBuy, onUsed, onBinned, goSenarai, goResipi, onClearSample }) {
  const { t, name, lang, rv } = useLang();
  const stock = activeBatches(state);
  const urgent = useFirst(state, today);
  const cookAll = cookableNow(state, today, 50);
  const cook = cookAll.slice(0, 2);
  const short = oneShort(state, 2);
  const todays = planFor(state, today);
  const hasSample = state.batches.some((b) => b.sample);

  return (
    <>
      <h1 className="title">{t('stock.title')}</h1>
      {!stock.some((b) => !b.sample) && <p className="sub">{t('stock.sub')}</p>}
      <InstallHint />

      {stock.length === 0 ? (
        <div className="empty">
          <EmptyArt keys={['lobak-merah', 'bayam', 'telur']} />
          <p>{t('stock.empty.title')}</p>
          <p className="sub" style={{ marginTop: 6 }}>{t('stock.empty.sub')}</p>
          <div className="stack" style={{ marginTop: 22 }}>
            <button className="btn primary block" onClick={goSenarai}>{t('stock.empty.go')}</button>
          </div>
        </div>
      ) : (
        <>
          {urgent.length > 0 ? (
            <section className="hero" aria-label={t('stock.hero.title')}>
              <p className="kicker">{fmtDate(today, lang)}</p>
              <h2>{t('stock.hero.title')}</h2>
              <p>{t('stock.hero.count', { n: urgent.length })}</p>
              <div className="plate">
                {urgent.slice(0, 4).map((b) => (
                  // One row per batch, so Used / Threw away act on exactly this one.
                  <div key={b.id} className="hero-row">
                    <button className="hero-btn" onClick={() => onOpenBatch(b.id)}>
                      <FoodTile entry={b} size={34} />
                      <span className="hero-txt">
                        <b>{name(b)}</b>
                        <span className="when">{leftLabel(daysLeft(b.expiresOn, today), lang)}</span>
                      </span>
                    </button>
                    <button className="hero-act" aria-label={t('use.used', { name: name(b) })} title={t('use.used', { name: name(b) })} onClick={() => onUsed(b)}>
                      <Icon name="check" size={20} stroke={2.5} />
                    </button>
                    <button className="hero-act" aria-label={t('use.binned', { name: name(b) })} title={t('use.binned', { name: name(b) })} onClick={() => onBinned(b)}>
                      <Icon name="bin" size={20} />
                    </button>
                  </div>
                ))}
                {urgent.length > 4 && (
                  <p style={{ fontSize: 14, margin: '6px 0 4px' }}>{t('stock.hero.more', { n: urgent.length - 4 })}</p>
                )}
              </div>
            </section>
          ) : (
            <p className="calm-line">
              <b>{t('stock.none.title')}</b>
              <span className="small">{t('stock.none.sub')}</span>
            </p>
          )}

          {todays.length > 0 && (
            <>
              {todays.map((raw) => {
                const r = rv(raw);
                return (
                  // Feature card: cover across the top, a cream card over its bottom third.
                  <button key={r.id} className="feature" onClick={() => onOpenRecipe(r.id)}>
                    <Cover recipe={r} className="feature-cover" />
                    <span className="feature-card">
                      <span className="feature-label">{t('plan.today')}</span>
                      <span className="feature-title">{r.title}</span>
                    </span>
                  </button>
                );
              })}
            </>
          )}

          {cook.length > 0 && (
            <>
              <div className="h2-row">
                <h2 className="h2">{t('stock.cook')}</h2>
                {cookAll.length > cook.length && (
                  <button className="see-all" onClick={goResipi}>{t('stock.cook.all', { n: cookAll.length })}</button>
                )}
              </div>
              <div className="list">
                {cook.map(({ recipe: raw }) => (
                  <RecipeCard key={raw.id} row={{ recipe: raw, match: recipeMatch(raw, state), bucket: 'ready' }} state={state} today={today} onOpen={onOpenRecipe} onAddToBuy={onAddToBuy} />
                ))}
              </div>
            </>
          )}

          {short.length > 0 && (
            <>
              <h2 className="h2">{t('stock.short')}</h2>
              <div className="list">
                {short.map((row) => (
                  <RecipeCard key={row.recipe.id} row={{ ...row, bucket: 'missing1' }} state={state} today={today} onOpen={onOpenRecipe} onAddToBuy={onAddToBuy} />
                ))}
              </div>
            </>
          )}

          <h2 className="h2">{t('stock.all')}</h2>
          <StockGroups stock={stock} today={today} onOpen={onOpenBatch} onOpenStack={onOpenStack} />
          {hasSample && (
            <p style={{ textAlign: 'center', marginTop: 16 }}>
              <button className="link-btn" onClick={onClearSample}>{t('stock.clearSample')}</button>
            </p>
          )}
        </>
      )}
    </>
  );
}

/* ======================= Usual List ======================= */

// Sticky row of category chips. Tap one to jump; the one you're in lights up as you scroll.
function JumpBar({ sections, prefix = 'sec-' }) {
  const { t } = useLang();
  const [active, setActive] = useState(sections[0] && sections[0].id);
  const barRef = useRef(null);
  const lock = useRef(0);
  const key = sections.map((x) => x.id).join('|');
  useEffect(() => {
    const els = sections.map((x) => document.getElementById(`${prefix}${x.id}`)).filter(Boolean);
    if (!els.length || typeof IntersectionObserver === 'undefined') return undefined;
    // Remember every section's state, then light the topmost one in the band below the bar.
    const seen = new Map();
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => seen.set(e.target, e.isIntersecting));
        if (Date.now() < lock.current) return;
        const top = els.find((el) => seen.get(el));
        if (top) setActive(top.id.slice(prefix.length));
      },
      { rootMargin: '-80px 0px -55% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // keep the lit chip visible inside the row. Scroll the row only: scrollIntoView also scrolled
  // the whole page down to the row when the screen opened.
  useEffect(() => {
    const bar = barRef.current;
    const chip = bar && bar.querySelector('[aria-current="true"]');
    if (!chip) return;
    const l = chip.offsetLeft - 20; // row padding
    const r = chip.offsetLeft + chip.offsetWidth + 20;
    if (l < bar.scrollLeft) bar.scrollLeft = l;
    else if (r > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = r - bar.clientWidth;
  }, [active]);
  if (sections.length < 2) return null;
  const jump = (id) => {
    const el = document.getElementById(`${prefix}${id}`);
    if (!el) return;
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    lock.current = Date.now() + 900; // don't let the smooth scroll flicker the highlight
    el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    setActive(id);
  };
  return (
    <nav className="jumpbar" aria-label={t('list.jumpAria')} ref={barRef}>
      {sections.map((x) => (
        <button key={x.id} className={`jchip ${x.hot ? 'hot' : ''} ${active === x.id ? 'on' : ''}`} aria-current={active === x.id ? 'true' : undefined} onClick={() => jump(x.id)}>
          {x.label} <span className="n">{x.n}</span>
        </button>
      ))}
    </nav>
  );
}

// Shop: what to buy, by category in shop order. Ticking puts a thing in the basket;
// Done shopping puts the whole basket into stock at once.
export function ShopScreen({ state, today, onToggle, onEditItem, onRemoveItem, onRemoveBuy, onDone }) {
  const { t, name, lang, rv } = useLang();
  const day = useDayLabel(today);
  const planLabels = (uses) => uses.map((u) => t('plan.forDay', { day: day.short(u.iso), title: rv(u.recipe).title }));
  const [usualOpen, setUsualOpen] = useState(false);
  const [trimming, setTrimming] = useState(false); // Edit list: each usual row gets a remove button
  const [said, setSaid] = useState(''); // for screen readers: the row just moved
  const need = needToBuy(state, today);
  const basket = basketList(state);
  const out = (id) => !inBasket(state, id);
  const neverBought = !state.batches.some((b) => b.itemId && !b.sample); // new here: nothing bought yet
  const toggle = (entry, label) => {
    setSaid(t(inBasket(state, entry.id) ? 'shop.removed' : 'shop.added', { name: label }));
    onToggle(entry);
  };
  const statusOf = (x) =>
    x.reason === 'out' ? t('need.out') : x.reason === 'plan' ? t('need.plan') : t('list.inStock', { n: countInStock(state, x.item.id) });

  // One row shape for usual items and extras alike.
  const row = ({ id, entry, label, tile, status, forLine, wanted, edit, remove, removeLabel }) => (
    <div key={id} className={`card tickrow ${wanted ? 'wanted' : ''}`}>
      <button className="tick" aria-label={t('list.bought', { name: label })} onClick={() => toggle(entry, label)}>
        <Icon name="check" size={26} stroke={3} />
      </button>
      <FoodTile entry={tile} size={40} />
      <span className="body">
        <span className="name">{label}</span>
        {status && <span className="count">{status}</span>}
        {forLine && <span className="count for">{forLine}</span>}
      </span>
      {edit && (
        <button className="edit-btn" aria-label={t('list.edit', { name: label })} onClick={edit}>
          <Icon name="pencil" size={20} />
        </button>
      )}
      {remove && (
        <button className="edit-btn" aria-label={removeLabel || t('buy.remove', { name: label })} title={t('buy.removeTip')} onClick={remove}>
          <Icon name="x" size={20} />
        </button>
      )}
    </div>
  );
  const itemRow = (item, status, forTitles = [], wanted = false, trim = false) =>
    row({
      id: item.id,
      entry: { id: item.id, itemId: item.id },
      label: name(item),
      tile: item,
      status: `${status}${item.hasExpiry ? ` · ${t('list.needsDate')}` : ''}`,
      forLine: forTitles.length ? t('buy.for', { title: forTitles.join(', ') }) : '',
      wanted,
      edit: trim ? null : () => onEditItem(item.id),
      remove: trim ? () => onRemoveItem(item) : null,
      removeLabel: t('shop.removeUsual', { name: name(item) }),
    });

  // Need to buy, grouped by category in shop order.
  const needRows = [
    ...need.items.filter((x) => out(x.item.id)).map((x) => ({
      group: x.item.group,
      el: itemRow(x.item, statusOf(x), [...x.forTitles, ...planLabels(x.planned)], true),
    })),
    ...need.extras.filter((e) => out(e.id)).map((e) => ({
      group: e.group,
      el: row({
        id: e.id,
        entry: { id: e.id, name: name(e), note: t('buy.note', { titles: e.recipeTitle }) },
        label: name(e),
        tile: e,
        forLine: t('buy.for', { title: e.recipeTitle }),
        wanted: true,
        remove: () => onRemoveBuy(e),
      }),
    })),
    ...need.planExtras.filter((e) => out(e.id)).map((e) => ({
      group: e.group,
      el: row({
        id: e.id,
        entry: { id: e.id, name: name(e), note: t('buy.note', { titles: planLabels(e.planned).join(', ') }) },
        label: name(e),
        tile: e,
        forLine: t('buy.for', { title: planLabels(e.planned).join(', ') }),
        wanted: true,
      }),
    })),
  ];
  const groupKey = (g) => (GROUP_ORDER.includes(g) ? g : 'lain');
  const needGroups = GROUP_ORDER.map((g) => [g, needRows.filter((r) => groupKey(r.group) === g)]).filter(([, l]) => l.length);
  const soon = need.soon.filter((x) => out(x.item.id));
  const shownIds = new Set([...need.items, ...need.soon].map((x) => x.item.id));
  const usual = state.items.filter((i) => !shownIds.has(i.id) && out(i.id));
  const usualGroups = GROUP_ORDER.map((g) => [g, usual.filter((i) => groupKey(i.group) === g)]).filter(([, l]) => l.length);

  // What's in the basket: struck through, tap the tick to take it back out.
  const basketRow = (e) => {
    const item = e.itemId && state.items.find((i) => i.id === e.itemId);
    if (e.itemId && !item) return null;
    const label = item ? name(item) : e.name;
    return (
      <div key={e.id} className="card tickrow in-basket">
        <button className="tick on" aria-label={t('shop.out', { name: label })} onClick={() => toggle(e, label)}>
          <Icon name="check" size={26} stroke={3} />
        </button>
        <FoodTile entry={item || { name: e.name, key: keyFromName(e.name), group: 'lain' }} size={40} />
        <span className="body">
          <span className="name">{label}</span>
        </span>
      </div>
    );
  };

  return (
    <>
      <h1 className="title">{t('list.title')}</h1>
      {/* Starter items are there from day one, so "learned" means you've ticked something. */}
      {neverBought && <p className="sub">{t('list.sub')}</p>}
      <p className="sr-only" role="status">{said}</p>

      <JumpBar
        sections={[
          ...needGroups.map(([g, l]) => ({ id: `need-${g}`, label: t(`group.${g}`), n: l.length, hot: true })),
          ...(soon.length ? [{ id: 'soon', label: t('need.soon'), n: soon.length }] : []),
          ...(usual.length ? [{ id: 'usual', label: t('shop.usual'), n: usual.length }] : []),
          ...(basket.length ? [{ id: 'basket', label: t('shop.basket'), n: basket.length }] : []),
        ]}
      />

      {needRows.length > 0 ? (
        <section aria-label={t('need.title')}>
          <h2 className="group-title need-title">
            {t('need.title')} <small>{needRows.length}</small>
          </h2>
          {needGroups.map(([g, list]) => (
            <div key={g} id={`sec-need-${g}`} className="jump-target shop-cat">
              <h3>{t(`group.${g}`)}</h3>
              <div className="list">{list.map((r) => r.el)}</div>
            </div>
          ))}
        </section>
      ) : (
        <div className="empty">
          <EmptyArt keys={['epal', 'roti', 'susu-segar']} />
          <p>{t(neverBought ? 'shop.emptyNew' : 'shop.empty')}</p>
        </div>
      )}

      {soon.length > 0 && (
        <section id="sec-soon" className="jump-target" aria-label={t('need.soon')}>
          <h2 className="group-title">
            {t('need.soon')} <small>{soon.length}</small>
          </h2>
          <div className="list">
            {soon.map((x) => itemRow(x.item, `${t('list.inStock', { n: countInStock(state, x.item.id) })} · ${leftLabel(x.left, lang)}`))}
          </div>
        </section>
      )}

      {state.items.length === 0 && (
        <div className="card" style={{ marginTop: 24 }}>
          <b>{t('list.empty.title')}</b>
          <p className="small" style={{ margin: '4px 0 0' }}>{t('list.empty.sub')}</p>
        </div>
      )}

      {usual.length > 0 && (
        <section id="sec-usual" className="jump-target" aria-label={t('shop.usual')}>
          <button className="sgroup-head" aria-expanded={usualOpen} onClick={() => setUsualOpen((o) => !o)}>
            <span>
              {t('shop.usual')} <span className="count">{usual.length}</span>
            </span>
            <Icon name={usualOpen ? 'up' : 'down'} size={20} />
          </button>
          {usualOpen && (
            <div className="usual-tools">
              <span className="small">{trimming ? t('shop.trimHint') : ''}</span>
              <button className="btn small-btn" aria-pressed={trimming} onClick={() => setTrimming((x) => !x)}>
                {trimming ? t('shop.trimDone') : t('shop.trim')}
              </button>
            </div>
          )}
          {usualOpen &&
            usualGroups.map(([g, list]) => (
              <div key={g} className="shop-cat">
                <h3>{t(`group.${g}`)}</h3>
                <div className="list">
                  {list.map((item) => {
                    const n = countInStock(state, item.id);
                    return itemRow(item, n > 0 ? t('list.inStock', { n }) : t('list.none'), [], false, trimming);
                  })}
                </div>
              </div>
            ))}
        </section>
      )}

      {basket.length > 0 && (
        <>
          <section id="sec-basket" className="jump-target" aria-label={t('shop.basket')}>
            <h2 className="group-title">
              {t('shop.basket')} <small>{basket.length}</small>
            </h2>
            <div className="list">{basket.map(basketRow)}</div>
          </section>
          <div className="done-space" aria-hidden="true" />
          <div className="done-bar">
            <button className="btn primary block" onClick={onDone}>
              <Icon name="check" size={20} stroke={2.5} /> {t('shop.done', { n: basket.length })}
            </button>
          </div>
        </>
      )}
    </>
  );
}

// One recipe in a list: title, a status dot and a single line that helps you decide.
export function RecipeCard({ row, state, today, onOpen, onAddToBuy }) {
  const { t, name, rv, lang } = useLang();
  const r = rv(row.recipe);
  const m = row.match;
  const total = m.mainsHave.length + m.mainsMissing.length;
  const good = r.status === 'good';
  const parts = [];
  if (row.bucket === 'details') parts.push(t('rc.addDetails'));
  else if (row.bucket === 'ready') parts.push(t('rc.allInStock'));
  else if (m.mainsHave.length === 0) parts.push(t('rc.needOnly', { list: mainsLine(m.mainsMissing, name, t, 2) }));
  else {
    parts.push(t('rc.haveSome', { have: m.mainsHave.length, n: total }));
    parts.push(t('rc.need', { list: mainsLine(m.mainsMissing, name, t, 2) }));
  }
  const lc = lastCooked(r);
  if (lc) parts.push(cookedLabel(lc, today, lang));
  const missing = row.bucket === 'missing1' ? m.mainsMissing[0] : null;
  const onList = missing && isOnToBuy(state, missing, r.id);
  return (
    <div className={`card rc2 b-${row.bucket}`}>
      <button className="rc2-main" onClick={() => onOpen(r.id)}>
        <Cover recipe={r} className="thumb" />
        <span className="rc2-text">
          <span className="t">
            {r.title}
            {good && <GoodMark />}
          </span>
          <span className="s">{parts.join(' · ')}</span>
        </span>
      </button>
      {missing && (
        <button
          className={`buy-btn ${onList ? 'on' : ''}`}
          disabled={onList}
          aria-label={onList ? t('buy.on', { name: name(missing) }) : t('buy.add', { name: name(missing) })}
          onClick={() => onAddToBuy(missing, row.recipe)}
        >
          <Icon name={onList ? 'check' : 'plus'} size={16} stroke={2.5} />
          {onList ? t('buy.onShort') : t('buy.addShort')}
        </button>
      )}
    </div>
  );
}

// Grid card: cover with time, status and what's needed on it; title and source below.
function RecipeTile({ row, state, onOpen, onAddToBuy }) {
  const { t, name, rv } = useLang();
  const r = rv(row.recipe);
  const m = row.match;
  const good = r.status === 'good';
  const badge = row.bucket === 'details' ? t('rc.g.details') : t('rc.needOnly', { list: mainsLine(m.mainsMissing, name, t, 1) });
  const src = sourceLine(r.link);
  const missing = row.bucket === 'missing1' ? m.mainsMissing[0] : null;
  const onList = missing && isOnToBuy(state, missing, r.id);
  return (
    <div className={`rtile b-${row.bucket}`}>
      <button className="rtile-main" onClick={() => onOpen(r.id)}>
        <span className="rtile-cover">
          <Cover recipe={r} />
          {r.minutes ? <span className="cpill time">{t('rc.min', { n: r.minutes })}</span> : null}
          {good && <GoodMark />}
          {/* "Ready now" already says it in the heading */}
          {row.bucket !== 'ready' && <span className="cpill badge">{badge}</span>}
        </span>
        <span className="t">{r.title}</span>
        {src && <span className="s">{src}</span>}
      </button>
      {missing && (
        <button
          className={`buy-btn ${onList ? 'on' : ''}`}
          disabled={onList}
          aria-label={onList ? t('buy.on', { name: name(missing) }) : t('buy.add', { name: name(missing) })}
          onClick={() => onAddToBuy(missing, row.recipe)}
        >
          <Icon name={onList ? 'check' : 'plus'} size={16} stroke={2.5} />
          {onList ? t('buy.onShort') : t('buy.addShort')}
        </button>
      )}
    </div>
  );
}

const VIEW_KEY = 'dapur-stok-recipe-view';
function useRecipeView() {
  const [view, setView] = useState(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const pick = (v) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* the choice just won't be remembered */
    }
  };
  return [view, pick];
}

export function ResipiScreen({ state, today, onOpen, onNew, onAddToBuy, onOpenDay }) {
  const { t, name } = useLang();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState(null);
  const [mains, setMains] = useState([]);
  const [quick, setQuick] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [view, setView] = useRecipeView();
  const chips = mainKeys(state, 16);
  const { groups, total } = libraryView(state, { query, status, mains, quick });
  const active = (status ? 1 : 0) + mains.length + (quick ? 1 : 0);
  const clearAll = () => {
    setQuery('');
    setStatus(null);
    setMains([]);
    setQuick(false);
  };
  const chipName = (id) => {
    const c = chips.find((x) => x.id === id);
    return c ? name(c.entry) : id;
  };
  return (
    <>
      <h1 className="title">{t('rc.title')}</h1>
      {/* Starter recipes don't count: only ones you added or edited. */}
      {state.recipes.filter((r) => !SEED_TEXT[r.id] || r.edited).length < 3 && <p className="sub">{t('rc.sub')}</p>}

      {state.recipes.length > 0 && <WeekStrip state={state} today={today} onOpenDay={onOpenDay} />}

      {state.recipes.length > 0 && (
        <>
          <div className="search-row">
          <div className="search">
            <Icon name="search" size={20} />
            <input
              className="search-in"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('rc.searchPh')}
              aria-label={t('rc.searchAria')}
            />
            {query && (
              <button className="search-x" aria-label={t('rc.clearSearch')} onClick={() => setQuery('')}>
                <Icon name="x" size={18} />
              </button>
            )}
            <button
              className={`filter-btn ${active ? 'on' : ''}`}
              aria-label={active ? t('rc.filterCount', { n: active }) : t('rc.filter')}
              aria-haspopup="dialog"
              onClick={() => setFilterOpen(true)}
            >
              <Icon name="filter" size={20} />
              {active > 0 && <span className="badge">{active}</span>}
            </button>
          </div>
          <div className="view-toggle" role="group" aria-label={t('rc.viewAria')}>
            {[['grid', 'grid', 'rc.grid'], ['list', 'rows', 'rc.listView']].map(([v, icon, key]) => (
              <button key={v} aria-pressed={view === v} aria-label={t(key)} onClick={() => setView(v)}>
                <Icon name={icon} size={20} />
              </button>
            ))}
          </div>
          </div>
          {active > 0 && (
            <div className="active-chips">
              {quick && (
                <button className="achip" aria-label={t('rc.removeFilter', { name: t('rc.fQuick') })} onClick={() => setQuick(false)}>
                  {t('rc.fQuick')} <Icon name="x" size={14} stroke={2.5} />
                </button>
              )}
              {status && (
                <button className="achip" aria-label={t('rc.removeFilter', { name: status === 'good' ? t('rc.fGood') : t('rc.fUntried') })} onClick={() => setStatus(null)}>
                  {status === 'good' ? t('rc.fGood') : t('rc.fUntried')} <Icon name="x" size={14} stroke={2.5} />
                </button>
              )}
              {mains.map((id) => (
                <button key={id} className="achip" aria-label={t('rc.removeFilter', { name: chipName(id) })} onClick={() => setMains((l) => l.filter((x) => x !== id))}>
                  {chipName(id)} <Icon name="x" size={14} stroke={2.5} />
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {state.recipes.length === 0 ? (
        <div className="empty">
          <EmptyArt keys={['cili', 'ayam', 'bawang-putih']} />
          <p>{t('rc.emptyTitle')}</p>
          <p className="sub" style={{ marginTop: 6 }}>{t('rc.emptyOther')}</p>
          <div className="stack" style={{ marginTop: 22 }}>
            <button className="btn primary block" onClick={onNew}>{t('rc.new')}</button>
          </div>
        </div>
      ) : total === 0 ? (
        <div className="card" style={{ marginTop: 16 }}>
          <b>{t('rc.noMatch')}</b>
          <p className="small" style={{ margin: '4px 0 8px' }}>{t('rc.noMatchSub')}</p>
          <button className="link-btn" onClick={clearAll}>{t('rc.clearAll')}</button>
        </div>
      ) : (
        <>
          {query || active ? <p className="small rc-count" role="status">{t('rc.count', { n: total })}</p> : null}
          {BUCKETS.filter((b) => groups[b].length).map((b) => (
            <section key={b} aria-label={t(`rc.g.${b}`)}>
              <h2 className="group-title">
                {t(`rc.g.${b}`)} <small>{groups[b].length}</small>
              </h2>
              {b === 'details' && <p className="small" style={{ margin: '-4px 0 8px' }}>{t('rc.g.details.sub')}</p>}
              {view === 'grid' ? (
                <div className="rgrid">
                  {groups[b].map((row) => (
                    <RecipeTile key={row.recipe.id} row={row} state={state} onOpen={onOpen} onAddToBuy={onAddToBuy} />
                  ))}
                </div>
              ) : (
                <div className="list">
                  {groups[b].map((row) => (
                    <RecipeCard key={row.recipe.id} row={row} state={state} today={today} onOpen={onOpen} onAddToBuy={onAddToBuy} />
                  ))}
                </div>
              )}
            </section>
          ))}
        </>
      )}

      {filterOpen && (
        <FilterSheet
          state={state}
          chips={chips}
          status={status}
          mains={mains}
          quick={quick}
          onApply={(st, mn, qk) => {
            setStatus(st);
            setMains(mn);
            setQuick(qk);
            setFilterOpen(false);
          }}
          onClose={() => setFilterOpen(false)}
        />
      )}
    </>
  );
}

// Filters live in their own sheet so the list starts higher. Changes apply when you tap Show.
function FilterSheet({ state, chips, status, mains, quick, onApply, onClose }) {
  const { t, name } = useLang();
  const [st, setSt] = useState(status);
  const [mn, setMn] = useState(mains);
  const [qk, setQk] = useState(quick);
  const n = libraryView(state, { status: st, mains: mn, quick: qk }).total;
  const toggle = (id) => setMn((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  return (
    <Sheet title={t('rc.filterTitle')} onClose={onClose}>
      <h2 className="sheet-title">{t('rc.filterTitle')}</h2>
      <div className="sec">
        <h3>{t('rc.fStatus')}</h3>
        <div className="chips" role="group" aria-label={t('rc.fStatus')}>
          {['good', 'untried'].map((id) => (
            <button key={id} className={`fchip ${st === id ? 'on' : ''}`} aria-pressed={st === id} onClick={() => setSt(st === id ? null : id)}>
              {st === id && <Icon name="check" size={16} stroke={2.5} />} {id === 'good' ? t('rc.fGood') : t('rc.fUntried')}
            </button>
          ))}
        </div>
      </div>
      <div className="sec">
        <h3>{t('rc.fTime')}</h3>
        <div className="chips">
          <button className={`fchip ${qk ? 'on' : ''}`} aria-pressed={qk} onClick={() => setQk(!qk)}>
            {qk && <Icon name="check" size={16} stroke={2.5} />} {t('rc.fQuick')}
          </button>
        </div>
      </div>
      {chips.length > 0 && (
        <div className="sec">
          <h3>{t('rc.fMains')}</h3>
          <div className="chips" role="group" aria-label={t('rc.fMains')}>
            {chips.map((c) => (
              <button key={c.id} className={`fchip pic ${mn.includes(c.id) ? 'on' : ''}`} aria-pressed={mn.includes(c.id)} onClick={() => toggle(c.id)}>
                <FoodTile entry={c.entry} size={24} />
                {name(c.entry)}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="sheet-foot">
        <button className="btn" onClick={() => { setSt(null); setMn([]); setQk(false); }} disabled={!st && !mn.length && !qk}>
          {t('rc.fClear')}
        </button>
        <button className="btn primary" onClick={() => onApply(st, mn, qk)}>
          {t('rc.fShow', { n })}
        </button>
      </div>
    </Sheet>
  );
}

/* ======================= Calendar ======================= */

export function KalendarScreen({ state, today, onOpenBatch }) {
  const { t, name, lang } = useLang();
  const now = today.split('-').map(Number);
  const [ym, setYm] = useState({ y: now[0], m: now[1] - 1 });
  const [sel, setSel] = useState(today);

  const move = (d) =>
    setYm(({ y, m }) => {
      const total = y * 12 + m + d;
      return { y: Math.floor(total / 12), m: total % 12 };
    });

  const cells = monthGrid(ym.y, ym.m);
  const map = dayMap(state, ym.y, ym.m);
  const w = wasteSummary(state, ym.y, ym.m);
  const info = map[sel];
  const monthLabel = fmtMonthYear(ym.y, ym.m, lang);
  const anyClosed = w.used + w.binned + w.auto > 0;

  return (
    <>
      <h1 className="title">
        {t('cal.title')}
        <span className="soft">{monthLabel}</span>
      </h1>
      <div className="cal-head">
        <button className="nav-round" aria-label={t('cal.prev')} onClick={() => move(-1)}>
          <Icon name="left" />
        </button>
        <span className="sr-only" aria-live="polite">{monthLabel}</span>
        <button className="nav-round" aria-label={t('cal.next')} onClick={() => move(1)}>
          <Icon name="right" />
        </button>
      </div>

      <div className="grid" role="group" aria-label={monthLabel}>
        {DOW[lang].map((d) => (
          <div key={d} className="dow" aria-hidden="true">{d}</div>
        ))}
        {cells.map((iso, i) => {
          if (!iso) return <div key={`b${i}`} />;
          const e = map[iso];
          const bought = e && e.bought.length > 0;
          const expiring = e && e.expiring.length > 0;
          const day = Number(iso.slice(8));
          const parts = [`${day} ${monthLabel}`];
          if (bought) parts.push(t('cal.ariaBought'));
          if (expiring) parts.push(t('cal.ariaExpires'));
          return (
            <button
              key={iso}
              className={`day ${iso === today ? 'today' : ''} ${iso === sel ? 'sel' : ''} ${bought ? 'has-blob' : ''}`}
              aria-label={parts.join(', ')}
              aria-pressed={iso === sel}
              onClick={() => setSel(iso)}
            >
              {bought && <Blob className="blob" />}
              <span className="num">{day}</span>
              {expiring && <span className="dot" />}
            </button>
          );
        })}
      </div>
      <div className="legend">
        <span><i style={{ background: 'var(--yellow)' }} />{t('cal.legendBuy')}</span>
        <span><i style={{ background: 'var(--tomato)' }} />{t('cal.legendExpire')}</span>
      </div>

      <h2 className="h2">{fmtDate(sel, lang)}</h2>
      {!info || (info.bought.length === 0 && info.expiring.length === 0) ? (
        <p className="small" style={{ marginTop: -4 }}>{t('cal.nothing')}</p>
      ) : (
        <div className="list">
          {info.bought.length > 0 && (
            <div className="card">
              <b>{t('cal.bought')}</b>
              <p className="small" style={{ margin: '4px 0 0' }}>{info.bought.map(name).join(', ')}</p>
            </div>
          )}
          {info.expiring.map((b) => (
            <button key={b.id} className="card item" onClick={() => onOpenBatch(b.id)}>
              <FoodTile entry={b} size={44} />
              <span className="meta">
                <span className="name">{name(b)}</span>
                <span className="note">{t('cal.expires', { date: fmtDate(b.expiresOn, lang) })}</span>
              </span>
              <span className={`chip ${leftTone(daysLeft(b.expiresOn, today))}`}>{leftLabel(daysLeft(b.expiresOn, today), lang)}</span>
            </button>
          ))}
        </div>
      )}

      <h2 className="h2">{t('cal.month')}</h2>
      {!anyClosed ? (
        <p className="small" style={{ marginTop: -4 }}>{t('cal.monthEmpty')}</p>
      ) : (
        <>
          <div className="stat-row">
            <div className="stat"><b>{w.used}</b><span>{t('cal.used')}</span></div>
            <div className={`stat ${w.binned ? 'bad' : ''}`}><b>{w.binned}</b><span>{t('cal.binned')}</span></div>
            <div className="stat"><b>{w.auto}</b><span>{t('cal.auto')}</span></div>
          </div>
          {w.binnedNames.length > 0 && (
            <p className="small" style={{ marginTop: 10 }}>
              {t('cal.binnedList', { list: w.binnedNames.map((x) => (x.n > 1 ? `${name(x)} ×${x.n}` : name(x))).join(', ') })}
            </p>
          )}
          {w.auto > 0 && <p className="hint">{t('cal.autoHint')}</p>}
        </>
      )}
    </>
  );
}
