// re: web. Theme, sticky header, language choice and the landing's motion.
// Everything decorative is skipped under prefers-reduced-motion; the page reads fine without JS.
(function () {
  var root = document.documentElement;
  // Same "re" highlight the build applies, for text set at runtime.
  var hl = function (t) { return t.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }).replace(/resend|re/gi, function (m) { return m.length > 2 ? m : '<span class="re">' + m + '</span>'; }); };
  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

  // Language: an explicit choice beats the browser-language redirect in <head>.
  document.querySelectorAll('[data-lang]').forEach(function (a) {
    a.addEventListener('click', function () { try { localStorage.setItem('re-lang', a.dataset.lang); } catch (e) {} });
  });

  // Header "Download": straight to the store or beta link on iPhone/iPad and Android; elsewhere the
  // href (#get) scrolls to the closing section with both buttons.
  var get = document.querySelector('[data-get]');
  if (get) {
    var ua = navigator.userAgent;
    var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    var target = ios ? get.dataset.ios : /Android/.test(ua) ? get.dataset.android : null;
    if (target) {
      get.href = target;
      if (!ios) { get.target = '_blank'; get.rel = 'noopener'; }
    }
  }

  // Theme: circular reveal from the button where View Transitions exist.
  var tb = document.getElementById('theme');
  if (tb) tb.addEventListener('click', function (ev) {
    var next = root.dataset.theme === 'light' ? 'dark' : 'light';
    var apply = function () { root.dataset.theme = next; try { localStorage.setItem('re-theme', next); } catch (e) {} };
    if (!document.startViewTransition || reduced) return apply();
    var r = tb.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    var end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.startViewTransition(apply).ready.then(function () {
      root.animate({ clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + end + 'px at ' + x + 'px ' + y + 'px)'] },
        { duration: 520, easing: 'cubic-bezier(.2,.7,.2,1)', pseudoElement: '::view-transition-new(root)' });
    });
  });

  // Sticky header gets its border and blur once the page scrolls.
  var header = document.querySelector('.site-header');
  var onScroll = function () { header.classList.toggle('scrolled', scrollY > 8); };
  if (header) { onScroll(); addEventListener('scroll', onScroll, { passive: true }); }

  // Scroll reveal. The hidden state only applies once this script runs (.rv), so a failed load never hides content.
  if (!reduced) root.classList.add('rv');
  var io = 'IntersectionObserver' in window && new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -10% 0px' });
  document.querySelectorAll('[data-reveal]').forEach(function (el) { io ? io.observe(el) : el.classList.add('in'); });

  // Cursor spotlight on cards.
  if (fine) document.querySelectorAll('.oss-card').forEach(function (el) {
    el.addEventListener('pointermove', function (e) {
      var r = el.getBoundingClientRect();
      el.style.setProperty('--mx', e.clientX - r.left + 'px');
      el.style.setProperty('--my', e.clientY - r.top + 'px');
    });
  });

  // Easter egg: type "re" (outside a field) and every "re" on the page lights up for a moment.
  var lastKey = '', reTimer;
  addEventListener('keydown', function (e) {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key.toLowerCase();
    if (lastKey === 'r' && k === 'e') {
      root.classList.add('re-on'); clearTimeout(reTimer);
      reTimer = setTimeout(function () { root.classList.remove('re-on'); }, 2200);
    }
    lastKey = k;
  });

  // ---- Docs ----
  var docsNav = document.querySelector('.docs-nav');
  if (docsNav && matchMedia('(max-width: 820px)').matches) docsNav.open = false;

  // Copy button on code blocks.
  document.querySelectorAll('.prose .code').forEach(function (box) {
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'copy'; btn.textContent = root.lang === 'en' ? 'Copy' : 'Copiar';
    btn.addEventListener('click', function () {
      navigator.clipboard.writeText(box.querySelector('pre').innerText).then(function () {
        btn.textContent = root.lang === 'en' ? 'Copied' : 'Copiado'; btn.classList.add('ok');
        setTimeout(function () { btn.textContent = root.lang === 'en' ? 'Copy' : 'Copiar'; btn.classList.remove('ok'); }, 1600);
      });
    });
    box.appendChild(btn);
  });

  // "On this page": highlight the section in view.
  var tocLinks = [].slice.call(document.querySelectorAll('.docs-toc ol a'));
  if (tocLinks.length) {
    var heads = tocLinks.map(function (a) { return document.getElementById(a.hash.slice(1)); }).filter(Boolean), ticking = false;
    var spy = function () {
      ticking = false;
      var current = heads[0];
      heads.forEach(function (h) { if (h.getBoundingClientRect().top < 140) current = h; });
      tocLinks.forEach(function (a) { a.classList.toggle('active', a.hash === '#' + current.id); });
    };
    spy();
    addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(spy); } }, { passive: true });
  }

  // Search (⌘K, Ctrl+K or "/"): fetches the language's index on first open.
  var sBtn = document.querySelector('[data-search]'), dlg = document.getElementById('search-dlg');
  if (sBtn && dlg && dlg.showModal) {
    var input = dlg.querySelector('input'), list = dlg.querySelector('.search-res'), empty = dlg.querySelector('.search-empty');
    var index = null, sel = 0;
    var norm = function (t) { return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
    var escH = function (t) { return t.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var mark = function (t, q) {
      if (!q) return escH(t);
      var i = norm(t).indexOf(q);
      return i < 0 ? escH(t) : escH(t.slice(0, i)) + '<mark>' + escH(t.slice(i, i + q.length)) + '</mark>' + escH(t.slice(i + q.length));
    };
    var snippet = function (t, q) { var i = norm(t).indexOf(q); return i > 40 ? '…' + t.slice(i - 30) : t; };
    var render = function () {
      if (!index) return;
      var q = norm(input.value.trim()), terms = q.split(/\s+/).filter(Boolean);
      var hits = index.map(function (e) {
        var hay = norm(e.p + ' ' + e.h + ' ' + e.x), score = 0;
        for (var k = 0; k < terms.length; k++) {
          if (hay.indexOf(terms[k]) < 0) return null;
          score += (norm(e.h).indexOf(terms[k]) > -1 ? 3 : 0) + (norm(e.p).indexOf(terms[k]) > -1 ? 2 : 0) + 1;
        }
        return { e: e, s: score };
      }).filter(Boolean).sort(function (a, b) { return b.s - a.s; }).slice(0, q ? 12 : 8);
      sel = 0;
      list.innerHTML = hits.map(function (h, k) {
        var e = h.e, first = terms[0] || '';
        return '<li><a href="' + e.u + '" role="option" aria-selected="' + (k === 0) + '"><small>' + escH(e.p) + '</small><b>' + mark(e.h || e.p, first) + '</b><span>' + mark(snippet(e.x, first), first) + '</span></a></li>';
      }).join('');
      empty.hidden = hits.length > 0;
    };
    var move = function (d) {
      var items = list.querySelectorAll('a'); if (!items.length) return;
      items[sel].setAttribute('aria-selected', 'false');
      sel = (sel + d + items.length) % items.length;
      items[sel].setAttribute('aria-selected', 'true'); items[sel].scrollIntoView({ block: 'nearest' });
    };
    var open = function () {
      dlg.showModal(); input.value = ''; input.focus();
      if (index) return render();
      fetch(sBtn.dataset.search).then(function (r) { return r.json(); }).then(function (d) { index = d; render(); });
    };
    sBtn.addEventListener('click', open);
    input.addEventListener('input', render);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (e.key === 'Enter') { var a = list.querySelectorAll('a')[sel]; if (a) { dlg.close(); location.href = a.href; } }
    });
    list.addEventListener('click', function (e) { if (e.target.closest('a')) dlg.close(); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    addEventListener('keydown', function (e) {
      var typing = /INPUT|TEXTAREA/.test(document.activeElement.tagName);
      if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) { e.preventDefault(); dlg.open ? dlg.close() : open(); }
    });
  }

  // Landing: "Show original" opens the page as the raw email it pretends to be.
  var orig = document.getElementById('original');
  var origBtn = document.querySelector('[data-original]');
  if (orig && origBtn && orig.showModal) {
    origBtn.addEventListener('click', function () { orig.showModal(); });
    orig.querySelector('[data-close]').addEventListener('click', function () { orig.close(); });
    orig.addEventListener('click', function (e) { if (e.target === orig) orig.close(); });
  } else if (origBtn) origBtn.hidden = true;

  if (reduced) return;

  // Hero phone: count the metric up and tilt toward the cursor.
  var metric = document.querySelector('.phone [data-count]');
  if (metric) {
    var target = +metric.dataset.count, fmt = new Intl.NumberFormat(root.lang), t0 = null;
    var step = function (t) {
      if (!t0) t0 = t;
      var p = Math.min((t - t0) / 1400, 1), k = 1 - Math.pow(1 - p, 4);
      metric.textContent = fmt.format(Math.round(target * k));
      if (p < 1) requestAnimationFrame(step);
    };
    setTimeout(function () { requestAnimationFrame(step); }, 350);
  }
  var wrap = document.getElementById('phone-wrap');
  if (wrap && fine) {
    var phone = wrap.querySelector('.phone'), hero = document.querySelector('.hero');
    hero.addEventListener('pointermove', function (e) {
      var r = wrap.getBoundingClientRect();
      var dx = (e.clientX - (r.left + r.width / 2)) / innerWidth, dy = (e.clientY - (r.top + r.height / 2)) / innerHeight;
      phone.style.transform = 'rotateY(' + (dx * 14).toFixed(2) + 'deg) rotateX(' + (-dy * 10).toFixed(2) + 'deg)';
    });
    hero.addEventListener('pointerleave', function () { phone.style.transform = ''; });
  }

  // Dynamic Island: expands into a notification, cycling through the events.
  var island = document.getElementById('island');
  var islandOpen = function (t, body) {
    if (!island) return;
    island.querySelector('b').innerHTML = hl(t); island.querySelector('small').innerHTML = hl(body);
    island.classList.add('open');
    setTimeout(function () { island.classList.remove('open'); }, 3200);
  };
  var cycleStarted = false;
  var startCycle = function (delay) {
    if (!island || cycleStarted) return;
    cycleStarted = true;
    var evs = JSON.parse(island.dataset.events), n = 0;
    var show = function () { var ev = evs[n++ % evs.length]; islandOpen(ev.t, ev.b); };
    setTimeout(function () { show(); setInterval(show, 5200); }, delay);
  };

  // Hero: the page writes and sends its own email. The subject and the headline type themselves, Send is
  // pressed, the message goes queued → sent → delivered and lands as a push on the phone. The HTML already
  // holds the end state, so no JS, reduced motion or a page opened mid-scroll just shows it. Any input skips.
  var copy = document.querySelector('.hero-copy');
  var send = copy && copy.querySelector('.mh-send');
  if (send && scrollY < 80 && !location.hash) {
    var subj = copy.querySelector('.mh-subj'), h1 = copy.querySelector('h1'), date = copy.querySelector('.mh-date');
    var steps = [].slice.call(send.querySelectorAll('li'));
    var push = JSON.parse(send.dataset.push);
    var keep = { subj: subj.innerHTML, h1: h1.innerHTML, date: date.textContent };
    var timers = [], finished = false;
    var later = function (fn, ms) { timers.push(setTimeout(fn, ms)); };
    var clock = function () { return new Date().toTimeString().slice(0, 8); };
    // Text goes from an invisible copy into the visible one, so the block never changes size while typing.
    // When the mockup phone is below the fold (small screens), the push drops from the top of the visitor's own screen.
    var dropNotif = function (t, body) {
      var n = document.createElement('div');
      n.className = 'drop-notif'; n.setAttribute('aria-hidden', 'true');
      n.innerHTML = '<span class="app-ico">re<i>:</i></span><div class="n-body"><div class="top"><span></span><small></small></div><p></p></div>';
      n.querySelector('.top span').innerHTML = hl(t); n.querySelector('small').textContent = date.textContent === date.dataset.draft ? keep.date : date.textContent;
      n.querySelector('p').innerHTML = hl(body);
      document.body.appendChild(n);
      requestAnimationFrame(function () { n.classList.add('in'); });
      setTimeout(function () { n.classList.remove('in'); setTimeout(function () { n.remove(); }, 500); }, 3400);
    };
    var typeInto = function (el, text, speed, done) {
      // The caret hangs off an empty inline wrapper, out of the flow: no width and no line-break opportunity.
      el.innerHTML = '<span class="ty"></span><span class="cw"><span class="caret"></span></span><span class="ghost"></span>';
      var ty = el.firstChild, ghost = el.lastChild, i = 0;
      ghost.textContent = text;
      var step = function () {
        i++; ty.textContent = text.slice(0, i); ghost.textContent = text.slice(i);
        if (i < text.length) later(step, text[i - 1] === ' ' ? speed * 0.5 : speed * (0.7 + Math.random() * 0.6));
        else done();
      };
      later(step, speed);
    };
    var finish = function () {
      if (finished) return;
      finished = true;
      timers.forEach(clearTimeout);
      subj.innerHTML = keep.subj; h1.innerHTML = keep.h1; date.textContent = keep.date;
      steps.forEach(function (li) { if (!li.classList.contains('on')) li.querySelector('time').textContent = clock(); li.classList.add('on'); });
      btn.textContent = btn.dataset.sent;
      send.classList.remove('pressed'); send.classList.add('done');
      copy.classList.remove('composing');
      ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (ev) { removeEventListener(ev, finish, true); });
      startCycle(3400);
    };
    var btn = send.querySelector('.mh-btn');
    copy.classList.add('composing');
    btn.textContent = btn.dataset.send;
    send.classList.remove('done');
    steps.forEach(function (li) { li.classList.remove('on'); });
    date.textContent = date.dataset.draft;
    subj.innerHTML = '<span class="ghost">' + push.t + '</span>';
    h1.innerHTML = '<span class="ghost">' + h1.textContent + '</span><span class="caret" style="visibility:hidden"></span>';
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (ev) { addEventListener(ev, finish, true); });

    later(function () {
      typeInto(subj, push.t, 30, function () {
        subj.textContent = push.t;
        later(function () {
          typeInto(h1, h1.textContent, 38, function () {
            later(function () {
              send.classList.add('pressed');
              var at = 0;
              steps.forEach(function (li, k) {
                at += k ? 520 : 260;
                later(function () {
                  li.classList.add('on'); li.querySelector('time').textContent = clock();
                  if (li.dataset.s === 'delivered') {
                    var pr = document.getElementById('phone-wrap').getBoundingClientRect();
                    if (pr.top < innerHeight - 120) islandOpen(push.t, push.b);
                    else dropNotif(push.t, push.b);
                    var m = document.querySelector('.phone [data-count]');
                    if (m) { m.textContent = new Intl.NumberFormat(root.lang).format(+m.dataset.count + 1); m.classList.add('bump'); }
                    later(finish, 700);
                  }
                }, at);
              });
            }, 380);
          });
        }, 260);
      });
    }, 700);
  } else startCycle(1700);

  // Push section: a packet travels Resend → relay → phone, then a new notification lands on the stack.
  var stack = document.getElementById('stack');
  if (stack) {
    var labels = JSON.parse(stack.dataset.when);
    var pool = [].map.call(stack.children, function (el) { return el.cloneNode(true); }), i = 0;
    var flow = document.querySelector('.flow');
    // The webhook body for the notification about to land, shown before the packet leaves.
    var payload = document.getElementById('payload');
    var bodies = payload ? JSON.parse(payload.dataset.payloads) : [];
    var running = false;
    var tick = function () {
      if (document.hidden || !running) return;
      if (payload) {
        var next = bodies[i % bodies.length];
        payload.classList.add('swap');
        setTimeout(function () { payload.innerHTML = next; payload.scrollTop = 0; payload.classList.remove('swap'); }, 250);
      }
      flow && flow.classList.remove('go'); flow && void flow.offsetWidth; flow && flow.classList.add('go');
      setTimeout(function () {
        var el = pool[i++ % pool.length].cloneNode(true);
        el.classList.add('enter');
        stack.insertBefore(el, stack.firstChild);
        while (stack.children.length > 3) stack.removeChild(stack.lastChild);
        [].forEach.call(stack.querySelectorAll('.top small'), function (sm, k) { sm.textContent = labels[k] || labels[labels.length - 1]; });
      }, 1100);
    };
    var vis = 'IntersectionObserver' in window && new IntersectionObserver(function (es) { running = es[0].isIntersecting; });
    vis ? vis.observe(stack) : (running = true);
    setInterval(tick, 3600);
  }
})();
