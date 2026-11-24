import { Capacitor } from '@capacitor/core';
import { useEffect, useRef, useState } from 'react';
import {
  IconBell, IconBellFilled, IconCalendar, IconCalendarFilled, IconShoppingCart, IconShoppingCartFilled, IconChefHatFilled, IconListCheckFilled, IconCamera, IconCheck, IconChefHat, IconChevronDown, IconChevronLeft, IconChevronRight, IconChevronUp, IconExternalLink,
  IconFridge, IconLayoutGrid, IconLeaf, IconTrash, IconLink, IconList, IconListCheck, IconPencil, IconAdjustmentsHorizontal, IconPlus, IconSearch, IconSnowflake, IconX,
} from '@tabler/icons-react';
import { LANGS } from './i18n.js';
import { pushAvailable, pushIsOn, turnOffPush, turnOnPush } from './push.js';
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
  bellOn: IconBellFilled,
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
      // The Android app is already installed.
      const installed = Capacitor.isNativePlatform() || window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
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

// Bell next to EN | BM, filled while notifications are on. Hidden where push can't work
// (iPhone Safari tab, old browsers).
export function BellButton({ on, onOpen }) {
  const { t } = useLang();
  if (!pushAvailable()) return null;
  return (
    <button className="bell-btn" aria-label={t(on ? 'push.bellOn' : 'push.bellOff')} aria-haspopup="dialog" onClick={onOpen}>
      <Icon name={on ? 'bellOn' : 'bell'} size={22} />
    </button>
  );
}

export function NotifySheet({ state, today, on, setOn, onClose }) {
  const { t } = useLang();
  return (
    <Sheet title={t('push.sheet')} onClose={onClose}>
      <h2 className="sheet-title">{t('push.sheet')}</h2>
      <PushRow state={state} today={today} on={on} setOn={setOn} />
    </Sheet>
  );
}

// The on/off switch itself.
function PushRow({ state, today, on, setOn }) {
  const { t, name } = useLang();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const flip = async () => {
    setBusy(true);
    setMsg('');
    try {
      if (on) {
        await turnOffPush();
        setOn(false);
      } else {
        const why = await turnOnPush(state, today, t, name);
        setOn(pushIsOn());
        setMsg(why ? t(why) : '');
      }
    } catch {
      setOn(pushIsOn());
      setMsg(t('push.fail'));
    }
    setBusy(false);
  };
  return (
    <div className="push-row">
      <Icon name="bell" size={22} />
      <span className="push-txt">
        <b id="push-label">{t('push.label')}</b>
        <span>{t('push.sub')}</span>
      </span>
      <button className="switch" role="switch" aria-checked={on} aria-labelledby="push-label" disabled={busy} onClick={flip}>
        <span />
      </button>
      {msg && <p className="small" role="status">{msg}</p>}
    </div>
  );
}
