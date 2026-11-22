import { useEffect, useRef, useState } from 'react';
import {
  IconBell, IconCalendar, IconCalendarFilled, IconShoppingCart, IconShoppingCartFilled, IconChefHatFilled, IconListCheckFilled, IconCamera, IconCheck, IconChefHat, IconChevronDown, IconChevronLeft, IconChevronRight, IconChevronUp, IconExternalLink,
  IconFridge, IconLayoutGrid, IconLeaf, IconTrash, IconLink, IconList, IconListCheck, IconPencil, IconAdjustmentsHorizontal, IconPlus, IconSearch, IconSnowflake, IconX,
} from '@tabler/icons-react';
import { LANGS } from './i18n.js';
import { reminderDays, remindersIcs } from './logic.js';
import { useLang } from './lang.jsx';

// UI icons from Tabler Icons (MIT).
const ICONS = {
  x: IconX,
  check: IconCheck,
  pencil: IconPencil,
  plus: IconPlus,
  search: IconSearch,
  filter: IconAdjustmentsHorizontal,
  snow: IconSnowflake,
  up: IconChevronUp,
  down: IconChevronDown,
  left: IconChevronLeft,
  right: IconChevronRight,
  stock: IconFridge,
  list: IconListCheck,
  book: IconChefHat,
  cal: IconCalendar,
  // active tab icons; Tabler has no filled fridge, so Stock gets a heavier line instead
  stockOn: IconFridge,
  listOn: IconListCheckFilled,
  cart: IconShoppingCart,
  cartOn: IconShoppingCartFilled,
  bookOn: IconChefHatFilled,
  calOn: IconCalendarFilled,
  link: IconExternalLink,
  chain: IconLink,
  camera: IconCamera,
  grid: IconLayoutGrid,
  rows: IconList,
  bin: IconTrash,
  leaf: IconLeaf,
  bell: IconBell,
};

export function Icon({ name, size = 24, stroke = 2 }) {
  const C = ICONS[name];
  return <C size={size} stroke={stroke} aria-hidden="true" />;
}

// Shown only on cooked-and-good recipes. Untried ones get no marker.
export function GoodMark() {
  const { t } = useLang();
  return (
    <span className="good-mark" role="img" aria-label={t('rc.dotGood')}>
      <Icon name="check" size={13} stroke={3} />
      {t('rc.good')}
    </span>
  );
}

// EN | BM switch, top right of every screen.
export function LangToggle() {
  const { lang, setLang, t } = useLang();
  const label = { en: 'EN', ms: 'BM' };
  return (
    <div className="lang" role="group" aria-label={t('lang.aria')}>
      {LANGS.map((l) => (
        <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)} lang={l === 'ms' ? 'ms' : 'en'}>
          {label[l]}
        </button>
      ))}
    </div>
  );
}

// Bottom sheet. Esc or tapping outside closes it, focus goes in and comes back out.
export function Sheet({ title, onClose, children, className = '' }) {
  const { t } = useLang();
  const ref = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    ref.current && ref.current.focus();
    const onKey = (e) => {
      // With a sheet stacked on a sheet, Esc only closes the top one.
      const all = document.querySelectorAll('.backdrop');
      if (e.key === 'Escape' && ref.current && ref.current.parentNode === all[all.length - 1]) onClose();
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (before && before.focus) before.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      className="backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`sheet ${className}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <button className="x" aria-label={t('sheet.close')} onClick={onClose}>
          <Icon name="x" />
        </button>
        {children}
      </div>
    </div>
  );
}

// One-time nudge on phones: Safari can clear data for sites you don't visit,
// but not for apps added to the Home Screen.
const INSTALL_KEY = 'dapur-stok-install-hint';
export function InstallHint() {
  const { t } = useLang();
  const [show, setShow] = useState(() => {
    try {
      const installed = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
      const phone = window.matchMedia('(pointer: coarse)').matches;
      return phone && !installed && !localStorage.getItem(INSTALL_KEY);
    } catch {
      return false;
    }
  });
  if (!show) return null;
  const done = () => {
    try {
      localStorage.setItem(INSTALL_KEY, '1');
    } catch {
      /* nothing to do */
    }
    setShow(false);
  };
  return (
    <div className="card install" role="note">
      <b>{t('install.title')}</b>
      <p className="small" style={{ margin: '4px 0 10px' }}>{t('install.body')}</p>
      <button className="btn small-btn" onClick={done}>{t('install.ok')}</button>
    </div>
  );
}

// Hand the phone's calendar a file of reminders for these batches.
// Desktop: download the file. iPhone: its home-screen app can't open a file made on the phone
// (a data: link shows a blank page), so POST it to /api/ics, which sends it straight back from a real
// address; iOS then shows "Add to Calendar". Opens in a new view with Done, so the app stays put.
export function remindInCalendar(batches, today, t, name) {
  const days = reminderDays(batches, today);
  if (!days.length) return;
  const list = (bs) => bs.map(name).join(', ');
  const ics = remindersIcs(days, (bs) => t('remind.title', { list: list(bs) }), () => t('remind.body'));
  if (/iP(hone|ad|od)/.test(navigator.userAgent)) {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = '/api/ics';
    form.target = '_blank';
    const field = document.createElement('input');
    field.type = 'hidden';
    field.name = 'ics';
    field.value = ics;
    form.appendChild(field);
    document.body.appendChild(form);
    form.submit();
    form.remove();
    return;
  }
  const a = document.createElement('a');
  a.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics);
  a.download = 'stok-dapur-reminders.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// TEMPORARY: which way opens "Add to Calendar" from the iPhone home-screen app? Remove once known.
export function CalendarTest() {
  const [msg, setMsg] = useState('');
  const url = '/api/ics?test=1';
  const share = async () => {
    try {
      const r = await fetch(url);
      const file = new File([await r.text()], 'test-reminder.ics', { type: 'text/calendar' });
      if (!navigator.canShare || !navigator.canShare({ files: [file] })) return setMsg('C: this phone can\'t share files.');
      await navigator.share({ files: [file] });
    } catch (e) {
      setMsg('C: ' + (e && e.name));
    }
  };
  const btn = { display: 'block', width: '100%', marginTop: 8, textAlign: 'center' };
  return (
    <div style={{ marginTop: 16, padding: 14, border: '1.5px dashed var(--sage)', borderRadius: 18 }}>
      <b>Calendar test (temporary)</b>
      <p className="small" style={{ margin: '4px 0 0' }}>Tap each once. Note which one shows Add to Calendar.</p>
      <a className="btn" style={btn} href={url} target="_blank" rel="noopener">A: open in new view</a>
      <a className="btn" style={btn} href={'x-safari-https://' + location.host + url}>B: open in Safari app</a>
      <button className="btn" style={btn} onClick={share}>C: share sheet</button>
      <a className="btn" style={btn} href={url}>D: open here (last: may need to close the app)</a>
      {msg && <p className="small" role="status">{msg}</p>}
    </div>
  );
}
