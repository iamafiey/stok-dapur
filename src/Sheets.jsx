import { useRef, useState } from 'react';
import { Sheet, Icon, remindInCalendar, CalendarTest } from './ui.jsx';
import { Cover, FoodTile } from './Art.jsx';
import { fetchCover, putPhoto, shrink } from './photos.js';
import { DateField } from './DateField.jsx';
import { GROUP_ORDER, STORAGE_TIPS } from './i18n.js';
import { useLang } from './lang.jsx';
import {
  addMonths, batchesForMains, cookedLabel, daysLeft, fmtDate, fmtDateYear, guessKind, isOnToBuy, leftLabel, leftTone,
  recipesForItem, reminderDays, guessFood, canFreeze, safeLink, inStock, uid, cleanMinutes, recipeMatch, splitQty,
} from './logic.js';

/* ---------- small pieces ---------- */

// Add / change / remove a recipe photo, from the phone or from the recipe link.
// The photo is shrunk and stored first; onChange gets its id (or null to remove).
function CoverPicker({ cover, link, onChange }) {
  const { t } = useLang();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const href = safeLink(link);
  const save = async (getBlob, failKey) => {
    setBusy(true);
    setMsg('');
    try {
      let blob;
      try {
        blob = await shrink(await getBlob());
      } catch {
        setMsg(t(failKey));
        return;
      }
      try {
        onChange(await putPhoto(blob));
      } catch {
        setMsg(t('cover.saveFail'));
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="cover-pick">
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files[0];
          e.target.value = '';
          if (file) save(async () => file, 'cover.fileFail');
        }}
      />
      <div className="cover-btns">
        <button type="button" className="btn small-btn" disabled={busy} onClick={() => input.current.click()}>
          <Icon name="camera" size={18} /> {cover ? t('cover.change') : t('cover.add')}
        </button>
        {href && (
          <button type="button" className="btn small-btn" disabled={busy} onClick={() => save(() => fetchCover(href), 'cover.linkFail')}>
            <Icon name="chain" size={18} /> {t('cover.fromLink')}
          </button>
        )}
        {cover && !busy && (
          <button type="button" className="link-btn" onClick={() => onChange(null)}>
            {t('cover.remove')}
          </button>
        )}
      </div>
      <p className="hint" role="status">{busy ? t('cover.getting') : ''}</p>
      {msg && <p className="err" role="alert">{msg}</p>}
    </div>
  );
}

export function RecipeLine({ entry, onOpen }) {
  const { t, name, rv } = useLang();
  const { match } = entry;
  const recipe = rv(entry.recipe);
  return (
    <button className="card rcard" onClick={() => onOpen(recipe.id)}>
      <span className="top">
        <span>
          <span className="t">{recipe.title}</span>
          <span className="s">
            {match.complete ? (
              <span className="ok-line">{t('rl.allMains')}</span>
            ) : (
              <span className="miss-line">{t('rl.missing', { list: match.mainsMissing.map(name).join(', ') })}</span>
            )}
          </span>
        </span>
        <span className={`chip ${recipe.status === 'good' ? 'good' : 'untried'}`}>
          {recipe.status === 'good' ? t('recipe.good') : t('recipe.untried')}
        </span>
      </span>
    </button>
  );
}

/* ---------- expiry date (items marked "has expiry") ---------- */

// In a shopping trip: `step` ("2 of 3") and `onSkip`, which gives the food its usual shelf life.
export function DateSheet({ item, today, onSave, onClose, step, onSkip, skipDays }) {
  const { t, name } = useLang();
  const [date, setDate] = useState('');
  const quick = [
    ['date.q6', 6],
    ['date.q12', 12],
    ['date.q24', 24],
  ];
  const past = date && daysLeft(date, today) < 0;
  return (
    <Sheet title={name(item)} onClose={onClose}>
      {step && <p className="step">{step}</p>}
      <h2 className="sheet-title">{name(item)}</h2>
      <p className="sub">{t('date.sub')}</p>
      <label className="field">
        {t('date.field')}
        <DateField value={date} onChange={setDate} label={t('date.field')} />
      </label>
      <div className="chips" role="group" aria-label={t('date.quick')}>
        {quick.map(([k, m]) => (
          <button key={k} className="pick" onClick={() => setDate(addMonths(today, m))}>
            {t(k)}
          </button>
        ))}
      </div>
      {past && <p className="err">{t('date.past')}</p>}
      <div className="stack" style={{ marginTop: 22 }}>
        <button className="btn primary block" disabled={!date} onClick={() => onSave(date)}>
          {t('date.add')}
        </button>
        {!date && !onSkip && <p className="hint">{t('date.hint')}</p>}
        {onSkip && (
          <>
            <button className="btn block" onClick={onSkip}>
              {t('shop.skip')}
            </button>
            <p className="hint">{t('shop.skipHint', { n: skipDays })}</p>
          </>
        )}
      </div>
    </Sheet>
  );
}

