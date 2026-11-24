import { useCallback, useEffect, useRef, useState } from 'react';
import { BellButton, Icon, LangToggle, NotifySheet } from './ui.jsx';
import { StokScreen, ShopScreen, ResipiScreen, KalendarScreen } from './Screens.jsx';
import {
  AddChoiceSheet, BatchSheet, CookedSheet, StackSheet, DateSheet, FrozenSheet, ItemSheet, OneOffSheet, RecipeFormSheet, RecipeSheet,
} from './Sheets.jsx';
import {
  addOneOff, closeBatch, deleteItem, deleteRecipe, fmtDate, loadState, saveItem, saveRecipe,
  saveState, setBatchNote, setRecipeStatus, sweep, todayISO, uid,
  addToBuy, removeToBuy, settleToBuy, logCooked, freezeBatch, addToPlan, removeFromPlan, isPlanned,
  STORAGE_KEY, tipForPurchase, toggleBasket, tripQuestions, doneShopping, usualDays,
} from './logic.js';
import { cleanPhotos } from './photos.js';
import { pushIsOn, syncPush } from './push.js';
import { sampleBatches, seedState } from './seed.js';
import { useLang } from './lang.jsx';
import { PlanDaySheet, PlanPickSheet, markPlanned, useDayLabel } from './plan.jsx';
import { recipeView } from './i18n.js';
import { Capacitor } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';

const TABS = [
  ['stok', 'nav.stock', 'stock'],
  ['senarai', 'nav.list', 'cart'],
  ['resipi', 'nav.recipes', 'book'],
  ['kalendar', 'nav.calendar', 'cal'],
];

