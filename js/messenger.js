/* ============================================================
   감사 시즌 2026 — 메신저 (messenger.js)
   ------------------------------------------------------------
   장면과 장면 사이에 끼어드는 대화. 무엇을 보여 줄지는 js/story.js 가 정하고
   이 파일은 그리기만 한다.

     MESSENGER.play(beats, S, { onChoice(beat, i) → 결과, onSeen(beat), onDone() })

   생김새는 사내 PC 메신저 — 창 제목줄 · 내 프로필 · 대화방 목록(미리보기 · 시각 · 안 읽음) ·
   방 머리(인원) · 말풍선 옆 시각과 안 읽은 사람 수 · 입력창. 고른 답장은 입력창에 쳐진 뒤 보내진다.
   대면(talk)은 메신저가 아니라 장소 · 녹취 화면으로 그린다.

   조작  Enter · Space  입력 중이면 끝까지 넘기기 / 다 나왔으면 다음
         1 · 2 · 3      답장 고르기
         Esc            대화 건너뛰기 (고르지 않은 선택은 그냥 지나간다)
   ============================================================ */
(function (global) {
  'use strict';

  var FX = global.FX, STORY = global.STORY, ART = global.ART;
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function cast(k) { return (global.CAST || {})[k] || { name: k, role: '' }; }
  function signed(n) { return n > 0 ? '+' + n : '−' + Math.abs(n); }

  var TEAM = ['partner', 'manager', 'assoc', 'kyuri'];   // 감사팀 방 사람들
  var isOpen = false;

  // '11. 13. (목) 18:40' → { day: '11월 13일 목요일', hm: '오후 6:40' }
  function when(t) {
    var m = /(\d+)\.\s*(\d+)\.\s*\((.)\)\s*(\d+):(\d+)/.exec(t || '');
    if (!m) return { day: t || '', hm: '' };
    var h = +m[4], ap = h < 12 ? '오전' : '오후', h12 = h % 12 || 12;
    return { day: m[1] + '월 ' + m[2] + '일 ' + m[3] + '요일', hm: ap + ' ' + h12 + ':' + m[5] };
  }
  // 방 사진 — 감사팀은 네 사람을 2×2 로 묶는다
  function roomAv(b, cls) {
    if (b.room === 'team') return '<span class="rv-grp ' + (cls || '') + '">' + TEAM.map(function (w) { return ART.face(w, null, 'av'); }).join('') + '</span>';
    if (b.room === 'talk') return '<span class="rv-ic ' + (cls || '') + '">대면</span>';
    return '<span class="rv-one ' + (cls || '') + '">' + ART.face(b.who, null, 'av') + '</span>';
  }
  function members(b) { return b.room === 'team' ? TEAM.length : b.room === 'talk' ? 0 : 2; }
  function roomSub(b) {
    if (b.room === 'team') return TEAM.map(function (w) { return cast(w).name; }).join(' · ');
    var c = cast(b.who);
    return c.role + (c.org ? ' · ' + c.org : '');
  }

  function play(beats, S, opt) {
    opt = opt || {};
    beats = (beats || []).filter(Boolean);
    if (!beats.length) { if (opt.onDone) opt.onDone(); return; }
    isOpen = true;
    // 대화마다 「나」가 누구인지 — 없으면 방금 끝낸 장면의 시점
    function povOf(b) { return b.pov || (global.SEASON && S.seat ? global.SEASON.povOf(S.seat) : 'manager'); }
    function mine(m, b) { return m.from === 'me' || (!!m.from && m.from === povOf(b)); }
    function preview(b) {
      var ms = b.msgs.filter(function (m) { return m.t && m.from; });
      var m = ms.length ? ms[ms.length - 1] : null;
      return m ? (mine(m, b) ? '나: ' : '') + m.t : '';
    }

    // 지난 대화방 (이번 대화 말고 이미 이야기한 방) — 마지막 줄을 미리보기로
    var past = [], seenRoom = {};
    beats.forEach(function (b) { seenRoom[b.room + '|' + b.name] = 1; });
    (S.story.chat || []).slice().reverse().forEach(function (m) {
      var k = m.room + '|' + m.name;
      if (seenRoom[k] || m.room === 'talk') return;
      seenRoom[k] = 1;
      if (past.length < 5) past.push(m);
    });

    var el = document.createElement('div');
    el.className = 'overlay msg-o';
    el.innerHTML =
      '<div class="msg-bg"></div>' +
      '<div class="msgr" role="dialog" aria-label="메신저">' +
        '<header class="mw-bar"><span class="mw-app"><i></i>세종 메신저</span><span class="mw-k" id="mw-k"></span>' +
          '<button type="button" class="mw-skip" data-act="skip">건너뛰기 <kbd>Esc</kbd></button></header>' +
        '<div class="mw-in">' +
          '<aside class="msgr-rail">' +
            '<div class="mr-me" id="mr-me"></div>' +
            '<div class="mr-sec"><b>대화</b><span id="mr-cnt"></span></div>' +
            '<ul class="mr-list" id="mr-now"></ul>' +
            (past.length ? '<div class="mr-sec"><b>지난 대화</b></div><ul class="mr-list past">' + past.map(function (m) {
              var who = /^dm:/.test(m.room) ? m.room.slice(3) : null;
              var b0 = { room: m.room, who: who };
              return '<li>' + roomAv(b0, 'sm') + '<span class="mr-t"><b>' + esc(m.name) + '</b><span>' + esc(m.t || m.sys || '') + '</span></span>' +
                '<time>' + esc(when(m.time).hm) + '</time></li>';
            }).join('') + '</ul>' : '') +
          '</aside>' +
          '<section class="msgr-main"><header class="mm-h" id="mm-h"></header>' +
            '<div class="mm-place" id="mm-place"></div>' +
            '<div class="mm-body" id="mm-body" aria-live="polite"></div>' +
            '<div class="mm-pick" id="mm-pick"></div>' +
            '<footer class="mm-f"><div class="mm-in" id="mm-in"><span class="ph">메시지 입력</span></div>' +
              '<button type="button" class="mm-send" id="mm-send" tabindex="-1" disabled>전송</button></footer>' +
          '</section>' +
        '</div>' +
      '</div>';
    document.body.appendChild(el);
    var $ = function (s) { return el.querySelector(s); };
    var body = $('#mm-body'), pick = $('#mm-pick'), inBox = $('#mm-in'), send = $('#mm-send');

    var bi = 0, queue = [], timer = null, fast = false, state = 'idle', last = null, typingEl = null, pending = null, typeT = null;

    function drawRail() {
      $('#mr-now').innerHTML = beats.map(function (b, i) {
        var unread = i > bi ? b.msgs.filter(function (m) { return m.from && !mine(m, b); }).length : 0;
        var pv = i <= bi ? preview(b) : ((b.msgs.filter(function (m) { return m.from && !mine(m, b); })[0] || {}).t || '');
        return '<li class="' + (i === bi ? 'on' : i < bi ? 'read' : 'new') + '">' + roomAv(b, 'sm') +
          '<span class="mr-t"><b>' + esc(b.room === 'talk' ? '대면 · ' + b.name : b.name) +
            (members(b) > 2 ? '<em>' + members(b) + '</em>' : '') + '</b><span>' + esc(i === bi && state !== 'next' ? '' : pv) + '</span></span>' +
          '<span class="mr-r"><time>' + esc(when(b.time).hm) + '</time>' + (unread ? '<i class="mr-u">' + unread + '</i>' : '') + '</span></li>';
      }).join('');
      var n = beats.length - bi - 1;
      $('#mr-cnt').textContent = n > 0 ? '안 읽은 방 ' + n : '';
    }

    function startBeat(i) {
      var b = beats[i];
      bi = i; last = null; fast = false;
      el.querySelector('.msg-bg').style.backgroundImage = 'url(' + ART.sceneSrc(b.bg) + ')';
      var talk = b.mode === 'talk';
      el.classList.toggle('talk', talk);
      var pv = povOf(b), pc = cast(pv), w = when(b.time);
      $('#mr-me').innerHTML = ART.face(pv, null, 'av') + '<span><b>' + esc(pc.name) + '</b>' + esc(pc.role) + '</span><em>나의 시점</em>';
      $('#mw-k').textContent = w.day + ' ' + w.hm;
      $('#mm-h').innerHTML = (talk
        ? '<div class="mm-t"><span class="rv-ic">대면</span><div><b>' + esc(b.name) + '</b><span>얼굴을 보고 나누는 이야기 · 기록</span></div></div>'
        : '<div class="mm-t">' + roomAv(b) + '<div><b>' + esc(b.name) + (members(b) > 2 ? '<em>' + members(b) + '</em>' : '') + '</b>' +
            '<span>' + esc(roomSub(b)) + '</span></div></div>') +
        '<span class="mm-pov">' + ART.face(pv, null, 'av') + '<b>' + esc(pc.name) + '</b><em>나의 시점</em></span>';
      // 대면 — 그 자리의 사진 · 시각
      $('#mm-place').innerHTML = talk ? '<span class="pl-ph" style="background-image:url(' + ART.sceneSrc(b.bg) + ')"></span>' +
        '<span class="pl-t"><b>' + esc(b.name) + '</b><time>' + esc(w.day + ' ' + w.hm) + '</time></span>' : '';
      body.innerHTML = talk ? '' : '<div class="m-day"><span>' + esc(w.day) + '</span></div>';
      pick.innerHTML = '';
      setInput('');
      drawRail();
      queue = b.msgs.slice();
      state = 'typing';
      FX.play(i ? 'whoosh' : 'msg');
      pump();
    }

    function delay(m) { return Math.max(420, Math.min(1250, 260 + String(m.t || '').length * 30)); }

    function pump() {
      clearTimeout(timer);
      if (!queue.length) return settle();
      var m = queue.shift();
      if (m.from && !mine(m, beats[bi]) && !fast) {
        showTyping(m.from);
        pending = m;
        timer = setTimeout(function () { pending = null; hideTyping(); render(m); pump(); }, delay(m));
      } else {
        render(m);
        timer = setTimeout(pump, fast ? 0 : (m.verdict ? 700 : m.fx ? 380 : 180));
      }
    }

    function showTyping(from) {
      hideTyping();
      var cont = last === from;
      typingEl = document.createElement('div');
      typingEl.className = 'm-row typing' + (cont ? ' cont' : '');
      typingEl.innerHTML = (cont ? '<span class="m-gap"></span>' : ART.face(from, null, 'av')) +
        '<div class="m-col">' + (cont ? '' : '<span class="m-n">' + esc(cast(from).name) + '</span>') +
        '<div class="m-line"><span class="m-b"><i></i><i></i><i></i></span></div></div>';
      body.appendChild(typingEl);
      setInput('', cast(from).name + ' 님이 입력 중');
      scroll();
    }
    function hideTyping() { if (typingEl) { typingEl.remove(); typingEl = null; setInput(''); } }
    /* 끝까지 넘기기 — 입력 중이던 메시지부터 마저 보여 준다 */
    function rush() {
      fast = true;
      clearTimeout(timer);
      hideTyping();
      if (pending) { var m = pending; pending = null; render(m); }
      pump();
    }
    function scroll() { body.scrollTop = body.scrollHeight; }
    // 입력창 — 글이 있으면 글, 없으면 안내(입력 중 · 자리 표시)
    function setInput(text, hint) {
      inBox.innerHTML = text ? '<span class="tx">' + esc(text) + '</span><i class="caret"></i>' : '<span class="ph">' + esc(hint || '메시지 입력') + '</span>';
      inBox.classList.toggle('busy', !!hint);
      send.disabled = !text;
    }
    // 내가 보낸 말 — 남이 말하면 읽음으로
    function readMine() { body.querySelectorAll('.m-rd').forEach(function (r) { r.remove(); }); }

    function render(m) {
      var b = beats[bi], d = document.createElement('div'), hm = when(b.time).hm;
      var talk = b.mode === 'talk';
      if (m.verdict) {
        var v = m.verdict;
        d.className = 'm-verdict ' + (v.ok ? 'ok' : 'no');
        d.innerHTML = '<span class="mv-st">' + (v.ok ? '적정 판단' : '부적절') + '</span>' +
          '<div><b>' + esc(v.label) + '</b>' + (!v.ok && v.note ? '<small>' + esc(v.note) + '</small>' : '') + '</div>';
        FX.play(v.ok ? 'stampSm' : 'bad');
        last = null;
      } else if (m.fx) {
        d.className = 'm-fx';
        d.innerHTML = m.fx;
        last = null;
      } else if (m.sys) {
        d.className = 'm-sys';
        d.textContent = m.sys;
        STORY.log(S, b, m);
        last = null;
      } else if (mine(m, b)) {
        var rd = talk ? 0 : members(b) - 1;
        d.className = 'm-row me' + (last === 'me' ? ' cont' : '');
        d.innerHTML = '<div class="m-col">' + (talk ? '<span class="m-n">' + esc(cast(povOf(b)).name) + '</span>' : '') +
          '<div class="m-line"><span class="m-meta">' + (rd ? '<i class="m-rd">' + rd + '</i>' : '') + '<time class="m-tm">' + esc(hm) + '</time></span>' +
          '<span class="m-b">' + esc(m.t) + '</span></div></div>';
        STORY.log(S, b, { from: povOf(b), t: m.t, me: 1 });
        if (m.from !== 'me') FX.play('send');
        last = 'me';
      } else {
        var cont = last === m.from;
        readMine();
        d.className = 'm-row' + (cont ? ' cont' : '');
        d.innerHTML = (cont ? '<span class="m-gap"></span>' : ART.face(m.from, m.mood, 'av')) +
          '<div class="m-col">' + (cont ? '' : '<span class="m-n">' + esc(cast(m.from).name) + '<em>' + esc(cast(m.from).role) + '</em></span>') +
          '<div class="m-line"><span class="m-b' + (m.mood ? ' mood-' + m.mood : '') + '">' + esc(m.t) + '</span>' +
          '<span class="m-meta"><time class="m-tm">' + esc(hm) + '</time></span></div></div>';
        STORY.log(S, b, m);
        FX.play('msg');
        last = m.from;
      }
      body.appendChild(d);
      scroll();
    }

    function settle() {
      hideTyping();
      var b = beats[bi];
      if (b.choice && b._pick == null) return showChoices(b);
      state = 'next';
      drawRail();
      var more = bi < beats.length - 1;
      pick.innerHTML = '<div class="mp-next"><span>' + (more ? '다음 대화 · ' + esc(beats[bi + 1].room === 'talk' ? '대면 · ' + beats[bi + 1].name : beats[bi + 1].name) : '대화 끝') + '</span>' +
        '<button type="button" class="btn sm" data-act="next">' + (more ? '다음 대화' : '계속') + ' <kbd>Enter</kbd></button></div>';
      var nb = pick.querySelector('[data-act="next"]');
      if (nb) nb.focus({ preventScroll: true });
      requestAnimationFrame(scroll);          // 아래 칸이 늘어난 만큼 마지막 말이 가리지 않게
    }

    function showChoices(b) {
      state = 'choice';
      // 갈림길 — 고른 답장에 따라 다음 장면이 달라진다. 어디로 가는지 답장 밑에 적는다
      pick.innerHTML = '<div class="mc-h' + (b.fork ? ' fork' : '') + '">' + (b.fork ? '갈림길' + (b.forkOf > 1 ? ' ' + b.forkNo + ' / ' + b.forkOf : '') + ' · 고른 쪽으로 이야기가 갈린다' : '답장 고르기') + '</div>' +
        '<div class="mc-list' + (b.fork ? ' fork' : '') + '">' + b.choice.opts.map(function (o, i) {
          return '<button type="button" class="mc" data-i="' + i + '"><kbd>' + (i + 1) + '</kbd><span>' + esc(o.t) +
            (b.fork && o.to ? '<small>' + esc(o.to + (o.sub ? ' · ' + o.sub : '')) + '</small>' : '') + '</span></button>';
        }).join('') + '</div>';
      setInput('', '답장을 고르면 여기에 쳐진다');
      var first = pick.querySelector('.mc');
      if (first) first.focus({ preventScroll: true });
      requestAnimationFrame(scroll);
    }

    function fxHtml(r) {
      var chips = [];
      var d = r.delta || {};
      if (d.R) chips.push('<span class="' + (d.R > 0 ? 'up' : 'down') + '">신뢰 ' + signed(d.R) + '</span>');
      if (d.E) chips.push('<span class="' + (d.E > 0 ? 'up' : 'down') + '">감사증거 ' + signed(d.E) + '</span>');
      if (d.T) {
        var days = Math.round(d.T * (global.SEASON ? global.SEASON.DAY_RATE : 0.6));
        if (days) chips.push('<span class="down">기한 ' + signed(days) + '일</span>');
      }
      if (d.C) chips.push('<span class="' + (d.C > 0 ? 'warm' : 'cold') + '">회사 태도 ' + signed(d.C) + '</span>');
      (r.bonds || []).forEach(function (bd) {
        var nm = cast(bd.who).name;
        if (bd.from !== bd.to) chips.push('<span class="bd ' + (bd.d > 0 ? 'up' : 'down') + '">' + esc(nm) + ' · ' + esc(bd.from) + ' → ' + esc(bd.to) + '</span>');
        else chips.push('<span class="bd ' + (bd.d > 0 ? 'up' : 'down') + '">' + esc(nm) + (bd.d > 0 ? ' ▲' : ' ▼') + '</span>');
      });
      if (r.bonds && r.bonds.some(function (bd) { return bd.from !== bd.to; })) FX.play('bond');
      return chips.length ? chips.join('') : '';
    }

    // 고른 답장이 입력창에 쳐진 뒤 보내진다 (대면은 바로 말한다)
    function choose(i) {
      var b = beats[bi];
      if (state !== 'choice' || !b.choice || !b.choice.opts[i]) return;
      b._pick = i;
      state = 'sending';
      var text = b.choice.opts[i].t;
      pick.querySelectorAll('.mc').forEach(function (c, k) { c.disabled = true; c.classList.toggle('chosen', k === i); });
      var reduce = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (b.mode === 'talk' || reduce) return sent(b, i);
      var n = 0, step = Math.max(1, Math.ceil(text.length / 18));
      clearInterval(typeT);
      typeT = setInterval(function () {
        n = Math.min(text.length, n + step);
        setInput(text.slice(0, n));
        if (n % (step * 3) === 0) FX.play('type');
        if (n >= text.length) { clearInterval(typeT); setTimeout(function () { sent(b, i); }, 220); }
      }, 28);
    }
    function sent(b, i) {
      if (state === 'closed') return;
      state = 'typing';
      pick.innerHTML = '';
      setInput('');
      render({ from: 'me', t: b.choice.opts[i].t });
      FX.play('send');
      var r = opt.onChoice ? opt.onChoice(b, i) : STORY.choose(S, b, i);
      if (r && r.verdict) queue.push({ verdict: r.verdict });
      var fx = r ? fxHtml(r) : '';
      if (fx) queue.push({ fx: fx });
      ((r && r.reply) || []).forEach(function (m) { queue.push(m); });
      fast = false;
      timer = setTimeout(pump, 380);
    }

    function next() {
      if (state !== 'next') return;
      STORY.markSeen(S, beats[bi]);
      if (opt.onSeen) opt.onSeen(beats[bi]);
      if (bi < beats.length - 1) startBeat(bi + 1);
      else close();
    }

    function skipAll() {
      if (state === 'closed' || state === 'sending') return;
      clearTimeout(timer);
      // 갈림길은 건너뛸 수 없다 — 앞 대화만 넘기고 고르는 자리에서 멈춘다
      var fk = -1;
      beats.forEach(function (b, i) { if (fk < 0 && i >= bi && b.fork && b.choice && b._pick == null && !S.story.seen[b.id]) fk = i; });
      if (fk >= 0) {
        hideTyping(); pending = null;
        for (var j = bi; j < fk; j++) {
          if (!S.story.seen[beats[j].id]) {
            if (j !== bi || state === 'idle') beats[j].msgs.forEach(function (m) { STORY.log(S, beats[j], m); });
            STORY.markSeen(S, beats[j]);
          }
        }
        if (fk !== bi) startBeat(fk);
        return rush();
      }
      beats.forEach(function (b) {
        if (!(S.story.seen[b.id])) {
          // 건너뛴 대화도 기록에는 남긴다 — 인물 파일에서 다시 읽을 수 있다
          if (b !== beats[bi] || state === 'idle') b.msgs.forEach(function (m) { STORY.log(S, b, m); });
          STORY.markSeen(S, b);
        }
      });
      close();
    }

    function close() {
      if (state === 'closed') return;           // Enter 연타로 두 번 닫히면 장면을 건너뛴다
      state = 'closed';
      clearTimeout(timer); clearInterval(typeT);
      document.removeEventListener('keydown', onKey, true);
      el.classList.add('out');
      el.style.pointerEvents = 'none';
      isOpen = false;
      setTimeout(function () { el.remove(); if (opt.onDone) opt.onDone(); }, 200);
    }

    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return skipAll(); }
      if (/^[1-9]$/.test(e.key) && state === 'choice') { e.preventDefault(); e.stopPropagation(); return choose(+e.key - 1); }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault(); e.stopPropagation();
        if (state === 'typing') rush();
        else if (state === 'next') next();
        else if (state === 'choice') { var f = document.activeElement && document.activeElement.closest && document.activeElement.closest('.mc'); if (f) choose(+f.getAttribute('data-i')); }
      }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') && state === 'choice') {
        var list = [].slice.call(pick.querySelectorAll('.mc')), at = list.indexOf(document.activeElement);
        if (list.length) { e.preventDefault(); e.stopPropagation(); list[(at + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1) + list.length) % list.length].focus(); }
      }
    }
    document.addEventListener('keydown', onKey, true);
    el.addEventListener('click', function (e) {
      var c = e.target.closest('.mc');
      if (c) return choose(+c.getAttribute('data-i'));
      var n = e.target.closest('[data-act="next"]');
      if (n) return next();
      if (e.target.closest('[data-act="skip"]')) return skipAll();
      if (e.target.closest('.mm-body') && state === 'typing') rush();
    });

    startBeat(0);
  }

  global.MESSENGER = { play: play, isOpen: function () { return isOpen; } };
})(window);