/* ---------- fresh or frozen ---------- */

export function FrozenSheet({ item, onPick, onClose, step }) {
  const { t, name } = useLang();
  return (
    <Sheet title={name(item)} onClose={onClose}>
      {step && <p className="step">{step}</p>}
      <h2 className="sheet-title">{name(item)}</h2>
      <p className="sub">{t('frozen.sub')}</p>
      <div className="stack" style={{ marginTop: 20 }}>
        <button className="btn primary block" onClick={() => onPick(false)}>
          {t('frozen.fresh', { n: item.shelfDays })}
        </button>
        <button className="btn block" onClick={() => onPick(true)}>
          {t('frozen.frozen', { n: item.frozenDays })}
        </button>
      </div>
    </Sheet>
  );
}

/* ---------- something else (one-offs) ---------- */

export function OneOffSheet({ today, prefill, onSave, onClose }) {
  const { t, lang } = useLang();
  const [name, setName] = useState(prefill ? prefill.name : '');
  const [note, setNote] = useState(prefill ? prefill.note : '');
  const [date, setDate] = useState('');
  const [error, setError] = useState('');
  const submit = () => {
    if (!name.trim()) {
      setError(t('other.errName'));
      return;
    }
    onSave({ name, note, expiresOn: date });
  };
  return (
    <Sheet title={t('other.title')} onClose={onClose}>
      <h2 className="sheet-title">{t('other.title')}</h2>
      <p className="sub">{t('other.sub')}</p>
      <label className="field">
        {t('other.name')}
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('other.namePh')} />
      </label>
      <label className="field">
        {t('other.why')} <span className="opt">{t('other.opt')}</span>
        <textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('other.whyPh')} />
      </label>
      <label className="field">
        {t('other.date')} <span className="opt">{t('other.opt')}</span>
        <DateField value={date} onChange={setDate} optional label={t('other.date')} />
      </label>
      <p className="hint">{t('other.hint', { n: guessFood(name).days, date: fmtDate(today, lang) })}</p>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn primary block" style={{ marginTop: 20 }} onClick={submit}>
        {t('other.add')}
      </button>
    </Sheet>
  );
}

/* ---------- usual item (add / edit) ---------- */

const GROUPS = GROUP_ORDER;