export default function App() {
  const { t, name, lang, rv } = useLang();
  const [today, setToday] = useState(() => todayISO());
  const [state, setState] = useState(() => sweep(loadState(seedState), todayISO()));
  const [tab, setTab] = useState('stok');
  const [stack, setStack] = useState([]);
  const [toast, setToast] = useState(null);
  const [pushOn, setPushOn] = useState(pushIsOn);
  const timer = useRef(null);
  const day = useDayLabel(today);
  const saveWarned = useRef(false);

  /* on open: drop photos no recipe uses any more (deleted or replaced last time; Undo has long expired) */
  useEffect(() => {
    try {
      if (!localStorage.getItem(STORAGE_KEY)) return; // never clean against a fresh or unreadable save
      cleanPhotos(new Set(state.recipes.map((r) => r.cover).filter(Boolean))).catch(() => {});
    } catch {
      /* storage blocked: leave photos alone */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A storage tip makes the toast two lines, so it stays a little longer.
  const showToast = useCallback((msg, undo, warn = false, tip = null) => {
    clearTimeout(timer.current);
    setToast({ msg, undo, warn, tip });
    timer.current = setTimeout(() => setToast(null), tip ? 10000 : 7000);
  }, []);

  /* keep a copy in the browser; say so (once) if that fails */
  useEffect(() => {
    const ok = saveState(state);
    if (!ok && !saveWarned.current) {
      saveWarned.current = true;
      showToast(t('toast.saveFail'), null, true);
    }
    if (ok) saveWarned.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  /* expiry notifications on: keep the phone's words and the server's mornings up to date */
  useEffect(() => {
    syncPush(state, today, t, name).catch(() => {}); // offline: tries again on the next change or open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, today, lang]);

  /* new day while the app stays open: refresh the date and clear the forgotten ones */
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState !== 'visible') return;
      const d = todayISO();
      setToday((prev) => (prev === d ? prev : d));
      setState((s) => sweep(s, d));
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, []);

  // Every change that has an undo goes through here.
  const commit = (next, msg, tip = null) => {
    const prev = state;
    setState(next);
    showToast(
      msg,
      () => {
        setState(prev);
        setToast(null);
      },
      false,
      tip
    );
  };

  // Android back button: close the top sheet (Sheet closes the top one on Escape), else go to Stock, else leave.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const h = NativeApp.addListener('backButton', () => {
      if (document.querySelector('.backdrop')) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      else if (tab !== 'stok') { setTab('stok'); window.scrollTo(0, 0); }
      else NativeApp.exitApp();
    });
    return () => { h.then((x) => x.remove()); };
  }, [tab]);

  /* ---- overlay stack ---- */
  const push = (o) => setStack((s) => [...s, o]);
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), []);
  const replaceTop = (o) => setStack((s) => [...s.slice(0, -1), o]);
  const top = stack[stack.length - 1];

  /* ---- to buy ---- */
  // A new batch clears the to-buy entries it covers and remembers which recipe it was for.
  const settle = (next, batch) => {
    const r = settleToBuy(next, batch.id);
    if (!r.titles.length || batch.note) return r.state;
    return setBatchNote(r.state, batch.id, t('buy.note', { titles: r.titles.join(', ') }));
  };
  const onAddToBuy = (ingredient, raw) => {
    const title = rv(raw).title;
    commit(addToBuy(state, ingredient, raw, title, today), t('toast.buyAdded', { name: name(ingredient) }));
  };

  /* ---- shopping: basket, then Done shopping ---- */
  // The basket is saved with everything else, so a half-done shop survives closing the app.
  const onToggleBasket = (entry) => setState((s) => toggleBasket(s, entry));
  // Everything goes in at once: one toast, one Undo for the whole trip.
  // The first food bought for the first or second time brings its storage tip.
  const finishTrip = (answers) => {
    const r = doneShopping(state, answers, today, (titles) => t('buy.note', { titles: titles.join(', ') }));
    if (!r.added.length) return setState(r.state);
    let tip = null;
    for (const b of r.added) {
      const found = tipForPurchase(r.state, b);
      if (found) {
        tip = { ...found, name: r.added.length > 1 ? name(b) : '' };
        break;
      }
    }
    commit(r.state, t('toast.trip', { n: r.added.length, date: fmtDate(today, lang) }), tip);
  };
  // Only items that need a date or fresh/frozen ask, one small sheet after another.
  const onDoneShopping = () => (tripQuestions(state).length ? push({ t: 'trip', i: 0, answers: {} }) : finishTrip({}));

  const itemById = (id) => state.items.find((i) => i.id === id);
  const batchById = (id) => state.batches.find((b) => b.id === id);
  const recipeById = (id) => state.recipes.find((r) => r.id === id);

  /* ---- render the top overlay ---- */
  let sheet = null;
  if (top) {
    if (top.t === 'trip') {
      // Closing a step stops the trip; the basket stays as it was.
      const qs = tripQuestions(state);
      const q = qs[top.i];
      const answer = (a) => {
        const answers = { ...top.answers, [q.id]: a };
        if (top.i + 1 < qs.length) return replaceTop({ t: 'trip', i: top.i + 1, answers });
        pop();
        finishTrip(answers);
      };
      const step = qs.length > 1 ? t('shop.step', { i: top.i + 1, n: qs.length }) : '';
      if (q)
        sheet =
          q.ask === 'date' ? (
            <DateSheet key={q.id} item={q.item} today={today} step={step} onClose={pop} onSave={(expiresOn) => answer({ expiresOn })}
              onSkip={() => answer({ skip: true })} skipDays={usualDays(q.item)} />
          ) : (
            <FrozenSheet key={q.id} item={q.item} step={step} onClose={pop} onPick={(frozen) => answer({ frozen })} />
          );
    } else if (top.t === 'notify') {
      sheet = <NotifySheet state={state} today={today} on={pushOn} setOn={setPushOn} onClose={pop} />;
    } else if (top.t === 'addChoice') {
      sheet = <AddChoiceSheet onClose={pop} onUsual={() => replaceTop({ t: 'item' })} onOnce={() => replaceTop({ t: 'oneOff' })} />;
    } else if (top.t === 'oneOff') {
      sheet = (
        <OneOffSheet
          today={today}
          prefill={top.prefill}
          onClose={pop}
          onSave={(data) => {
            const r = addOneOff(state, { ...data, today });
            if (r.error) return;
            pop();
            commit(settle(r.state, r.batch), t('toast.inStock', { name: name(r.batch), date: fmtDate(today, lang) }), tipForPurchase(r.state, r.batch));
          }}
        />
      );
    } else if (top.t === 'item') {
      const existing = top.id ? itemById(top.id) : null;
      const blank = { id: uid(), name: '', key: null, group: 'lain', hasExpiry: false, shelfDays: 3, frozenDays: null };
      sheet = (
        <ItemSheet
          item={existing || blank}
          isNew={!existing}
          onClose={pop}
          onSave={(item) => {
            const r = saveItem(state, item);
            if (r.error) return;
            pop();
            const saved = r.state.items.find((i) => i.id === item.id);
            commit(r.state, t('toast.itemSaved', { name: name(saved) }));
          }}
          onDelete={(id) => {
            const label = existing ? name(existing) : '';
            pop();
            commit(deleteItem(state, id), t('toast.itemRemoved', { name: label }));
          }}
        />
      );
    } else if (top.t === 'batch') {
      const batch = batchById(top.id);
      if (batch && batch.status === 'have')
        sheet = (
          <BatchSheet
            state={state}
            batch={batch}
            today={today}
            onClose={pop}
            onNote={(id, note) => setState((s) => setBatchNote(s, id, note))}
            onUsed={(id) => {
              pop();
              commit(closeBatch(state, id, 'used', today), t('toast.used', { name: name(batch) }));
            }}
            onFreeze={(id) => commit(freezeBatch(state, id, today), t('toast.frozen', { name: name(batch) }))}
            onBinned={(id) => {
              pop();
              commit(closeBatch(state, id, 'binned', today), t('toast.binned', { name: name(batch) }));
            }}
            onOpenRecipe={(id) => push({ t: 'recipe', id })}
            onAddRecipe={(b) => push({ t: 'recipeForm', seedMain: name(b) })}
          />
        );
    } else if (top.t === 'recipe') {
      const raw = recipeById(top.id);
      if (raw) {
        const recipe = rv(raw);
        sheet = (
          <RecipeSheet
            recipe={recipe}
            state={state}
            today={today}
            onClose={pop}
            onAddToBuy={(ing) => onAddToBuy(ing, raw)}
            onCooked={() => push({ t: 'cooked', id: raw.id })}
            onPlan={() => push({ t: 'planPick', id: raw.id })}
            plannedLabel={(() => {
              const days = isPlanned(state, raw.id, today);
              return days.length ? t('plan.on', { days: days.map(day.short).join(', ') }) : '';
            })()}
            onNote={(id, note) => setState((s) => setRecipeStatus(s, id, raw.status, note))}
            onStatus={(id, status, note) => {
              const key = status === 'good' ? 'toast.recipeGood' : 'toast.recipeUntried';
              commit(setRecipeStatus(state, id, status, note), t(key, { name: recipe.title }));
            }}
            onEdit={(id) => replaceTop({ t: 'recipeForm', id })}
            onDelete={(id) => {
              pop();
              commit(deleteRecipe(state, id), t('toast.recipeRemoved', { name: recipe.title }));
            }}
          />
        );
      }
    } else if (top.t === 'planDay') {
      sheet = (
        <PlanDaySheet
          state={state}
          today={today}
          iso={top.iso}
          onClose={pop}
          onOpenRecipe={(id) => push({ t: 'recipe', id })}
          onAdd={(raw) => {
            markPlanned();
            commit(addToPlan(state, top.iso, raw.id), t('toast.planned', { name: rv(raw).title, day: day.long(top.iso) }));
          }}
          onRemove={(raw) => commit(removeFromPlan(state, top.iso, raw.id), t('toast.unplanned', { name: rv(raw).title, day: day.long(top.iso) }))}
        />
      );
    } else if (top.t === 'planPick') {
      const raw = recipeById(top.id);
      if (raw)
        sheet = (
          <PlanPickSheet
            state={state}
            today={today}
            recipe={rv(raw)}
            onClose={pop}
            onToggle={(iso, on) => {
              if (on) return commit(removeFromPlan(state, iso, raw.id), t('toast.unplanned', { name: rv(raw).title, day: day.long(iso) }));
              markPlanned();
              commit(addToPlan(state, iso, raw.id), t('toast.planned', { name: rv(raw).title, day: day.long(iso) }));
            }}
          />
        );
    } else if (top.t === 'stack') {
      const list = top.ids.map(batchById).filter((b) => b && b.status === 'have').sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
      if (list.length)
        sheet = <StackSheet batches={list} today={today} onClose={pop} onPick={(id) => push({ t: 'batch', id })} />;
    } else if (top.t === 'cooked') {
      const raw = recipeById(top.id);
      if (raw) {
        const recipe = rv(raw);
        sheet = (
          <CookedSheet
            recipe={recipe}
            state={state}
            today={today}
            onClose={pop}
            onLog={(batchIds, good) => {
              pop();
              const msg = batchIds.length
                ? t('toast.cookedUsed', { name: recipe.title, n: batchIds.length })
                : t('toast.cooked', { name: recipe.title });
              const next = logCooked(state, raw.id, today, batchIds);
              commit(setRecipeStatus(next, raw.id, good ? 'good' : 'untried'), msg);
            }}
          />
        );
      }
    } else if (top.t === 'recipeForm') {
      const raw = top.id ? recipeById(top.id) : null;
      const blank = {
        id: uid(),
        title: '',
        link: '',
        status: 'untried',
        note: '',
        ingredients: top.seedMain ? [{ name: top.seedMain, key: null, kind: 'main' }] : [],
        steps: [],
      };
      sheet = (
        <RecipeFormSheet
          recipe={raw ? recipeView(raw, lang) : blank /* as typed, not display-capitalised */}
          isNew={!raw}
          onClose={pop}
          onDelete={(id) => {
            pop();
            commit(deleteRecipe(state, id), t('toast.recipeRemoved', { name: rv(raw).title }));
          }}
          onSave={(recipe) => {
            const r = saveRecipe(state, recipe);
            if (r.error) return;
            // after saving, land on the recipe itself
            setStack((s) => [...s.slice(0, -1), { t: 'recipe', id: recipe.id }]);
            commit(r.state, t('toast.recipeSaved', { name: recipe.title }));
          }}
        />
      );
    }
  }

  return (
    <div className="app">
      {/* New recipe sits in the empty space beside the language switch, so the title stays on one line. */}
      <div className={`topbar ${tab === 'resipi' || tab === 'senarai' ? 'with-action' : ''}`}>
        {tab === 'resipi' && (
          <button className="btn small-btn primary new-btn" onClick={() => push({ t: 'recipeForm' })}>
            <Icon name="plus" size={18} stroke={2.5} /> {t('rc.new')}
          </button>
        )}
        {tab === 'senarai' && (
          <button className="btn small-btn primary new-btn" aria-haspopup="dialog" onClick={() => push({ t: 'addChoice' })}>
            <Icon name="plus" size={18} stroke={2.5} /> {t('list.add')}
          </button>
        )}
        <span className="top-right">
          <BellButton on={pushOn} onOpen={() => push({ t: 'notify' })} />
          <LangToggle />
        </span>
      </div>
      <main>
        {tab === 'stok' && (
          <StokScreen
            state={state}
            today={today}
            onOpenBatch={(id) => push({ t: 'batch', id })}
            onOpenStack={(ids) => push({ t: 'stack', ids })}
            onOpenDay={(iso) => push({ t: 'planDay', iso })}
            onOpenRecipe={(id) => push({ t: 'recipe', id })}
            onAddToBuy={onAddToBuy}
            onUsed={(b) => commit(closeBatch(state, b.id, 'used', today), t('toast.used', { name: name(b) }))}
            onBinned={(b) => commit(closeBatch(state, b.id, 'binned', today), t('toast.binned', { name: name(b) }))}
            goSenarai={() => { setTab('senarai'); window.scrollTo(0, 0); }}
            goResipi={() => { setTab('resipi'); window.scrollTo(0, 0); }}
            onFillSample={() => setState((s) => ({ ...s, batches: [...s.batches, ...sampleBatches(today, lang)] }))}
            onClearSample={() => commit({ ...state, batches: state.batches.filter((b) => !b.sample) }, t('toast.sampleCleared'))}
          />
        )}
        {tab === 'senarai' && (
          <ShopScreen
            state={state}
            today={today}
            onToggle={onToggleBasket}
            onEditItem={(id) => push({ t: 'item', id })}
            onRemoveBuy={(e) => commit(removeToBuy(state, e.id), t('toast.buyRemoved', { name: name(e) }))}
            onDone={onDoneShopping}
          />
        )}
        {tab === 'resipi' && (
          <ResipiScreen
            state={state}
            today={today}
            onOpen={(id) => push({ t: 'recipe', id })}
            onNew={() => push({ t: 'recipeForm' })}
            onAddToBuy={onAddToBuy}
            onOpenDay={(iso) => push({ t: 'planDay', iso })}
          />
        )}
        {tab === 'kalendar' && (
          <KalendarScreen state={state} today={today} onOpenBatch={(id) => push({ t: 'batch', id })} />
        )}
      </main>

      {sheet}

      {toast && (
        <div className={`toast ${toast.warn ? 'warn' : ''} ${sheet ? 'under-sheet' : ''}`} role="status" aria-live="polite">
          <span>
            {toast.msg}
            {toast.tip && (
              <span className="toast-tip">
                <Icon name="leaf" size={16} />
                <span>
                  {toast.tip.name ? `${toast.tip.name}: ` : ''}
                  {toast.tip[lang]}
                </span>
              </span>
            )}
          </span>
          {toast.undo && <button onClick={toast.undo}>{t('common.undo')}</button>}
        </div>
      )}

      <nav className="tabs" aria-label={t('nav.aria')}>
        {TABS.map(([id, key, icon]) => (
          <button
            key={id}
            aria-current={tab === id ? 'page' : undefined}
            onClick={() => {
              setStack([]);
              setTab(id);
              window.scrollTo(0, 0); // each tab opens at its top
            }}
          >
            <span className="tab-ico">
              <Icon name={tab === id ? `${icon}On` : icon} size={24} stroke={tab === id ? 2.4 : 1.6} />
            </span>
            {t(key)}
          </button>
        ))}
      </nav>
    </div>
  );
}
