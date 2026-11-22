import { useState } from 'react';
import { GoodMark, Icon, Sheet } from './ui.jsx';
import { useLang } from './lang.jsx';
import { Cover } from './Art.jsx';
import { DOW } from './i18n.js';
import { addDays, fmtDate, planDays, planFor, planSuggestions, weekdayIndex } from './logic.js';

// "Today", "Tomorrow", or "Wed 25 Nov".
export function useDayLabel(today) {
  const { t, lang } = useLang();
  const short = (iso) => {
    const d = DOW[lang][weekdayIndex(iso)];
    return d.charAt(0) + d.slice(1).toLowerCase();
  };
  const long = (iso) => {
    if (iso === today) return t('plan.today');
    if (iso === addDays(today, 1)) return t('plan.tomorrow');
    return `${short(iso)} ${fmtDate(iso, lang)}`;
  };
  return { short: (iso) => (iso === today ? t('plan.today') : short(iso)), long };
}

// The week as a row of day cards. Tap one to plan it.
// Past days are pruned from the plan, so "has planned before" is remembered separately.
const PLANNED_KEY = 'dapur-stok-has-planned';
export function markPlanned() {
  try {
    localStorage.setItem(PLANNED_KEY, '1');
  } catch {
    /* the hint just shows again */
  }
}
function hasPlanned(state) {
  if (Object.values(state.plan || {}).some((l) => l.length)) return true;
  try {
    return localStorage.getItem(PLANNED_KEY) === '1';
  } catch {
    return false;
  }
}

export function WeekStrip({ state, today, onOpenDay }) {
  const { t, rv } = useLang();
  const day = useDayLabel(today);
  return (
    <section className="week" aria-label={t('plan.title')}>
      <h2 className="group-title">
        {t('plan.title')} {!hasPlanned(state) && <small>{t('plan.sub')}</small>}
      </h2>
      <div className="week-row">
        {planDays(today).map((iso) => {
          const list = planFor(state, iso).map(rv);
          const cooked = list.some((r) => (r.cookedOn || []).includes(iso));
          return (
            <button
              key={iso}
              className={`wday ${list.length ? 'has' : ''} ${iso === today ? 'is-today' : ''}`}
              onClick={() => onOpenDay(iso)}
              aria-label={t('plan.dayAria', { day: day.long(iso), list: list.length ? list.map((r) => r.title).join(', ') : t('plan.empty') })}
            >
              <span className="wd">{day.short(iso)}</span>
              <span className="wn">{Number(iso.slice(8))}</span>
              {list.length > 0 && <Cover recipe={list[0]} className="wthumb" />}
              {list.length ? (
                <span className="wt">
                  {cooked && <Icon name="check" size={13} stroke={3} />} {list[0].title}
                  {list.length > 1 && <b> {t('plan.more', { n: list.length - 1 })}</b>}
                </span>
              ) : (
                <span className="wt add">
                  <Icon name="plus" size={14} stroke={2.5} /> {t('plan.add')}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

// One day: what's planned, then suggestions from your own library.
export function PlanDaySheet({ state, today, iso, onAdd, onRemove, onOpenRecipe, onClose }) {
  const { t, name, rv } = useLang();
  const day = useDayLabel(today);
  const [more, setMore] = useState(false);
  const planned = planFor(state, iso);
  const all = planSuggestions(state, today, iso);
  const sug = more ? all : all.slice(0, 6);
  const title = day.long(iso);
  return (
    <Sheet title={title} onClose={onClose}>
      <h2 className="sheet-title">{title}</h2>
      {planned.length > 0 && (
        <div className="sec">
          <h3>{t('plan.planned')}</h3>
          <div className="list">
            {planned.map((raw) => {
              const r = rv(raw);
              return (
                <div key={r.id} className="card rc2">
                  <button className="rc2-main" onClick={() => onOpenRecipe(r.id)}>
                    <Cover recipe={r} className="thumb" />
                    <span className="rc2-text">
                      <span className="t">{r.title}</span>
                      {(r.cookedOn || []).includes(iso) && <span className="s">{t('plan.done')}</span>}
                    </span>
                  </button>
                  <button className="edit-btn" aria-label={t('plan.remove', { name: r.title, day: title })} onClick={() => onRemove(raw)}>
                    <Icon name="x" size={20} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div className="sec">
        <h3>{t('plan.suggest')}</h3>
        <p className="small" style={{ margin: '0 0 10px' }}>{t('plan.suggestSub')}</p>
        {all.length === 0 && <p className="small">{t('plan.none')}</p>}
        <div className="list">
          {sug.map((x) => {
            const r = rv(x.recipe);
            const m = x.match;
            const total = m.mainsHave.length + m.mainsMissing.length;
            const status =
              x.bucket === 'ready'
                ? t('rc.allInStock')
                : m.mainsHave.length
                  ? `${t('rc.haveSome', { have: m.mainsHave.length, n: total })} · ${t('rc.need', { list: m.mainsMissing.map(name).join(', ') })}`
                  : t('rc.needOnly', { list: m.mainsMissing.map(name).join(', ') });
            return (
              <div key={r.id} className={`card rc2 b-${x.bucket}`}>
                <button className="rc2-main" onClick={() => onOpenRecipe(r.id)}>
                  <Cover recipe={r} className="thumb" />
                  <span className="rc2-text">
                    <span className="t">
                      {r.title}
                      {r.status === 'good' && <GoodMark />}
                    </span>
                    <span className="s">{status}</span>
                    {x.usesUrgent.length > 0 && <span className="why urgent">{t('plan.usesUrgent', { list: [...new Set(x.usesUrgent.map(name))].join(', ') })}</span>}
                    {x.overlap.length > 0 && (
                      <span className="why">{t('plan.overlap', { day: day.short(x.overlap[0].iso), list: x.overlap.map((o) => name(o.ingredient)).join(', ') })}</span>
                    )}
                    {x.already && <span className="why">{t('plan.again')}</span>}
                  </span>
                </button>
                <button className="buy-btn" onClick={() => onAdd(x.recipe)}>
                  <Icon name="plus" size={16} stroke={2.5} /> {t('plan.add')}
                </button>
              </div>
            );
          })}
        </div>
        {!more && all.length > sug.length && (
          <p style={{ textAlign: 'center', marginTop: 12 }}>
            <button className="link-btn" onClick={() => setMore(true)}>{t('need.searchMore')}</button>
          </p>
        )}
      </div>
    </Sheet>
  );
}

// From a recipe: tap the days to cook it.
export function PlanPickSheet({ state, today, recipe, onToggle, onClose }) {
  const { t } = useLang();
  const day = useDayLabel(today);
  const title = t('plan.pickTitle', { name: recipe.title });
  return (
    <Sheet title={title} onClose={onClose}>
      <h2 className="sheet-title">{title}</h2>
      <p className="sub">{t('plan.pickSub')}</p>
      <div className="chips" style={{ marginTop: 14 }}>
        {planDays(today).map((iso) => {
          const on = ((state.plan || {})[iso] || []).includes(recipe.id);
          return (
            <button key={iso} className={`pick ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => onToggle(iso, on)}>
              {day.long(iso)}
            </button>
          );
        })}
      </div>
      <button className="btn primary block" style={{ marginTop: 22 }} onClick={onClose}>
        {t('install.ok')}
      </button>
    </Sheet>
  );
}
