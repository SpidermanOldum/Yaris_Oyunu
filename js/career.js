/* NİTRO ROTASI — Kariyer modu: sezon, puanlama, yükseltmeler ve kariyer merkezi arayüzü */
(function () {
  'use strict';
  const U = NR.U;

  /* ================= Sezon verileri ================= */
  const ROUNDS = [
    {
      id: 'acilis', name: 'Açılış Turu', short: 'Açılış', map: 'circuit', laps: 2, difficulty: 'easy',
      weather: 'clear', time: '17', mult: 1.00,
      brief: 'Gün batımında ilk ışıklar yanıyor. Sezona güçlü bir başlangıç yap ve adını duyur.'
    },
    {
      id: 'sehir', name: 'Şehir Işıkları', short: 'Şehir', map: 'city', laps: 2, difficulty: 'easy',
      weather: 'clear', time: '17', mult: 1.05,
      brief: 'Dar sokaklar, sert frenler. Şehrin ritmini yakala; duvarlara değmeden çizgiyi bul.'
    },
    {
      id: 'tozlu', name: 'Tozlu Virajlar', short: 'Tozlu', map: 'terrain', laps: 2, difficulty: 'normal',
      weather: 'clear', time: '12', mult: 1.10,
      brief: 'Kayalık vadide tutuş sınırlarını zorla. Her viraj bir sınav, her çıkış yeni bir fırsat.'
    },
    {
      id: 'altin', name: 'Altın Saat', short: 'Altın', map: 'circuit', laps: 3, difficulty: 'normal',
      weather: 'clear', time: '17', mult: 1.20,
      brief: 'Pist yeniden karşında; bu kez daha uzun ve daha hızlı. Lastiklerini koru, ritmini kur.'
    },
    {
      id: 'gece', name: 'Gece Nöbeti', short: 'Gece', map: 'city', laps: 3, difficulty: 'hard',
      weather: 'rain', time: '23', mult: 1.35,
      brief: 'Yağmur altında neon sokaklar. Islak asfaltta cesaret yetmez; hassas sür, erken fren yap.'
    },
    {
      id: 'zirve', name: 'Zirve Finali', short: 'Zirve', map: 'terrain', laps: 3, difficulty: 'hard',
      weather: 'clear', time: '6', mult: 1.50,
      brief: 'Şafak sökerken şampiyonluk dağ yolunda belirlenecek. Her şeyi ortaya koy.'
    }
  ];

  const POINTS = [10, 7, 5, 4, 3, 2];
  const CREDITS = [1400, 1100, 850, 650, 500, 400];
  const XP_TABLE = [500, 400, 320, 260, 220, 180];
  const CLEAN_DAMAGE = 0.12;
  const CLEAN_CREDITS = 250, CLEAN_XP = 30;
  const FASTEST_CREDITS = 200, FASTEST_XP = 50;
  const LEVEL_STEP_BONUS = 300;
  const SEASON_BONUS = [
    { credits: 3000, xp: 300 },
    { credits: 1800, xp: 200 },
    { credits: 1200, xp: 150 },
    { credits: 600, xp: 100 }
  ];
  const UPGRADE_COSTS = [800, 1400, 2200];
  const START_CREDITS = 900;

  const OPPONENTS = [
    { id: 'turan', name: 'K. TURAN' },
    { id: 'aydin', name: 'S. AYDIN' },
    { id: 'celik', name: 'M. ÇELİK' },
    { id: 'koc', name: 'E. KOÇ' },
    { id: 'ozturk', name: 'B. ÖZTÜRK' }
  ];
  const DRIVER_IDS = ['player'].concat(OPPONENTS.map(function (o) { return o.id; }));

  const LEVELS = [
    { xp: 0, title: 'Çaylak' },
    { xp: 600, title: 'Genç Yetenek' },
    { xp: 1500, title: 'Pist Avcısı' },
    { xp: 2800, title: 'Zirve Sürücüsü' },
    { xp: 4600, title: 'Şampiyon' },
    { xp: 7000, title: 'Efsane' }
  ];

  const ICON = {
    engine: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2.5 5.5 13H11l-1 8.5L18.5 10H13l0-7.5Z"/></svg>',
    grip: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="3.2"/><path d="M12 3.8v5M12 15.2v5M3.8 12h5M15.2 12h5"/></svg>',
    nitro: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.4 2.6c.7 3.7 4.9 5 4.9 10.1a5.3 5.3 0 0 1-10.6 0c0-2 .8-3.4 2.2-4.4.1 1.8 1 2.8 1.9 3.1-.4-3.4.2-6.1 1.6-8.8Z"/><path d="M12 21.4c-.2-1.3.4-2.3 1.2-3"/></svg>',
    brake: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="12" r="7.4"/><circle cx="11" cy="12" r="3.1"/><path d="M15.8 7.4 20 4.6M17.8 10.6l2.9.3M17.8 13.4l2.9-.3"/></svg>'
  };

  const UPGRADES = [
    {
      id: 'engine', name: 'Motor', icon: ICON.engine,
      desc: 'Daha güçlü hızlanma ve daha yüksek son hız.',
      effect: function (l) { return 'Güç +%' + (l * 4); }
    },
    {
      id: 'grip', name: 'Yol Tutuş', icon: ICON.grip,
      desc: 'Virajlarda daha fazla yanal tutuş ve denge.',
      effect: function (l) { return 'Tutuş +%' + (Math.round(l * 35) / 10).toString().replace('.', ','); }
    },
    {
      id: 'nitro', name: 'Nitro', icon: ICON.nitro,
      desc: 'Nitro tüketimi %12 azalır, dolum %15 hızlanır.',
      effect: function (l) { return 'Verim +%' + (l * 12); }
    },
    {
      id: 'brake', name: 'Fren', icon: ICON.brake,
      desc: 'Daha kısa fren mesafesi, daha geç fren noktası.',
      effect: function (l) { return 'Fren +%' + (l * 8); }
    }
  ];

  /* ================= Yardımcılar ================= */
  function fmt(n) {
    return Math.round(Number(n) || 0).toLocaleString('tr-TR');
  }

  function defaultState() {
    return {
      v: 1, season: 1, round: 0, credits: START_CREDITS, xp: 0,
      upgrades: { engine: 0, grip: 0, nitro: 0, brake: 0 },
      points: { player: 0, turan: 0, aydin: 0, celik: 0, koc: 0, ozturk: 0 },
      history: [], seasons: [],
      stats: { races: 0, wins: 0, podiums: 0, fastest: 0, credits: 0, titles: 0, bestRank: 99 }
    };
  }

  function normalize(raw) {
    const d = defaultState();
    if (!raw || typeof raw !== 'object') return d;
    const num = function (v, min, max, def) {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
    };
    d.season = num(raw.season, 1, 99, 1);
    d.round = num(raw.round, 0, ROUNDS.length, 0);
    d.credits = num(raw.credits, 0, 99999999, START_CREDITS);
    d.xp = num(raw.xp, 0, 99999999, 0);
    if (raw.upgrades && typeof raw.upgrades === 'object') {
      for (const u of UPGRADES) d.upgrades[u.id] = num(raw.upgrades[u.id], 0, 3, 0);
    }
    if (raw.points && typeof raw.points === 'object') {
      for (const id of DRIVER_IDS) d.points[id] = num(raw.points[id], 0, 999999, 0);
    }
    if (Array.isArray(raw.history)) {
      d.history = raw.history.filter(function (h) { return h && typeof h === 'object' && ROUNDS[h.round]; })
        .slice(0, ROUNDS.length)
        .map(function (h) {
          const order = Array.isArray(h.finishOrder)
            ? DRIVER_IDS.filter(function (id) { return h.finishOrder.indexOf(id) >= 0; })
            : [];
          return {
            round: Number(h.round) | 0, pos: num(h.pos, 1, 6, 6), points: num(h.points, 0, 99, 0),
            credits: num(h.credits, 0, 999999, 0), time: Number(h.time) || 0,
            fastest: !!h.fastest, clean: !!h.clean, finishOrder: order
          };
        });
    }
    if (Array.isArray(raw.seasons)) {
      d.seasons = raw.seasons.filter(function (s) { return s && typeof s === 'object'; })
        .slice(-30)
        .map(function (s) {
          return {
            season: num(s.season, 1, 999, 1), pos: num(s.pos, 1, 6, 6),
            points: num(s.points, 0, 9999, 0), credits: num(s.credits, 0, 999999, 0),
            xp: num(s.xp, 0, 999999, 0), champion: !!s.champion
          };
        });
    }
    if (raw.stats && typeof raw.stats === 'object') {
      const s = raw.stats;
      d.stats = {
        races: num(s.races, 0, 99999, 0), wins: num(s.wins, 0, 99999, 0),
        podiums: num(s.podiums, 0, 99999, 0), fastest: num(s.fastest, 0, 99999, 0),
        credits: num(s.credits, 0, 99999999, 0), titles: num(s.titles, 0, 999, 0),
        bestRank: num(s.bestRank, 1, 99, 99)
      };
    }
    return d;
  }

  function levelInfo(xp) {
    const value = Math.max(0, Number(xp) || 0);
    let idx = 0;
    for (let i = 0; i < LEVELS.length; i++) if (value >= LEVELS[i].xp) idx = i;
    const cur = LEVELS[idx].xp;
    const hasNext = idx + 1 < LEVELS.length;
    const next = hasNext ? LEVELS[idx + 1].xp : null;
    const pct = hasNext ? U.clamp((value - cur) / (next - cur), 0, 1) : 1;
    return { level: idx + 1, title: LEVELS[idx].title, cur: cur, next: next, pct: pct, max: !hasNext };
  }

  function currentRound(career) {
    return career && career.round >= 0 && career.round < ROUNDS.length ? ROUNDS[career.round] : null;
  }

  function driverName(id) {
    if (id === 'player') return 'SEN';
    const o = OPPONENTS.find(function (x) { return x.id === id; });
    return o ? o.name : id;
  }

  function driverIdForCar(car) {
    if (car.isPlayer) return 'player';
    const o = OPPONENTS[(car.id | 0) - 1];
    if (o) return o.id;
    const byName = OPPONENTS.find(function (x) { return x.name === car.name; });
    return byName ? byName.id : 'turan';
  }

  // Puan sıralaması: puan → etapa birincilikleri → sabit sürücü sırası.
  function standings(career) {
    const wins = {};
    for (const id of DRIVER_IDS) wins[id] = 0;
    for (const h of career.history) {
      if (h.finishOrder && h.finishOrder[0] && wins[h.finishOrder[0]] != null) wins[h.finishOrder[0]]++;
    }
    const rows = DRIVER_IDS.map(function (id, order) {
      return { id: id, name: driverName(id), points: career.points[id] || 0, wins: wins[id], isPlayer: id === 'player', order: order };
    });
    rows.sort(function (a, b) {
      return (b.points - a.points) || (b.wins - a.wins) || (a.order - b.order);
    });
    const leader = rows.length ? rows[0].points : 0;
    rows.forEach(function (r, i) { r.pos = i + 1; r.gap = leader - r.points; });
    return rows;
  }

  function neutralTune() {
    return { power: 1, grip: 1, drain: 1, nitroRegen: 1, boost: 1, brake: 1 };
  }

  function tuneFor(career) {
    const u = (career && career.upgrades) || {};
    const e = U.clamp((u.engine | 0), 0, 3), g = U.clamp((u.grip | 0), 0, 3);
    const n = U.clamp((u.nitro | 0), 0, 3), b = U.clamp((u.brake | 0), 0, 3);
    return {
      power: 1 + 0.04 * e, grip: 1 + 0.035 * g,
      drain: 1 - 0.12 * n, nitroRegen: 1 + 0.15 * n, boost: 1 + 0.04 * n,
      brake: 1 + 0.08 * b
    };
  }

  function buyUpgrade(career, id) {
    const meta = UPGRADES.find(function (u) { return u.id === id; });
    if (!meta) return false;
    const lvl = career.upgrades[id] | 0;
    if (lvl >= 3) return false;
    const cost = UPGRADE_COSTS[lvl];
    if (career.credits < cost) return false;
    career.credits -= cost;
    career.upgrades[id] = lvl + 1;
    return true;
  }

  function newSeason(career) {
    if (career.round < ROUNDS.length) return false;
    career.season += 1;
    career.round = 0;
    for (const id of DRIVER_IDS) career.points[id] = 0;
    career.history = [];
    return true;
  }

  // Bir etabı sonuçlandırır: puanları, kredileri, tecrübeyi, istatistikleri ve sezon sonu ödüllerini işler.
  function awardRound(career, roundIdx, finishOrder, opts) {
    const round = ROUNDS[roundIdx];
    if (!round) return null;
    opts = opts || {};
    // Sıralamayı tüm sürücüleri kapsayacak şekilde doğrula (eksikler sona eklenir).
    const order = [];
    for (const id of (finishOrder || [])) if (DRIVER_IDS.indexOf(id) >= 0 && order.indexOf(id) < 0) order.push(id);
    for (const id of DRIVER_IDS) if (order.indexOf(id) < 0) order.push(id);
    const pos = Math.max(0, order.indexOf('player'));
    const points = POINTS[pos] || 0;
    const baseCredits = Math.round((CREDITS[pos] || 0) * round.mult / 10) * 10;
    const bonuses = [];
    let bonusCredits = 0, bonusXp = 0;
    if (opts.fastest) {
      bonuses.push({ key: 'fastest', label: 'En hızlı tur', credits: FASTEST_CREDITS, xp: FASTEST_XP });
      bonusCredits += FASTEST_CREDITS; bonusXp += FASTEST_XP;
    }
    if (opts.clean) {
      bonuses.push({ key: 'clean', label: 'Temiz yarış', credits: CLEAN_CREDITS, xp: CLEAN_XP });
      bonusCredits += CLEAN_CREDITS; bonusXp += CLEAN_XP;
    }

    // Etap puanlarını tüm sürücülere dağıt.
    order.forEach(function (id, i) {
      if (Object.prototype.hasOwnProperty.call(career.points, id)) career.points[id] += POINTS[i] || 0;
    });

    const xpGained = (XP_TABLE[pos] || 0) + bonusXp;
    const lvlBefore = levelInfo(career.xp).level;
    career.xp += xpGained;
    const lvlAfter = levelInfo(career.xp).level;
    const levelBonus = Math.max(0, lvlAfter - lvlBefore) * LEVEL_STEP_BONUS;
    const creditsGained = baseCredits + bonusCredits + levelBonus;
    career.credits += creditsGained;

    const st = career.stats;
    st.races += 1;
    if (pos === 0) st.wins += 1;
    if (pos < 3) st.podiums += 1;
    if (opts.fastest) st.fastest += 1;
    st.credits += creditsGained;

    career.history.push({
      round: roundIdx, pos: pos + 1, points: points, credits: creditsGained,
      time: Number(opts.time) || 0, fastest: !!opts.fastest, clean: !!opts.clean,
      finishOrder: order.slice()
    });
    career.round = roundIdx + 1;

    let seasonDone = false, seasonPos = 0, champion = false;
    let seasonBonus = 0, seasonXpBonus = 0, seasonLevelBonus = 0;
    if (career.round >= ROUNDS.length) {
      seasonDone = true;
      const finalTable = standings(career);
      const me = finalTable.find(function (r) { return r.id === 'player'; });
      seasonPos = me ? me.pos : 6;
      const sb = SEASON_BONUS[seasonPos - 1] || SEASON_BONUS[SEASON_BONUS.length - 1];
      seasonBonus = sb.credits; seasonXpBonus = sb.xp;
      const lb = levelInfo(career.xp).level;
      career.xp += seasonXpBonus;
      const la = levelInfo(career.xp).level;
      seasonLevelBonus = Math.max(0, la - lb) * LEVEL_STEP_BONUS;
      career.credits += seasonBonus + seasonLevelBonus;
      st.credits += seasonBonus + seasonLevelBonus;
      champion = seasonPos === 1;
      if (champion) st.titles += 1;
      st.bestRank = Math.min(st.bestRank || 99, seasonPos);
      const playerPts = me ? me.points : 0;
      career.seasons.push({
        season: career.season, pos: seasonPos, points: playerPts,
        credits: seasonBonus + seasonLevelBonus, xp: seasonXpBonus, champion: champion
      });
    }

    const table = standings(career);
    const meNow = table.find(function (r) { return r.id === 'player'; });
    return {
      roundIdx: roundIdx, roundNo: roundIdx + 1, totalRounds: ROUNDS.length, roundName: round.name,
      pos: pos + 1, points: points, baseCredits: baseCredits, credits: creditsGained,
      xp: xpGained, bonuses: bonuses, levelBefore: lvlBefore, levelAfter: lvlAfter,
      levelBonus: levelBonus, levelTitle: levelInfo(career.xp).title,
      rank: meNow ? meNow.pos : 6, seasonPoints: meNow ? meNow.points : 0, seasonDone: seasonDone,
      season: career.season, seasonPos: seasonPos, seasonBonus: seasonBonus, seasonXpBonus: seasonXpBonus,
      seasonLevelBonus: seasonLevelBonus, champion: champion
    };
  }

  /* ================= Arayüz ================= */
  const SHORT_ENV = { '17': 'Gün batımı', '12': 'Öğle', '23': 'Gece', '6': 'Şafak' };
  const WEATHER_LABEL = { clear: 'Açık', rain: 'Yağmur', storm: 'Fırtına', snow: 'Kar' };

  function envLabel(round) {
    return (SHORT_ENV[round.time] || 'Özel') + ' · ' + (WEATHER_LABEL[round.weather] || 'Açık');
  }

  const UI = {
    game: null, hub: null, bodyEl: null, tab: 'overview', ready: false, justBought: null,

    init(game) {
      if (this.ready) { this.game = game; return; }
      this.game = game;
      this.hub = document.getElementById('career-hub');
      this.bodyEl = document.getElementById('ch-body');
      if (!this.hub || !this.bodyEl) return;
      const self = this;
      this.hub.addEventListener('click', function (e) { self._onClick(e); });
      this.hub.addEventListener('change', function (e) {
        if (e.target && e.target.id === 'career-car-select') self._onCar(e.target.value);
      });
      this.ready = true;
      this.refresh(game);
    },

    setTab(tab) {
      if (tab) this.tab = tab;
      if (this.bodyEl) this.bodyEl.scrollTop = 0;
      if (this.ready) this.refresh(this.game);
    },

    _onClick(e) {
      const game = this.game;
      if (!game || !game.career) return;
      const tabBtn = e.target.closest ? e.target.closest('[data-career-tab]') : null;
      if (tabBtn) {
        const tab = tabBtn.getAttribute('data-career-tab');
        if (tab && tab !== this.tab) {
          game.audio.unlock(); game.audio.click();
          this.tab = tab;
          if (this.bodyEl) this.bodyEl.scrollTop = 0;
          this.refresh(game);
        }
        return;
      }
      const actEl = e.target.closest ? e.target.closest('[data-career-action]') : null;
      if (!actEl) return;
      const act = actEl.getAttribute('data-career-action');
      if (act === 'start') {
        if (game.worldBusy) return;
        game.startCareerRound();
      } else if (act === 'new-season') {
        if (game.worldBusy) return;
        if (newSeason(game.career)) {
          game.settings.career = game.career;
          game._save();
          game.audio.unlock(); game.audio.click();
          this.tab = 'overview';
          if (this.bodyEl) this.bodyEl.scrollTop = 0;
          this.refresh(game);
          game._syncCareerMenuWorld();
        }
      } else if (act === 'upgrade') {
        if (game.worldBusy) return;
        const id = actEl.getAttribute('data-up');
        if (buyUpgrade(game.career, id)) {
          game.settings.career = game.career;
          game._save();
          game.audio.unlock(); game.audio.click();
          this.justBought = id;
          this.refresh(game);
        }
      }
    },

    _onCar(id) {
      const game = this.game;
      if (!game || game.state !== 'MENU' || game.worldBusy) return;
      if (!NR.fleet.some(function (c) { return c.id === id; })) return;
      game.settings.car = id;
      const sel = document.getElementById('car-select');
      if (sel) sel.value = id;
      game.audio.unlock(); game.audio.click();
      game._changeCar();
      game._save();
      this.refresh(game);
    },

    _quickUpgrades(career) {
      let n = 0;
      for (const u of UPGRADES) {
        const lvl = career.upgrades[u.id] | 0;
        if (lvl < 3 && career.credits >= UPGRADE_COSTS[lvl]) n++;
      }
      return n;
    },

    refresh(game) {
      if (!this.ready) { this.game = game || this.game; return; }
      game = game || this.game;
      if (!game || !game.career) return;
      const career = game.career;

      // Sekme durumu
      this.hub.querySelectorAll('[data-career-tab]').forEach(function (b) {
        const on = b.getAttribute('data-career-tab') === UI.tab;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', String(on));
      });
      const upDot = this.hub.querySelector('.ch-tab-dot');
      if (upDot) upDot.classList.toggle('show', this._quickUpgrades(career) > 0 && this.tab !== 'garage');

      // Sürücü özeti
      const lv = levelInfo(career.xp);
      const setText = function (id, text) { const el = document.getElementById(id); if (el) el.textContent = text; };
      setText('ch-lvl', String(lv.level));
      setText('ch-level', lv.title);
      setText('ch-xp-text', lv.max ? 'MAKSİMUM SEVİYE' : fmt(career.xp - lv.cur) + ' / ' + fmt(lv.next - lv.cur) + ' TP');
      setText('ch-credits', fmt(career.credits) + ' KR');
      setText('ch-season', 'SEZON ' + career.season);
      const fill = document.getElementById('ch-xp-fill');
      if (fill) fill.style.width = Math.round(lv.pct * 100) + '%';

      // Sekme içeriği
      const st = this.bodyEl.scrollTop;
      if (this.tab === 'garage') this.bodyEl.innerHTML = this._renderGarage(game, career);
      else if (this.tab === 'standings') this.bodyEl.innerHTML = this._renderStandings(game, career);
      else this.bodyEl.innerHTML = this._renderOverview(game, career);
      this.bodyEl.scrollTop = st;
      this.justBought = null;

      this.syncShowcase(game);
    },

    syncShowcase(game) {
      const label = document.getElementById('showcase-label');
      const title = document.getElementById('showcase-name');
      const sub = document.getElementById('showcase-car');
      if (!label || !title || !sub) return;
      if (game && game.settings.playMode === 'career' && game.career) {
        const next = currentRound(game.career);
        label.textContent = 'KARİYER · SEZON ' + game.career.season;
        const titleText = next ? next.name : 'Sezon Tamamlandı';
        const subText = next
          ? NR.maps[next.map].name + ' · ' + next.laps + ' tur · ' + NR.CFG.difficulties[next.difficulty].label
          : 'Kariyer özeti ve yeni sezon hazır';
        title.dataset.careerTitle = titleText;
        sub.dataset.careerSub = subText;
        title.textContent = titleText;
        sub.textContent = subText;
      } else {
        label.textContent = 'ROTA ÖNİZLEMESİ';
        delete title.dataset.careerTitle;
        delete sub.dataset.careerSub;
      }
      if (typeof NR.refreshMenuSummary === 'function') NR.refreshMenuSummary();
    },

    _arrow() {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15m-7-7 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    },

    _trophy() {
      return '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M20 8h24v5h9v6c0 8.4-5.4 14.4-12.8 15.8C38 38 35 39.6 33 40v7h9v6H22v-6h9v-7c-2-.4-5-2-7.2-5.2C16.4 33.4 11 27.4 11 19v-6h9V8Zm-3 11v0c0 5 2.8 9 6.4 10.6C22.2 24.4 21 20 20.6 15H17v4Zm27 0h-3.6c-.4 5-1.6 9.4-2.8 14.6C44.2 32 47 28 47 19v-4h-3v4Z" fill="currentColor"/></svg>';
    },

    _renderOverview(game, career) {
      const next = currentRound(career);
      if (!next) return this._renderSeasonDone(game, career);
      const idx = career.round;
      const diff = NR.CFG.difficulties[next.difficulty];
      const baseWin = Math.round(CREDITS[0] * next.mult / 10) * 10;
      let steps = '';
      for (let i = 0; i < ROUNDS.length; i++) {
        const r = ROUNDS[i];
        const done = i < idx;
        const cur = i === idx;
        const res = career.history.find(function (h) { return h.round === i; });
        const cls = done ? 'done' : cur ? 'next' : 'todo';
        const mark = done && res ? res.pos + '.' : String(i + 1);
        steps += '<div class="ch-step ' + cls + '" title="' + r.name + '">' +
          '<span class="ch-step-dot">' + mark + '</span>' +
          '<span class="ch-step-name">' + r.short + '</span></div>';
      }
      const num = (idx + 1 < 10 ? '0' : '') + (idx + 1);
      return '' +
        '<div class="ch-round-card">' +
          '<span class="ch-big-no" aria-hidden="true">' + num + '</span>' +
          '<div class="ch-round-head">' +
            '<span class="ch-pill">ETAP ' + (idx + 1) + ' / ' + ROUNDS.length + '</span>' +
            '<span class="ch-tags">' + diff.label + ' · ' + next.laps + ' TUR</span>' +
          '</div>' +
          '<h3>' + next.name + '</h3>' +
          '<p class="ch-brief">' + next.brief + '</p>' +
          '<div class="ch-meta">' +
            '<span class="ch-chip">' + NR.maps[next.map].name + '</span>' +
            '<span class="ch-chip">' + envLabel(next) + '</span>' +
            '<span class="ch-chip">1. sıra ' + fmt(baseWin) + ' KR</span>' +
          '</div>' +
        '</div>' +
        '<div class="ch-payout">' +
          '<span><b>+' + POINTS[0] + ' puan</b> etap zaferi</span>' +
          '<span>En hızlı tur <b>+200 KR</b></span>' +
          '<span>Temiz yarış <b>+250 KR</b></span>' +
        '</div>' +
        '<div class="ch-cal">' +
          '<div class="ch-cal-head"><span>SEZON ' + career.season + ' TAKVİMİ</span><span>' + idx + ' / ' + ROUNDS.length + ' tamamlandı</span></div>' +
          '<div class="ch-steps">' + steps + '</div>' +
        '</div>' +
        '<button type="button" class="ch-cta btn-primary" data-career-action="start">' +
          '<span><b>YARIŞA ÇIK</b><small>Etap ' + (idx + 1) + ' · ' + next.name + '</small></span>' +
          this._arrow() +
        '</button>';
    },

    _renderSeasonDone(game, career) {
      const table = standings(career);
      const me = table.find(function (r) { return r.id === 'player'; }) || table[0];
      const rank = me.pos;
      const champion = rank === 1;
      const lastSeason = career.seasons[career.seasons.length - 1];
      const bonus = lastSeason ? lastSeason.credits : 0;
      const title = champion ? 'ŞAMPİYON!' : rank + '. SIRADA';
      const note = champion
        ? 'Sezon boyunca en hızlı ve en tutarlı sürücü sen oldun. Kupa senin!'
        : 'Sezonu ' + rank + '. sırada bitirdin. Aracını geliştir, gelecek sezon zirveyi hedefle.';
      return '' +
        '<div class="ch-season-card' + (champion ? ' champion' : '') + '">' +
          '<div class="ch-round-head">' +
            '<span class="ch-pill">SEZON ' + career.season + ' TAMAMLANDI</span>' +
            '<span class="ch-tags">' + career.stats.titles + ' ŞAMPİYONLUK</span>' +
          '</div>' +
          '<div class="ch-season-main">' +
            '<div class="ch-trophy">' + this._trophy() + '</div>' +
            '<div class="ch-season-copy">' +
              '<span class="ch-k">' + (champion ? 'SÜRÜCÜLER ŞAMPİYONU' : 'SEZON SONU SIRALAMASI') + '</span>' +
              '<h3>' + title + '</h3>' +
              '<p>' + note + '</p>' +
            '</div>' +
          '</div>' +
          '<div class="ch-season-stats">' +
            '<div><span>TOPLAM PUAN</span><b>' + me.points + '</b></div>' +
            '<div><span>SEZON ÖDÜLÜ</span><b>+' + fmt(bonus) + ' KR</b></div>' +
            '<div><span>KARİYER ŞAMPİYONLUĞU</span><b>' + career.stats.titles + '</b></div>' +
          '</div>' +
        '</div>' +
        '<p class="ch-season-note">Sezon ödülü ve seviye primi kredine eklendi. Geliştirmelerin, kredilerin ve tecrüben yeni sezona taşınır.</p>' +
        '<button type="button" class="ch-cta btn-primary" data-career-action="new-season">' +
          '<span><b>YENİ SEZONA BAŞLA</b><small>Sezon ' + (career.season + 1) + ' · Rakipler daha güçlü</small></span>' +
          this._arrow() +
        '</button>';
    },

    _renderGarage(game, career) {
      const cars = NR.fleet.map(function (c) {
        return '<option value="' + c.id + '"' + (c.id === game.settings.car ? ' selected' : '') + '>' + c.name + ' · ' + c.type + '</option>';
      }).join('');
      const self = this;
      const cards = UPGRADES.map(function (u) {
        const lvl = career.upgrades[u.id] | 0;
        const maxed = lvl >= 3;
        const cost = maxed ? 0 : UPGRADE_COSTS[lvl];
        const afford = !maxed && career.credits >= cost;
        const pips = '<i class="' + (lvl > 0 ? 'on' : '') + '"></i><i class="' + (lvl > 1 ? 'on' : '') + '"></i><i class="' + (lvl > 2 ? 'on' : '') + '"></i>';
        const effect = '<span>Şimdi</span><b>' + (lvl ? u.effect(lvl) : 'Standart') + '</b>' +
          (maxed ? '<span class="ch-max">MAKS</span>' : '<span>Sonraki</span><b>' + u.effect(lvl + 1) + '</b>');
        const btn = maxed
          ? 'MAKSİMUM SEVİYE'
          : 'GELİŞTİR <span>' + fmt(cost) + ' KR</span>';
        return '<div class="ch-up' + (afford ? ' can' : '') + (maxed ? ' maxed' : '') + (self.justBought === u.id ? ' bought' : '') + '">' +
          '<div class="ch-up-head">' +
            '<span class="ch-up-ico">' + u.icon + '</span>' +
            '<div class="ch-up-name"><strong>' + u.name + '</strong><span>Seviye ' + lvl + ' / 3</span></div>' +
            '<div class="ch-pips" aria-hidden="true">' + pips + '</div>' +
          '</div>' +
          '<p class="ch-up-desc">' + u.desc + '</p>' +
          '<div class="ch-up-effect">' + effect + '</div>' +
          '<button type="button" class="ch-up-btn" data-career-action="upgrade" data-up="' + u.id + '"' + (afford ? '' : ' disabled') + '>' + btn + '</button>' +
        '</div>';
      }).join('');
      const totalLvl = (career.upgrades.engine | 0) + (career.upgrades.grip | 0) + (career.upgrades.nitro | 0) + (career.upgrades.brake | 0);
      return '' +
        '<div class="ch-car-row">' +
          '<label for="career-car-select">ARAÇ</label>' +
          '<select id="career-car-select" class="world-select" aria-label="Kariyer aracı">' + cars + '</select>' +
          '<span class="ch-up-total" title="Toplam geliştirme seviyesi">' + totalLvl + ' / 12</span>' +
        '</div>' +
        '<div class="ch-up-grid">' + cards + '</div>' +
        '<p class="ch-garage-note">Geliştirmeler yalnızca Kariyer yarışlarında etkilidir ve tüm araçlarda geçerlidir.</p>';
    },

    _driverColor(game, id) {
      if (id === 'player') {
        const def = NR.fleet.find(function (c) { return c.id === game.settings.car; }) || NR.fleet[0];
        return U.hexToCss(def.color);
      }
      const idx = OPPONENTS.findIndex(function (o) { return o.id === id; });
      const drv = NR.CFG.drivers[idx];
      return U.hexToCss(drv ? drv.color : 0x8fa3bd);
    },

    _renderStandings(game, career) {
      const table = standings(career);
      const self = this;
      const rows = table.map(function (r) {
        return '<div class="ch-stand-row' + (r.isPlayer ? ' me' : '') + '">' +
          '<span class="ch-stand-pos">' + r.pos + '</span>' +
          '<span class="ch-stand-dot" style="background:' + self._driverColor(game, r.id) + '"></span>' +
          '<span class="ch-stand-name">' + r.name + '</span>' +
          '<span class="ch-stand-gap">' + (r.gap === 0 ? 'LİDER' : '-' + r.gap) + '</span>' +
          '<span class="ch-stand-pts">' + r.points + '</span>' +
        '</div>';
      }).join('');
      const done = career.round >= ROUNDS.length;
      const champ = done && table[0] && table[0].isPlayer;
      const banner = done
        ? '<div class="ch-champ-banner' + (champ ? ' champion' : '') + '"><span>' + (champ ? 'SÜRÜCÜLER ŞAMPİYONU' : 'SEZON LİDERİ · ' + table[0].name) + '</span><b>' +
            (champ ? 'Sezon ' + career.season + ' şampiyonu sensin!' : 'Sezon ' + career.season + ' lideri ' + table[0].name) + '</b></div>'
        : '';
      let history = '';
      if (career.history.length) {
        history = '<div class="ch-history">' +
          '<div class="ch-cal-head"><span>ETAP SONUÇLARIN</span><span>' + career.history.length + ' / ' + ROUNDS.length + '</span></div>' +
          career.history.map(function (h) {
            const r = ROUNDS[h.round];
            return '<div class="ch-hist-row">' +
              '<span class="ch-hist-no">' + (h.round + 1) + '</span>' +
              '<strong>' + (r ? r.name : 'Etap') + '</strong>' +
              '<em>' + h.pos + '. sıra</em>' +
              '<b>+' + h.points + ' p</b>' +
            '</div>';
          }).join('') +
        '</div>';
      } else {
        history = '<p class="ch-empty">İlk etabı tamamladığında sonuçların burada listelenecek.</p>';
      }
      return '' +
        banner +
        '<div class="ch-board">' +
          '<div class="ch-board-head"><span>#</span><span></span><span>SÜRÜCÜ</span><span>FARK</span><span>PUAN</span></div>' +
          rows +
        '</div>' +
        history;
    }
  };

  NR.Career = {
    ROUNDS: ROUNDS, POINTS: POINTS, CREDITS: CREDITS, OPPONENTS: OPPONENTS, DRIVER_IDS: DRIVER_IDS,
    UPGRADES: UPGRADES, UPGRADE_COSTS: UPGRADE_COSTS, LEVELS: LEVELS,
    CLEAN_DAMAGE: CLEAN_DAMAGE, CLEAN_CREDITS: CLEAN_CREDITS, FASTEST_CREDITS: FASTEST_CREDITS,
    normalize: normalize, levelInfo: levelInfo, currentRound: currentRound,
    driverIdForCar: driverIdForCar, standings: standings, neutralTune: neutralTune, tuneFor: tuneFor,
    buyUpgrade: buyUpgrade, newSeason: newSeason, awardRound: awardRound, fmt: fmt
  };
  NR.CareerUI = UI;
})();