export function ItemSheet({ item, isNew, onSave, onDelete, onClose }) {
  const { t, name: foodName } = useLang();
  const [name, setName] = useState(isNew ? '' : foodName(item));
  const [group, setGroup] = useState(item.group);
  const [groupTouched, setGroupTouched] = useState(!isNew);
  // New item: the category follows the name until you pick one yourself.
  const onName = (v) => {
    setName(v);
    if (!groupTouched) {
      const g = guessFood(v);
      setGroup(g.group);
      setShelf(String(g.days));
    }
  };
  const [hasExpiry, setHasExpiry] = useState(item.hasExpiry);
  const [shelf, setShelf] = useState(item.shelfDays ? String(item.shelfDays) : '');
  const [frozen, setFrozen] = useState(item.frozenDays ? String(item.frozenDays) : '');
  const [error, setError] = useState('');

  const submit = () => {
    if (!name.trim()) {
      setError(t('item.errName'));
      return;
    }
    const shelfDays = parseInt(shelf, 10);
    if (!hasExpiry && !(shelfDays >= 1)) {
      setError(t('item.errShelf'));
      return;
    }
    const frozenDays = parseInt(frozen, 10);
    onSave({
      ...item,
      name: name.trim(),
      group,
      hasExpiry,
      shelfDays: hasExpiry ? null : shelfDays,
      frozenDays: !hasExpiry && frozenDays >= 1 ? frozenDays : null,
    });
  };

  const title = isNew ? t('item.new') : t('item.edit');
  return (
    <Sheet title={title} onClose={onClose}>
      <h2 className="sheet-title">{title}</h2>
      <label className="field">
        {t('item.name')}
        <input className="input" value={name} onChange={(e) => onName(e.target.value)} placeholder={t('item.namePh')} />
      </label>
      <div className="field" role="group" aria-label={t('item.type')}>
        {t('item.type')}
        <div className="chips">
          {GROUPS.map((id) => (
            <button key={id} className={`pick ${group === id ? 'on' : ''}`} aria-pressed={group === id} onClick={() => { setGroup(id); setGroupTouched(true); }}>
              {t(`group.${id}`)}
            </button>
          ))}
        </div>
      </div>
      <label className="check">
        <input type="checkbox" checked={hasExpiry} onChange={(e) => setHasExpiry(e.target.checked)} />
        <span>{t('item.hasExpiry')}</span>
      </label>
      {!hasExpiry && (
        <>
          <label className="field">
            {t('item.shelf')}
            <input className="input" inputMode="numeric" value={shelf} onChange={(e) => setShelf(e.target.value.replace(/\D/g, ''))} placeholder={t('item.shelfPh')} />
          </label>
          <label className="field">
            {t('item.frozen')} <span className="opt">{t('item.frozenOpt')}</span>
            <input className="input" inputMode="numeric" value={frozen} onChange={(e) => setFrozen(e.target.value.replace(/\D/g, ''))} placeholder={t('item.frozenPh')} />
          </label>
        </>
      )}
      {error && <p className="err" role="alert">{error}</p>}
      <div className="stack" style={{ marginTop: 22 }}>
        <button className="btn primary block" onClick={submit}>{t('item.save')}</button>
        {!isNew && (
          <button className="btn danger block" onClick={() => onDelete(item.id)}>
            {t('item.remove')}
          </button>
        )}
      </div>
    </Sheet>
  );
}

/* ---------- one batch in stock ---------- */

export function BatchSheet({ state, batch, today, onNote, onUsed, onBinned, onFreeze, onOpenRecipe, onAddRecipe, onClose }) {
  const { t, name, lang } = useLang();
  const n = daysLeft(batch.expiresOn, today);
  const entries = recipesForItem(batch, state);
  const [note, setNote] = useState(batch.note || '');
  const showNote = batch.itemId === null || Boolean(batch.note);
  const label = name(batch);
  return (
    <Sheet title={label} onClose={onClose}>
      <div className="row" style={{ gap: 12, flexWrap: 'nowrap' }}>
        <FoodTile entry={batch} size={52} />
        <h2 className="sheet-title" style={{ margin: 0 }}>{label}</h2>
      </div>
      <div className="facts">
        <span className="fact">{t('batch.bought', { date: fmtDateYear(batch.boughtOn, lang) })}</span>
        <span className="fact">{t('batch.expires', { date: fmtDate(batch.expiresOn, lang) })}</span>
        {batch.frozen && <span className="fact">{t('batch.frozen')}</span>}
        <span className={`chip ${leftTone(n)}`}>{leftLabel(n, lang)}</span>
      </div>
      {reminderDays([batch], today).length > 0 && (
        <button className="remind-link" aria-label={t('remind.aria', { name: label })} onClick={() => remindInCalendar([batch], today, t, name)}>
          <Icon name="bell" size={18} /> {t('remind.btn')}
        </button>
      )}
      <CalendarTest />
      {STORAGE_TIPS[batch.key] && (
        <p className="keep-tip">
          <Icon name="leaf" size={18} />
          <span>
            <b>{t('tip.keep')}:</b> {STORAGE_TIPS[batch.key][lang]}
          </span>
        </p>
      )}

      {showNote && (
        <label className="field">
          {t('batch.why')}
          <textarea
            className="input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => onNote(batch.id, note)}
            placeholder={t('batch.whyPh')}
          />
        </label>
      )}

      <div className="sec">
        <h3>{t('batch.cookWith', { name: label })}</h3>
        {entries.length > 0 ? (
          <div className="list">
            {entries.map((e) => (
              <RecipeLine key={e.recipe.id} entry={e} onOpen={onOpenRecipe} />
            ))}
          </div>
        ) : (
          <>
            <p className="small" style={{ margin: '0 0 10px' }}>
              {t('batch.noRecipe', { name: label.toLowerCase() })}
            </p>
            <button className="btn small-btn" onClick={() => onAddRecipe(batch)}>
              <Icon name="plus" size={18} /> {t('batch.saveOne')}
            </button>
          </>
        )}
      </div>

      {canFreeze(state, batch) && (
        <button className="btn block" style={{ marginTop: 22 }} onClick={() => onFreeze(batch.id)}>
          {t('batch.freeze')}
        </button>
      )}
      <div className="row" style={{ marginTop: 26 }}>
        <button className="btn primary" style={{ flex: 1 }} onClick={() => onUsed(batch.id)}>
          {t('batch.used')}
        </button>
        <button className="btn danger" style={{ flex: 1 }} onClick={() => onBinned(batch.id)}>
          {t('batch.binned')}
        </button>
      </div>
    </Sheet>
  );
}

