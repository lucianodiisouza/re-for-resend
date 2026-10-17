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
  if (fine) document.querySelectorAll('.feature, .plan').forEach(function (el) {
    el.addEventListener('pointermove', function (e) {
      var r = el.getBoundingClientRect();
      el.style.setProperty('--mx', e.clientX - r.left + 'px');
      el.style.setProperty('--my', e.clientY - r.top + 'px');
    });
  });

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
  if (island) {
    var evs = JSON.parse(island.dataset.events), n = 0;
    var b = island.querySelector('b'), s = island.querySelector('small');
    var show = function () {
      var ev = evs[n++ % evs.length];
      b.innerHTML = hl(ev.t); s.innerHTML = hl(ev.b);
      island.classList.add('open');
      setTimeout(function () { island.classList.remove('open'); }, 3200);
    };
    setTimeout(function () { show(); setInterval(show, 5200); }, 1700);
  }

  // Push section: a packet travels Resend → relay → phone, then a new notification lands on the stack.
  var stack = document.getElementById('stack');
  if (stack) {
    var labels = JSON.parse(stack.dataset.when);
    var pool = [].map.call(stack.children, function (el) { return el.cloneNode(true); }), i = 0;
    var flow = document.querySelector('.flow');
    var running = false;
    var tick = function () {
      if (document.hidden || !running) return;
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
