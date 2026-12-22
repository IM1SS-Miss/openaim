// Shared ordering and filtering for all three entrances. Missing statistics always sort last.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.__aimWorkshopBrowser = api;
})(globalThis, () => {
  'use strict';
  const maps = { infinity: '幽邃地窟', ascent: '亚海悬城', duality: '源工重镇', rook: '盐海矿镇', triad: '隐世修所',
    jam: '莲华古城', bonsai: '霓虹町', plummet: '天枢云阙', port: '森寒冬港', canyon: '裂变峡谷', pitt: '深海明珠',
    juliett: '日落之城', aimrush1: 'Aim Rush 1', aimrush2: 'Aim Rush 2', fastreflex: 'Aim Reflex' };
  const label = (dict, key) => Object.hasOwn(dict, key) ? dict[key] : key;
  const mapName = item => label(maps, item.mapId) || (item.category === 'ball' ? '小球场景' : '训练场');
  const number = n => Number.isFinite(n) && n >= 0 ? n : -1;
  const fields = {
    rating: ['rating', 'ratingCount', 'playersWeek', 'plays'],
    playersWeek: ['playersWeek', 'rating', 'plays'],
    plays: ['plays', 'rating', 'playersWeek'],
  };
  function compare(a,b,sort) {
    if (sort === 'updated') return (b?.updatedTime || '').localeCompare(a?.updatedTime || '');
    for (const field of Object.hasOwn(fields, sort) ? fields[sort] : []) {
      const delta = number(b?.[field]) - number(a?.[field]);
      if (delta) return delta;
    }
    return 0;
  }
  function results(cards, filters = {}) {
    const { mode, origin, category, change, map, sort, difficulty } = filters;
    const term = String(filters.query || '').trim().toLowerCase().replace(/^no\.?\s*(?=[0-9a-f]{4,16}$)/, '');
    const matches = [];
    for (const card of cards) {
      const { publicItem: pub, versions, state } = card;
      if (mode && state !== mode) continue;
      if (change && pub?.change !== change) continue;
      const match = [pub, ...versions].find(i => {
        if (!i || (origin && origin !== (i.source || (i.official ? 'target' : 'public')))) return false;
        if (map && i.mapId !== map) return false;
        if (difficulty && i.difficulty !== difficulty) return false;
        if (category && category !== (i.category || (i.mapId ? 'map' : 'arena'))) return false;
        return !term || [i.title, i.name, i.author, i.authorName, i.code, i.origin, i.mapId, mapName(i)].some(v =>
          typeof v === 'string' && v.toLowerCase().includes(term));
      });
      if (match) matches.push({ ...card, match });
    }
    if (sort && sort !== 'default') matches.sort((a,b) => compare(a.publicItem, b.publicItem, sort));
    return matches;
  }
  function stats(item) {
    const plain = value => number(value) < 0 ? '—' : value.toLocaleString('zh-CN');
    return {
      rating: number(item?.rating) > 0 ? item.rating.toFixed(1) : '—',
      votes: plain(item?.ratingCount), people: plain(item?.playersWeek), plays: plain(item?.plays),
    };
  }
  return { results, compare, maps, mapName, stats };
});