/* ---------- one recipe ---------- */

export function RecipeSheet({ recipe, state, today, onStatus, onNote, onEdit, onDelete, onClose, onAddToBuy, onCooked, onPlan, plannedLabel }) {
  const { t, name, lang } = useLang();
  const cooked = recipe.cookedOn || [];
  const [note, setNote] = useState(recipe.note || '');
  const link = safeLink(recipe.link);
  let host = '';
  try {
    host = link ? new URL(link).hostname.replace(/^www\./, '') : '';
  } catch {
    host = '';
  }
  const mains = recipe.ingredients.filter((i) => i.kind === 'main');
  const basics = recipe.ingredients.filter((i) => i.kind === 'basic');
  const good = recipe.status === 'good';
  const [statusOpen, setStatusOpen] = useState(false);
  const missing = recipeMatch(recipe, state).mainsMissing;
  // Amount column: the amount comes from the line as typed ("3 ulas bawang putih"),
  // the name from the food list when there's a match, so it still switches language.
  const ingLine = (i) => {
    const typed = splitQty(i.name);
    return { qty: typed.qty, rest: i.key ? name(i) : typed.rest };
  };
  return (
    <Sheet title={recipe.title} onClose={onClose} className="has-cover">
      <Cover recipe={recipe} className="rs-cover" />
      <button className="sheet-icon edit" aria-label={t('rs.editAria', { name: recipe.title })} onClick={() => onEdit(recipe.id)}>
        <Icon name="pencil" size={22} />
      </button>
      <h2 className="rs-title">{recipe.title}</h2>
      <div className="rs-facts">
        {recipe.minutes ? <span>{t('rc.min', { n: recipe.minutes })}</span> : null}
        <button
          className="rs-status"
          aria-expanded={statusOpen}
          aria-label={t('rs.statusAria', { status: good ? t('recipe.good') : t('recipe.untried') })}
          onClick={() => setStatusOpen(!statusOpen)}
        >
          {good ? t('recipe.good') : t('recipe.untried')}
          <Icon name={statusOpen ? 'up' : 'down'} size={14} stroke={2.5} />
        </button>
        {mains.length > 0 && (
          <span className={missing.length ? 'miss' : 'ok'}>
            {missing.length ? t('rc.needOnly', { list: missing.map(name).join(', ') }) : t('rc.allInStock')}
          </span>
        )}
      </div>
      {statusOpen && (
        <div className="status-pop">
          <button
            className="link-btn"
            onClick={() => {
              onStatus(recipe.id, good ? 'untried' : 'good', note);
              setStatusOpen(false);
            }}
          >
            {good ? t('rs.markUntried') : t('rs.markGood')}
          </button>
        </div>
      )}
      {cooked.length > 0 && (
        <p className="small rs-center" style={{ margin: '4px 0 0' }}>
          {t('rs.timesCooked', { n: cooked.length })} {t('rs.lastCooked', { when: cookedLabel(cooked[cooked.length - 1], today, lang) })}
        </p>
      )}

      {link && (
        <p className="rs-center" style={{ margin: '12px 0 0' }}>
          <a className="btn small-btn" href={link} target="_blank" rel="noopener noreferrer">
            <Icon name="link" size={18} /> {t('rs.open', { host })}
          </a>
        </p>
      )}

      <div className="sec">
        <h3>{t('rs.mains')}</h3>
        <ul className="ing2">
          {mains.map((i, idx) => {
            const have = inStock(i, state);
            const onList = !have && isOnToBuy(state, i, recipe.id);
            const { qty, rest } = ingLine(i);
            return (
              <li key={idx} className={have ? '' : 'miss'}>
                {qty && <span className="q">{qty}</span>}
                <span className="n">
                  {rest}
                  <span className="small"> · {have ? t('rs.have') : t('rs.miss')}</span>
                </span>
                {have ? (
                  <span className="mark" aria-hidden="true"><Icon name="check" size={14} stroke={3} /></span>
                ) : (
                  <button
                    className={`buy-btn ${onList ? 'on' : ''}`}
                    disabled={onList}
                    aria-label={onList ? t('buy.on', { name: name(i) }) : t('buy.add', { name: name(i) })}
                    onClick={() => onAddToBuy(i)}
                  >
                    <Icon name={onList ? 'check' : 'plus'} size={16} stroke={2.5} />
                    {onList ? t('buy.onShort') : t('buy.addShort')}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {basics.length > 0 && (
        <div className="sec">
          <h3>{t('rs.check')}</h3>
          <ul className="ing2">
            {basics.map((i, idx) => {
              const { qty, rest } = ingLine(i);
              return (
                <li key={idx} className="basic">
                  {qty && <span className="q">{qty}</span>}
                  <span className="n">{rest}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="sec">
        <h3>{t('rs.steps')}</h3>
        {recipe.steps.length > 0 ? (
          <ol className="steps">
            {recipe.steps.map((s, idx) => (
              <li key={idx}>{s}</li>
            ))}
          </ol>
        ) : (
          <p className="small">
            {t('rs.noSteps')} {link ? t('rs.noStepsLink') : t('rs.noStepsEdit')}
          </p>
        )}
      </div>

      <label className="field">
        {t('rs.note')} <span className="opt">{t('other.opt')}</span>
        <textarea
          className="input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => onNote(recipe.id, note)}
          placeholder={t('rs.notePh')}
        />
      </label>

      <div className="sheet-foot">
        <button className="btn" onClick={onPlan}>
          <Icon name="cal" size={18} /> {plannedLabel || t('plan.it')}
        </button>
        <button className="btn primary" onClick={onCooked}>
          {t('rs.cooked')}
        </button>
      </div>
    </Sheet>
  );
}

/* ---------- add / edit a recipe ---------- */

const lines = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);
// For ingredient boxes: a pasted "a, b, c" line becomes three ingredients. Commas inside (brackets) stay put.
function ingredientLines(text) {
  const out = [];
  for (const line of lines(text)) {
    let depth = 0, cur = '';
    for (const ch of line) {
      if (ch === '(') depth++;
      if (ch === ')') depth = Math.max(0, depth - 1);
      if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
  }
  return out.map((x) => x.trim()).filter(Boolean);
}

export function RecipeFormSheet({ recipe, isNew, onSave, onDelete, onClose }) {
  const { t, name } = useLang();
  const keyOf = (text) => text.trim().toLowerCase();
  const [title, setTitle] = useState(recipe.title);
  const [link, setLink] = useState(recipe.link || '');
  const [ings, setIngs] = useState(recipe.ingredients.map(name).join('\n'));
  // What you set by tapping wins; anything else is guessed from the 109 known foods.
  const [kinds, setKinds] = useState(() => Object.fromEntries(recipe.ingredients.map((i) => [keyOf(name(i)), i.kind])));
  const [steps, setSteps] = useState(recipe.steps.join('\n'));
  const [cover, setCover] = useState(recipe.cover || null);
  const [minutes, setMinutes] = useState(recipe.minutes ? String(recipe.minutes) : '');
  const [error, setError] = useState('');

  const parsed = ingredientLines(ings).map((n) => ({ name: n, kind: kinds[keyOf(n)] || guessKind(n) }));
  const mainCount = parsed.filter((p) => p.kind === 'main').length;
  const flip = (p) => setKinds((k) => ({ ...k, [keyOf(p.name)]: p.kind === 'main' ? 'basic' : 'main' }));

  const submit = () => {
    if (!title.trim()) {
      setError(t('rf.errTitle'));
      return;
    }
    let cleanLink = '';
    if (link.trim()) {
      cleanLink = safeLink(link);
      if (!cleanLink) {
        setError(t('rf.errLink'));
        return;
      }
    }
    const mins = cleanMinutes(minutes);
    if (mins === undefined) {
      setError(t('rf.errMinutes'));
      return;
    }
    onSave({ ...recipe, id: recipe.id || uid(), title: title.trim(), link: cleanLink, cover, minutes: mins, ingredients: parsed, steps: lines(steps) });
  };

  const heading = isNew ? t('rf.new') : t('rf.edit');
  return (
    <Sheet title={heading} onClose={onClose}>
      <h2 className="sheet-title">{heading}</h2>
      {isNew && <p className="sub">{t('rf.quick')}</p>}
      <label className="field">
        {t('rf.name')}
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('rf.namePh')} />
      </label>
      <label className="field">
        {t('rf.link')} <span className="opt">{t('rf.linkOpt')}</span>
        <input className="input" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://..." />
      </label>
      <div className="field">
        <span>
          {t('cover.label')} <span className="opt">{t('other.opt')}</span>
        </span>
        {cover && <Cover recipe={{ ...recipe, cover }} className="form-cover" />}
        <CoverPicker cover={cover} link={link} onChange={setCover} />
      </div>
      <label className="field">
        {t('rf.minutes')} <span className="opt">{t('other.opt')}</span>
        <input
          className="input"
          type="number"
          inputMode="numeric"
          min="1"
          max="600"
          step="1"
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          placeholder={t('rf.minutesPh')}
        />
      </label>
      <label className="field">
        {t('rf.ings')} <span className="opt">{t('other.opt')}</span>
        <textarea className="input" value={ings} onChange={(e) => setIngs(e.target.value)} placeholder={t('rf.ingsPh')} />
      </label>
      {parsed.length > 0 && (
        <>
          <p className="hint">{t('rf.ingsHint')}</p>
          <div className="kchips">
            {parsed.map((p, idx) => (
              <button
                key={`${p.name}-${idx}`}
                type="button"
                className={`kchip ${p.kind}`}
                aria-pressed={p.kind === 'main'}
                aria-label={t('rf.toggleAria', { name: p.name, kind: p.kind === 'main' ? t('rf.main') : t('rf.basic') })}
                onClick={() => flip(p)}
              >
                <span className="k">{p.kind === 'main' ? t('rf.main') : t('rf.basic')}</span>
                {p.name}
              </button>
            ))}
          </div>
          {mainCount > 4 && <p className="hint warn" role="status">{t('rf.manyMains', { n: mainCount })}</p>}
        </>
      )}
      <label className="field">
        {t('rf.steps')} <span className="opt">{t('other.opt')}</span>
        <textarea className="input" style={{ minHeight: 120 }} value={steps} onChange={(e) => setSteps(e.target.value)} placeholder={t('rf.stepsPh')} />
      </label>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn primary block" style={{ marginTop: 22 }} onClick={submit}>
        {t('rf.save')}
      </button>
      {!isNew && onDelete && (
        <p style={{ textAlign: 'center', margin: '18px 0 0' }}>
          <button className="link-btn danger-link" onClick={() => onDelete(recipe.id)}>
            {t('rs.delete')}
          </button>
        </p>
      )}
    </Sheet>
  );
}

/* ---------- + Add on the List: usual item or a one-off ---------- */

export function AddChoiceSheet({ onUsual, onOnce, onClose }) {
  const { t } = useLang();
  return (
    <Sheet title={t('add.title')} onClose={onClose}>
      <h2 className="sheet-title">{t('add.title')}</h2>
      <div className="choices">
        <button className="choice" onClick={onUsual}>
          <span className="choice-ico" aria-hidden="true"><Icon name="list" size={24} /></span>
          <span>
            <b>{t('add.usual')}</b>
            <span className="small">{t('add.usualSub')}</span>
          </span>
        </button>
        <button className="choice" onClick={onOnce}>
          <span className="choice-ico" aria-hidden="true"><Icon name="plus" size={24} /></span>
          <span>
            <b>{t('add.once')}</b>
            <span className="small">{t('add.onceSub')}</span>
          </span>
        </button>
      </div>
    </Sheet>
  );
}

/* ---------- cooked it today ---------- */

export function CookedSheet({ recipe, state, today, onLog, onClose }) {
  const { t, name, lang } = useLang();
  const per = batchesForMains(recipe, state);
  // The batch closest to its date is ticked for each main; the rest wait for you.
  const [ticked, setTicked] = useState(() => new Set(per.map((x) => x.batches[0].id)));
  const [good, setGood] = useState(recipe.status === 'good');
  const toggle = (id) =>
    setTicked((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  return (
    <Sheet title={t('ck.title')} onClose={onClose}>
      <h2 className="sheet-title">{t('ck.title')}</h2>
      <p className="sub">{recipe.title}</p>
      {per.length === 0 ? (
        <p className="small" style={{ marginTop: 14 }}>{t('ck.none')}</p>
      ) : (
        <>
          <p className="small" style={{ marginTop: 10 }}>{t('ck.sub')}</p>
          {per.map(({ ingredient, batches }, gi) => (
            <fieldset key={gi} className="ckgroup">
              <legend>{name(ingredient)}</legend>
              {batches.map((b) => (
                <label key={b.id} className="check">
                  <input type="checkbox" checked={ticked.has(b.id)} onChange={() => toggle(b.id)} />
                  <span>
                    {/* the group already names the food, so each line says which pack */}
                    {t('batch.bought', { date: fmtDate(b.boughtOn, lang) })}
                    {b.frozen ? ` · ${t('stock.frozen')}` : ''}{' '}
                    <span className="small">· {leftLabel(daysLeft(b.expiresOn, today), lang)}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          ))}
        </>
      )}
      <label className="check good-check">
        <input type="checkbox" checked={good} onChange={(e) => setGood(e.target.checked)} />
        <span>{t('ck.good')}</span>
      </label>
      <div className="stack" style={{ marginTop: 22 }}>
        {per.length > 0 && (
          <button className="btn primary block" disabled={ticked.size === 0} onClick={() => onLog([...ticked], good)}>
            {t('ck.useLog')}
          </button>
        )}
        <button className={`btn block ${per.length ? '' : 'primary'}`} onClick={() => onLog([], good)}>
          {t('ck.logOnly')}
        </button>
      </div>
    </Sheet>
  );
}

/* ---------- same food, several batches ---------- */

export function StackSheet({ batches, today, onPick, onClose }) {
  const { t, name, lang } = useLang();
  const first = batches[0];
  const title = t('stack.title', { name: name(first), n: batches.length });
  return (
    <Sheet title={title} onClose={onClose}>
      <h2 className="sheet-title">{title}</h2>
      <p className="sub">{t('stack.sub')}</p>
      <div className="list" style={{ marginTop: 14 }}>
        {batches.map((b) => {
          const n = daysLeft(b.expiresOn, today);
          return (
            <button key={b.id} className="card item" onClick={() => onPick(b.id)}>
              <FoodTile entry={b} size={40} />
              <span className="meta">
                <span className="name">{name(b)}{b.frozen ? ` · ${t('stock.frozen')}` : ''}</span>
                <span className="note">{b.note || t('stack.bought', { date: fmtDate(b.boughtOn, lang) })}</span>
              </span>
              <span className={`chip ${leftTone(n)}`}>{leftLabel(n, lang)}</span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
