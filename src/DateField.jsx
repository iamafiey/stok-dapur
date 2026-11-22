import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, Sheet } from './ui.jsx';
import { useLang } from './lang.jsx';
import { DOW } from './i18n.js';
import { fmtDateYear, fmtMonthYear, monthGrid, todayISO } from './logic.js';

// A date field that slides a calendar up from the bottom, in the same style as the Calendar tab.
// Tapping a day picks it and closes the calendar.
export function DateField({ value, onChange, optional = false, label }) {
  const { t, lang } = useLang();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="input datefield" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className={value ? '' : 'ph'}>{value ? fmtDateYear(value, lang) : t('datepick.pick')}</span>
        <Icon name="cal" size={22} />
      </button>
      {open &&
        createPortal(
          <Picker
            value={value}
            optional={optional}
            title={label || t('datepick.title')}
            onPick={(iso) => { onChange(iso); setOpen(false); }}
            onClear={() => { onChange(''); setOpen(false); }}
            onClose={() => setOpen(false)}
          />,
          document.body,
        )}
    </>
  );
}

function Picker({ value, optional, title, onPick, onClear, onClose }) {
  const { t, lang } = useLang();
  const today = todayISO();
  const start = (value || today).split('-').map(Number);
  const [ym, setYm] = useState({ y: start[0], m: start[1] - 1 });
  const move = (d) =>
    setYm(({ y, m }) => {
      const total = y * 12 + m + d;
      return { y: Math.floor(total / 12), m: total % 12 };
    });
  const label = fmtMonthYear(ym.y, ym.m, lang);
  return (
    <Sheet title={title} onClose={onClose}>
      <h2 className="sheet-title">{label}</h2>
      <div className="cal-head">
        <button className="nav-round" aria-label={t('cal.prev')} onClick={() => move(-1)}>
          <Icon name="left" />
        </button>
        <button className="link-btn" onClick={() => onPick(today)}>{t('datepick.today')}</button>
        <button className="nav-round" aria-label={t('cal.next')} onClick={() => move(1)}>
          <Icon name="right" />
        </button>
      </div>
      <div className="grid" role="group" aria-label={label}>
        {DOW[lang].map((d) => (
          <div key={d} className="dow" aria-hidden="true">{d}</div>
        ))}
        {monthGrid(ym.y, ym.m).map((iso, i) =>
          iso ? (
            <button
              key={iso}
              className={`day ${iso === today ? 'today' : ''} ${iso === value ? 'sel' : ''}`}
              aria-label={`${Number(iso.slice(8))} ${label}`}
              aria-pressed={iso === value}
              onClick={() => onPick(iso)}
            >
              <span className="num">{Number(iso.slice(8))}</span>
            </button>
          ) : (
            <div key={`b${i}`} />
          ),
        )}
      </div>
      {optional && value && (
        <p style={{ textAlign: 'center', marginTop: 14 }}>
          <button className="link-btn" onClick={onClear}>{t('datepick.clear')}</button>
        </p>
      )}
    </Sheet>
  );
}
