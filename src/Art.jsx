// Food pictures are your own watercolour set; Tabler is the fallback.
// Icons come from Tabler Icons (https://tabler.io/icons, MIT licence).
// Food icons sit in a soft tile coloured by group. Tabler has no broccoli or chicken,
// so brokoli uses the tree (closest shape) and ayam uses the meat drumstick.
import { useEffect, useState } from 'react';
import { coverFood, findFood } from './logic.js';
import { cachedPhotoUrl, photoUrl } from './photos.js';
import {
  IconApple, IconBasket, IconBottle, IconBread, IconChefHat, IconMilk, IconCarrot, IconDroplet, IconEgg, IconFish, IconFridge,
  IconLeaf, IconMeat, IconPepper, IconSalt, IconTree,
} from '@tabler/icons-react';

const BY_KEY = {
  bayam: IconLeaf,
  kangkung: IconLeaf,
  brokoli: IconTree,
  telur: IconEgg,
  ayam: IconMeat,
  ikan: IconFish,
  kicap: IconBottle,
  'sos-tiram': IconBottle,
  sambal: IconPepper,
  cili: IconPepper,
  minyak: IconDroplet,
  garam: IconSalt,
};

const BY_GROUP = {
  sayur: IconCarrot,
  protein: IconMeat,
  perencah: IconBottle,
  buah: IconApple,
  susu: IconMilk,
  pantri: IconBread,
  lain: IconBasket,
};

// Hand-painted illustrations live in public/food/<name>.webp. A few older keys share a picture.
const IMG_ALIAS = { kicap: 'kicap-manis', minyak: 'minyak-masak', kunyit: 'serbuk-kunyit' };
const IMG_KEYS = new Set(["air-mineral", "anggur", "asam-jawa", "asam-keping", "ayam", "bawang-besar", "bawang-merah", "bawang-putih", "bayam", "belacan", "bendi", "beras", "betik", "bihun", "bijirin", "biskut", "brokoli", "buah-naga", "buah-pelaga", "bunga-cengkih", "bunga-lawang", "bungkus-bijirin", "cendawan", "cili", "cuka", "daging-lembu", "daun-bawang", "daun-kari", "daun-pandan", "daun-sup", "dhal", "epal", "garam", "gula", "halia", "ikan", "ikan-bilis", "jagung", "jambu-batu", "jem", "kacang-panjang", "kacang-tanah", "kailan", "kambing", "kangkung", "kaya", "kayu-manis", "keju", "kembung", "kentang", "kerepek", "kicap-manis", "kicap-masin", "kiub-perasa", "kobis", "kobis-bunga", "kopi", "kunyit-segar", "labu", "lada-hitam", "lengkuas", "limau", "lobak-merah", "lobak-putih", "mangga", "mee-kuning", "mee-segera", "mentega", "milo", "minyak-bijan", "minyak-masak", "nanas", "nugget", "oat", "oren", "petai", "pisang", "roti", "roti-canai", "sambal", "santan", "sawi", "serai", "serbuk-cili", "serbuk-kari", "serbuk-kunyit", "serbuk-penaik", "sos-cili", "sos-tiram", "sos-tomato", "sosej", "sotong", "spageti", "susu-pekat", "susu-segar", "susu-tepung", "taugeh", "tauhu", "teh", "telur", "tembikai", "tempe", "tepung-beras", "tepung-gandum", "terung", "timun", "tomato", "udang", "yogurt"]);
export function imageFor(entry) {
  // "Beras Jasmine" has no exact key but still gets the rice picture.
  const k = entry && (entry.key || (entry.name && findFood(entry.name)));
  if (!k) return null;
  const file = IMG_ALIAS[k] || k;
  return IMG_KEYS.has(file) ? `${import.meta.env.BASE_URL}food/${file}.webp` : null;
}

export function iconFor(entry) {
  return BY_KEY[entry.key] || BY_GROUP[entry.group] || IconBasket;
}

// A tile with the food's icon. `size` is the tile, the icon is a bit smaller.
export function FoodTile({ entry, size = 44 }) {
  const src = imageFor(entry);
  if (src) {
    return (
      <span className={`tile pic g-${entry.group || 'lain'}`} style={{ width: size, height: size }} aria-hidden="true">
        <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" />
      </span>
    );
  }
  const Icon = iconFor(entry);
  return (
    <span className={`tile g-${entry.group || 'lain'}`} style={{ width: size, height: size }} aria-hidden="true">
      <Icon size={Math.round(size * 0.58)} stroke={1.9} />
    </span>
  );
}

// Empty states: three of her stickers overlapping on a soft peach circle. Decorative.
export function EmptyArt({ keys }) {
  return (
    <span className="empty-art" aria-hidden="true">
      {keys.map((k) => (
        <img key={k} src={`${import.meta.env.BASE_URL}food/${k}.webp`} alt="" decoding="async" />
      ))}
    </span>
  );
}

export function FridgeTile() {
  return (
    <span className="tile big g-sayur" aria-hidden="true">
      <IconFridge size={52} stroke={1.6} />
    </span>
  );
}

// Soft yellow blob behind calendar days.
export function Blob({ className = '' }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true" focusable="false">
      <path d="M20 .8c10.8 0 19.4 7.8 19.2 19.6C39 31.4 30.6 39.2 19.6 39.2 8.8 39.2.6 31.2.8 19.6 1 8.6 9.2.8 20 .8z" fill="#F6DD4B" />
    </svg>
  );
}

// A recipe's cover: her photo, else the main ingredient's sticker on its category tint, else a chef hat.
// Always decorative: the title sits next to it.
export function Cover({ recipe, className = '' }) {
  const [url, setUrl] = useState(() => cachedPhotoUrl(recipe.cover));
  useEffect(() => {
    let live = true;
    if (!recipe.cover) setUrl(null);
    else photoUrl(recipe.cover).then((u) => live && setUrl(u), () => live && setUrl(null));
    return () => {
      live = false;
    };
  }, [recipe.cover]);
  if (url) {
    return (
      <span className={`cover photo ${className}`} aria-hidden="true">
        <img src={url} alt="" decoding="async" />
      </span>
    );
  }
  const food = coverFood(recipe);
  const src = food && imageFor(food);
  const Fallback = food ? iconFor(food) : IconChefHat;
  return (
    <span className={`cover g-${food ? food.group : 'none'} ${className}`} aria-hidden="true">
      {src ? <img className="sticker" src={src} alt="" loading="lazy" decoding="async" /> : <Fallback stroke={1.6} />}
    </span>
  );
}
