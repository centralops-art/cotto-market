/*
 * Live browse of Cotto kitchens and dishes (HANDOFF §53), shared by /vendors
 * and the homepage's "Browse" section. Put an element with data-cotto-browse
 * on a page, load browse.css and this script, and it fills in:
 *
 *   <div data-cotto-browse data-sync-url="true"></div>   (/vendors: filters kept in the URL)
 *   <div data-cotto-browse data-limit="8"></div>          (homepage: first 8, then "See all")
 *
 * Elements are found even if they appear after this script runs (the
 * homepage's page builder renders its markup late), and re-filled if the page
 * builder ever redraws them.
 *
 * Reads Supabase directly with the public anon key (same key as sign-up.html
 * and the mobile app). Mirrors the app's Browse screen
 * (apps/mobile/app/(app)/(tabs)/index.tsx) and storefront
 * (vendor-profile/[id].tsx):
 *   * RLS only returns active vendors, and menus of active vendors.
 *   * Vendor columns are a subset of PUBLIC_VENDOR_COLUMNS
 *     (apps/mobile/src/lib/vendor-columns.ts). Any column not granted to anon
 *     (0068/0071) fails the request; never read kitchen address/location here.
 *   * Distance uses vendors_within_miles (0076): ids only, 5/10/25 miles.
 *   * Search uses vendors.search_tsv / menu_items.search_tsv, websearch syntax.
 * All database text is inserted with textContent, never as HTML.
 */
(function () {
  'use strict';
  if (window.CottoBrowse) return;

  var SUPABASE_URL = 'https://hlwatggikosoeejskujq.supabase.co';
  var SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhsd2F0Z2dpa29zb2VlanNrdWpxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIzNTIwMjAsImV4cCI6MjA5NzkyODAyMH0.ZA6bKFs4mCKyL-T4CSYydV3WQu3WPkL4N_vdfCgqUtE';

  var VENDOR_COLUMNS = 'id,storefront_name,tagline,vendor_types,header_image_url,theme_palette,social_links';
  var ITEM_COLUMNS = 'id,vendor_id,menu_category_id,name,description,price_cents,allergens,image_urls,is_sold_out,sort_order';
  // Browse pill order from the app (food truck first, per the founder).
  var TYPES = [['food_truck', 'Food Truck'], ['home_cook', 'Home Cook'], ['farmers_market', 'Farmers Market'], ['pop_up', 'Pop-Up']];
  var TYPE_LABELS = {}; TYPES.forEach(function (t) { TYPE_LABELS[t[0]] = t[1]; });
  // packages/shared/src/storefront.ts ALLERGENS / ALLERGEN_LABELS
  var ALLERGENS = [['peanuts', 'Peanuts'], ['tree_nuts', 'Tree nuts'], ['dairy', 'Dairy'], ['eggs', 'Eggs'], ['soy', 'Soy'], ['wheat_gluten', 'Wheat/Gluten'], ['fish', 'Fish'], ['shellfish', 'Shellfish'], ['sesame', 'Sesame']];
  var ALLERGEN_LABELS = {}; ALLERGENS.forEach(function (a) { ALLERGEN_LABELS[a[0]] = a[1]; });
  var SOCIAL_LABELS = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', youtube: 'YouTube', x: 'X' };
  var MILES = [5, 10, 25];
  var PRICES = [['', 'Any price'], ['1000', 'Under $10'], ['2000', 'Under $20'], ['3000', 'Under $30'], ['5000', 'Under $50']];

  // ---------- helpers ----------
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'text') node.textContent = v;
      else if (k === 'class') node.className = v;
      else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined || c === false) continue;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return node;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function safeUrl(u) { return typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : null; }
  function money(cents) { return '$' + (cents / 100).toFixed(2); }
  function initial(name) { return (name || '?').trim().charAt(0).toUpperCase(); }
  function brandColor(v) {
    var p = v.theme_palette && v.theme_palette.primary;
    return typeof p === 'string' && /^#[0-9a-fA-F]{6}$/.test(p) ? p : null;
  }
  // Light kitchen backgrounds (light themes, HANDOFF.md §61 group B) get dark text.
  function isLightColor(hex) {
    var c = [1, 3, 5].map(function (i) { var s = parseInt(hex.slice(i, i + 2), 16) / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] > 0.18;
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function allergenText(list) { return 'Contains: ' + list.map(function (a) { return ALLERGEN_LABELS[a] || a; }).join(', '); }

  async function rest(path, init) {
    var res = await fetch(SUPABASE_URL + '/rest/v1/' + path, Object.assign({}, init, {
      headers: Object.assign({ apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, (init && init.headers) || {})
    }));
    if (!res.ok) throw new Error('Request failed (' + res.status + ')');
    return res.json();
  }

  // Menus are loaded once per page and shared by every instance.
  var dataPromise = null;
  function loadAll() {
    if (dataPromise) return dataPromise;
    dataPromise = Promise.all([
      rest('vendors?select=' + VENDOR_COLUMNS + '&status=eq.active&order=storefront_name.asc'),
      rest('menu_items?select=' + ITEM_COLUMNS + '&is_available=eq.true&deleted_at=is.null&order=sort_order.asc'),
      rest('menu_categories?select=id,vendor_id,name,sort_order&order=sort_order.asc')
    ]).then(function (r) {
      var d = { vendors: r[0], vendorById: {}, items: [], itemsByVendor: {}, categories: {} };
      d.vendors.forEach(function (v) { d.vendorById[v.id] = v; });
      d.items = r[1].filter(function (i) { return d.vendorById[i.vendor_id]; });
      d.items.forEach(function (i) { (d.itemsByVendor[i.vendor_id] = d.itemsByVendor[i.vendor_id] || []).push(i); });
      r[2].forEach(function (c) { d.categories[c.id] = c; });
      return d;
    });
    dataPromise.catch(function () { dataPromise = null; }); // allow a retry
    return dataPromise;
  }

  var disclaimerPromise = null;
  function loadDisclaimer() {
    if (!disclaimerPromise) {
      disclaimerPromise = rest('system_settings?select=cottage_food_disclaimer_md&id=eq.1')
        .then(function (rows) { return (rows[0] && rows[0].cottage_food_disclaimer_md) || ''; });
      disclaimerPromise.catch(function () { disclaimerPromise = null; });
    }
    return disclaimerPromise;
  }

  var coordsPromise = null; // the visitor's location, asked for at most once per page
  function locate() {
    if (!coordsPromise) {
      coordsPromise = new Promise(function (resolve) {
        navigator.geolocation.getCurrentPosition(function (pos) {
          // ~100 m is plenty for a 5-mile filter; no need to send more.
          resolve({ lat: Math.round(pos.coords.latitude * 1000) / 1000, lng: Math.round(pos.coords.longitude * 1000) / 1000 });
        }, function () { resolve(null); }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
      }).then(function (c) { if (!c) coordsPromise = null; return c; });
    }
    return coordsPromise;
  }

  // ---------- one browse instance ----------
  function mount(root, opts) {
    opts = opts || {};
    var syncUrl = !!opts.syncUrl;
    var limit = opts.limit > 0 ? opts.limit : null;
    var seeAllHref = opts.seeAllHref || '/vendors';

    var params = new URLSearchParams(syncUrl ? location.search : '');
    var state = {
      view: params.get('view') === 'dishes' ? 'dishes' : 'kitchens',
      q: (params.get('q') || '').trim(),
      type: TYPE_LABELS[params.get('type')] ? params.get('type') : null,
      exclude: (params.get('leave_out') || '').split(',').filter(function (a) { return ALLERGEN_LABELS[a]; }),
      maxPrice: /^(1000|2000|3000|5000)$/.test(params.get('max') || '') ? Number(params.get('max')) : null,
      sort: params.get('sort') === 'price' ? 'price' : 'kitchen',
      hideSold: params.get('sold_out') === 'hide',
      miles: null, // never kept in the URL: needs the visitor's location each time
      coords: null
    };
    var data = null;
    var search = { vendorIds: null, itemIds: null, directVendorIds: null };
    var nearbyIds = null;
    var requestSeq = 0;
    var locating = false;

    // --- markup ---
    clear(root);
    root.classList.add('cotto-browse');
    var qInput = el('input', { class: 'cb-search', type: 'search', placeholder: 'Search kitchen, dish, ingredient', 'aria-label': 'Search kitchens, dishes and ingredients', autocomplete: 'off' });
    var seg = el('div', { class: 'cb-seg', role: 'group', 'aria-label': 'Show' });
    var typesRow = el('div', { class: 'cb-row' }, el('span', { class: 'cb-row-label', text: 'Type' }));
    var distanceHint = el('span', { class: 'cb-hint' });
    var distanceRow = el('div', { class: 'cb-row', hidden: true }, el('span', { class: 'cb-row-label', text: 'Distance' }), distanceHint);
    var allergenRow = el('div', { class: 'cb-row' }, el('span', { class: 'cb-row-label', text: 'Leave out' }));
    var maxSel = el('select', { class: 'cb-pill', 'aria-label': 'Maximum price' });
    PRICES.forEach(function (p) { maxSel.appendChild(el('option', { value: p[0], text: p[1] })); });
    var sortSel = el('select', { class: 'cb-pill', 'aria-label': 'Sort dishes' },
      el('option', { value: 'kitchen', text: 'Sort by kitchen' }), el('option', { value: 'price', text: 'Price: low to high' }));
    var soldBox = el('input', { type: 'checkbox' });
    var disclaimerEl = el('div', { class: 'cb-notice', hidden: true });
    var countEl = el('span', { class: 'cb-count', 'aria-live': 'polite' });
    var clearBtn = el('button', { type: 'button', class: 'cb-link', text: 'Clear filters', hidden: true });
    var results = el('div', null, el('p', { class: 'cb-empty', text: 'Loading kitchens…' }));
    var dialog = el('dialog', { class: 'cb-dialog' });
    document.body.appendChild(dialog);
    instances.push({ root: root, dialog: dialog });
    dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });

    // On small screens the filter rows fold away behind a "Filters" button
    // (browse.css); on wider screens the button is hidden and they always show.
    var extraId = 'cb-f-' + Math.random().toString(36).slice(2);
    var extra = el('div', { class: 'cb-extra', id: extraId },
      typesRow, distanceRow, allergenRow,
      el('div', { class: 'cb-row' }, el('span', { class: 'cb-row-label', text: 'Dishes' }), maxSel, sortSel,
        el('label', { class: 'cb-check' }, soldBox, ' Hide sold out'))
    );
    var filterToggle = el('button', { type: 'button', class: 'cb-pill cb-filter-toggle', 'aria-expanded': 'false', 'aria-controls': extraId, text: 'Filters' });
    var controls = el('section', { class: 'cb-controls cb-collapsed', 'aria-label': 'Filters' },
      el('div', { class: 'cb-row' }, qInput, seg, filterToggle),
      extra,
      disclaimerEl
    );
    filterToggle.addEventListener('click', function () {
      var open = controls.classList.toggle('cb-collapsed') === false;
      filterToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      updateFilterToggle();
    });
    root.appendChild(controls);
    root.appendChild(el('div', { class: 'cb-status' }, countEl, clearBtn));
    root.appendChild(results);

    // --- data ---
    async function runSearch(q) {
      if (!q) { search = { vendorIds: null, itemIds: null, directVendorIds: null }; return; }
      var term = encodeURIComponent(q);
      var r = await Promise.all([
        rest('vendors?select=id&status=eq.active&search_tsv=wfts.' + term),
        rest('menu_items?select=id,vendor_id&is_available=eq.true&deleted_at=is.null&search_tsv=wfts.' + term)
      ]);
      var direct = new Set(r[0].map(function (x) { return x.id; }));
      var all = new Set(direct);
      r[1].forEach(function (x) { all.add(x.vendor_id); });
      search = { vendorIds: all, itemIds: new Set(r[1].map(function (x) { return x.id; })), directVendorIds: direct };
    }
    async function runDistance() {
      if (!state.miles || !state.coords) { nearbyIds = null; return; }
      var rows = await rest('rpc/vendors_within_miles', {
        method: 'POST',
        body: JSON.stringify({ p_lat: state.coords.lat, p_lng: state.coords.lng, p_miles: state.miles })
      });
      nearbyIds = new Set(rows.map(function (r) { return r.vendor_id; }));
    }

    // --- filtering ---
    function dishFiltersOn() { return state.exclude.length > 0 || state.maxPrice !== null || state.hideSold; }
    function itemPasses(i) {
      if (state.exclude.length && (i.allergens || []).some(function (a) { return state.exclude.indexOf(a) !== -1; })) return false;
      if (state.maxPrice !== null && i.price_cents >= state.maxPrice) return false;
      if (state.hideSold && i.is_sold_out) return false;
      return true;
    }
    function vendorPasses(v) {
      if (state.type && (v.vendor_types || []).indexOf(state.type) === -1) return false;
      if (search.vendorIds && !search.vendorIds.has(v.id)) return false;
      if (nearbyIds && !nearbyIds.has(v.id)) return false;
      return true;
    }
    function itemMatchesSearch(i) { return !search.itemIds || search.itemIds.has(i.id) || search.directVendorIds.has(i.vendor_id); }
    function visibleKitchens() {
      return data.vendors.filter(function (v) {
        if (!vendorPasses(v)) return false;
        if (!dishFiltersOn()) return true;
        return (data.itemsByVendor[v.id] || []).some(itemPasses);
      });
    }
    function visibleDishes() {
      var list = data.items.filter(function (i) { return vendorPasses(data.vendorById[i.vendor_id]) && itemMatchesSearch(i) && itemPasses(i); });
      if (state.sort === 'price') list.sort(function (a, b) { return a.price_cents - b.price_cents; });
      else list.sort(function (a, b) {
        var va = data.vendorById[a.vendor_id].storefront_name.toLowerCase(), vb = data.vendorById[b.vendor_id].storefront_name.toLowerCase();
        return va < vb ? -1 : va > vb ? 1 : a.sort_order - b.sort_order;
      });
      return list;
    }

    // --- rendering ---
    function headerImage(v) {
      var url = safeUrl(v.header_image_url);
      if (url) return el('img', { class: 'cb-img', src: url, alt: '', loading: 'lazy' });
      var ph = el('div', { class: 'cb-ph', 'aria-hidden': 'true', text: initial(v.storefront_name) });
      var color = brandColor(v);
      if (color) { ph.style.background = color; if (isLightColor(color)) ph.style.color = '#1C1917'; }
      return ph;
    }
    function typeChips(v) {
      var chips = el('div', { class: 'cb-chips' });
      (v.vendor_types || []).forEach(function (t) { if (TYPE_LABELS[t]) chips.appendChild(el('span', { class: 'cb-chip', text: TYPE_LABELS[t] })); });
      return chips;
    }
    function kitchenCard(v) {
      var items = data.itemsByVendor[v.id] || [];
      var shown = dishFiltersOn() ? items.filter(itemPasses) : items;
      var from = shown.length ? Math.min.apply(null, shown.map(function (i) { return i.price_cents; })) : null;
      var meta = shown.length
        ? plural(shown.length, 'dish', 'dishes') + (dishFiltersOn() ? ' fit your filters' : '') + ' · from ' + money(from)
        : 'Menu coming soon';
      return el('button', { type: 'button', class: 'cb-card', onclick: function () { openKitchen(v.id); }, 'aria-label': 'See ' + v.storefront_name + "'s menu" },
        headerImage(v),
        el('div', { class: 'cb-body' },
          el('h3', { class: 'cb-title', text: v.storefront_name }),
          v.tagline ? el('p', { class: 'cb-tagline cb-vendor-tagline', text: v.tagline }) : null,
          typeChips(v),
          el('span', { class: 'cb-meta', text: meta })
        )
      );
    }
    function dishCard(i) {
      var v = data.vendorById[i.vendor_id];
      var img = safeUrl((i.image_urls || [])[0]);
      return el('article', { class: 'cb-card' },
        img ? el('img', { class: 'cb-img', src: img, alt: '', loading: 'lazy' }) : headerImage(v),
        el('div', { class: 'cb-body' },
          el('h3', { class: 'cb-title cb-dish', text: i.name }),
          el('button', { type: 'button', class: 'cb-by', text: 'from ' + v.storefront_name, onclick: function () { openKitchen(v.id); } }),
          i.description ? el('p', { class: 'cb-tagline', text: i.description }) : null,
          el('div', { class: 'cb-line' },
            el('span', { class: 'cb-price', text: money(i.price_cents) }),
            i.is_sold_out ? el('span', { class: 'cb-sold', text: 'Sold out' }) : null
          ),
          (i.allergens || []).length ? el('span', { class: 'cb-contains', text: allergenText(i.allergens) }) : null
        )
      );
    }
    function filtersActive() { return !!(state.q || state.type || state.miles || dishFiltersOn()); }
    function filterQuery() {
      var p = new URLSearchParams();
      if (state.view === 'dishes') p.set('view', 'dishes');
      if (state.q) p.set('q', state.q);
      if (state.type) p.set('type', state.type);
      if (state.exclude.length) p.set('leave_out', state.exclude.join(','));
      if (state.maxPrice !== null) p.set('max', String(state.maxPrice));
      if (state.sort === 'price') p.set('sort', 'price');
      if (state.hideSold) p.set('sold_out', 'hide');
      return p.toString();
    }
    // "Filters" / "Filters (2)" / "Hide filters": counts what's inside the panel.
    function updateFilterToggle() {
      var n = (state.type ? 1 : 0) + (state.miles ? 1 : 0) + state.exclude.length + (state.maxPrice !== null ? 1 : 0) + (state.hideSold ? 1 : 0);
      var open = !controls.classList.contains('cb-collapsed');
      filterToggle.textContent = open ? 'Hide filters' : 'Filters' + (n ? ' (' + n + ')' : '');
      filterToggle.setAttribute('aria-pressed', n ? 'true' : 'false');
    }
    function render() {
      updateFilterToggle();
      if (!data) return;
      clear(results);
      clearBtn.hidden = !filtersActive();
      var isKitchens = state.view === 'kitchens';
      var list = isKitchens ? visibleKitchens() : visibleDishes();
      var noun = isKitchens ? ['kitchen', 'kitchens'] : ['dish', 'dishes'];
      countEl.textContent = plural(list.length, noun[0], noun[1]);
      if (list.length === 0) {
        results.appendChild(el('p', { class: 'cb-empty', text: data.vendors.length === 0
          ? 'No kitchens are open on Cotto yet. Check back soon.'
          : 'Nothing matches yet. Try a different search or fewer filters.' }));
        return;
      }
      var shown = limit ? list.slice(0, limit) : list;
      var grid = el('div', { class: 'cb-grid' });
      shown.forEach(function (x) { grid.appendChild(isKitchens ? kitchenCard(x) : dishCard(x)); });
      results.appendChild(grid);
      if (limit && list.length > shown.length) {
        // Distance isn't carried over: the browse page asks for location itself.
        var qs = filterQuery();
        results.appendChild(el('div', { class: 'cb-more' },
          el('a', { class: 'cb-btn cb-green', href: seeAllHref + (qs ? '?' + qs : ''), text: 'See all ' + plural(list.length, noun[0], noun[1]) })));
      }
    }
    function renderError(retry) {
      clear(results);
      countEl.textContent = '';
      results.appendChild(el('div', { class: 'cb-empty' },
        el('p', { text: "We couldn't load kitchens right now." }),
        el('button', { type: 'button', class: 'cb-btn', text: 'Try again', onclick: retry })
      ));
    }

    // --- kitchen dialog ---
    function openKitchen(id) {
      var v = data.vendorById[id];
      if (!v) return;
      clear(dialog);
      var all = data.itemsByVendor[id] || [];
      var items = all.filter(itemPasses);
      var hiddenCount = all.length - items.length;
      var titleId = 'cb-k-' + Math.random().toString(36).slice(2);
      dialog.setAttribute('aria-labelledby', titleId);

      var body = el('div', { class: 'cb-dbody' },
        el('h2', { class: 'cb-title', id: titleId, text: v.storefront_name }),
        v.tagline ? el('p', { class: 'cb-tagline cb-vendor-tagline', text: v.tagline }) : null,
        typeChips(v)
      );
      var socials = el('div', { class: 'cb-socials' });
      Object.keys(SOCIAL_LABELS).forEach(function (k) {
        var url = safeUrl(v.social_links && v.social_links[k]);
        if (url) socials.appendChild(el('a', { href: url, target: '_blank', rel: 'noopener nofollow', text: SOCIAL_LABELS[k] }));
      });
      if (socials.childNodes.length) body.appendChild(socials);

      if (all.length === 0) {
        body.appendChild(el('p', { class: 'cb-hint', text: "This kitchen hasn't posted its menu yet." }));
      } else {
        if (hiddenCount) body.appendChild(el('p', { class: 'cb-hint', text: plural(hiddenCount, 'dish is', 'dishes are') + ' hidden by your filters.' }));
        // Group by category in category order; uncategorized last.
        var groups = {}, order = [];
        items.forEach(function (i) {
          var key = data.categories[i.menu_category_id] ? i.menu_category_id : '_';
          if (!groups[key]) { groups[key] = []; order.push(key); }
          groups[key].push(i);
        });
        order.sort(function (a, b) {
          if (a === '_') return 1; if (b === '_') return -1;
          return data.categories[a].sort_order - data.categories[b].sort_order;
        });
        order.forEach(function (key) {
          if (order.length > 1 || key !== '_') body.appendChild(el('h3', { class: 'cb-cat', text: key === '_' ? 'More' : data.categories[key].name }));
          groups[key].forEach(function (i) {
            var img = safeUrl((i.image_urls || [])[0]);
            body.appendChild(el('div', { class: 'cb-item' },
              el('span', { class: 'cb-name', text: i.name }),
              img ? el('img', { class: 'cb-thumb', src: img, alt: '', loading: 'lazy' }) : null,
              i.description ? el('span', { class: 'cb-desc', text: i.description }) : null,
              el('div', { class: 'cb-line' },
                el('span', { class: 'cb-price', text: money(i.price_cents) }),
                i.is_sold_out ? el('span', { class: 'cb-sold', text: 'Sold out' }) : null,
                (i.allergens || []).length ? el('span', { class: 'cb-contains', text: allergenText(i.allergens) }) : null
              )
            ));
          });
        });
      }
      body.appendChild(el('div', { class: 'cb-order' },
        el('div', null, el('h3', { text: 'Order from ' + v.storefront_name }), el('p', { text: 'Ordering happens in the Cotto app.' })),
        el('a', { class: 'cb-btn', href: '/sign-up', text: 'Sign up free' })
      ));
      dialog.appendChild(el('div', { class: 'cb-head' },
        headerImage(v),
        el('button', { type: 'button', class: 'cb-close', 'aria-label': 'Close', text: '×', onclick: function () { dialog.close(); } })
      ));
      dialog.appendChild(body);
      dialog.showModal();
      dialog.scrollTop = 0;
    }

    // --- cottage food disclaimer (same text the app shows on Home Cook) ---
    async function showDisclaimer() {
      disclaimerEl.hidden = true;
      if (state.type !== 'home_cook') return;
      try {
        var md = await loadDisclaimer();
        if (!md || state.type !== 'home_cook') return;
        clear(disclaimerEl);
        disclaimerEl.appendChild(el('strong', { text: 'Cottage food disclaimer' }));
        // Plain-text rendering of the markdown: drop heading marks and emphasis.
        md.split(/\n\s*\n/).forEach(function (para) {
          var text = para.replace(/^#+\s*/gm, '').replace(/\*\*|__|\*|_/g, '').trim();
          if (text) disclaimerEl.appendChild(el('p', { text: text }));
        });
        disclaimerEl.hidden = false;
      } catch (e) { /* leave it hidden */ }
    }

    // --- controls ---
    function doSyncUrl() {
      if (!syncUrl) return;
      var qs = filterQuery();
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
    }
    function changed() { doSyncUrl(); render(); }
    function pill(label, pressed, onclick, extraClass) {
      return el('button', { type: 'button', class: 'cb-pill' + (extraClass ? ' ' + extraClass : ''), 'aria-pressed': pressed ? 'true' : 'false', text: label, onclick: onclick });
    }
    function renderSeg() {
      clear(seg);
      [['kitchens', 'Kitchens'], ['dishes', 'Dishes']].forEach(function (v) {
        seg.appendChild(el('button', { type: 'button', 'aria-pressed': state.view === v[0] ? 'true' : 'false', text: v[1],
          onclick: function () { state.view = v[0]; renderSeg(); changed(); } }));
      });
    }
    function renderTypes() {
      while (typesRow.childNodes.length > 1) typesRow.removeChild(typesRow.lastChild);
      typesRow.appendChild(pill('All', state.type === null, function () { setType(null); }));
      TYPES.forEach(function (t) {
        typesRow.appendChild(pill(t[1], state.type === t[0], function () { setType(state.type === t[0] ? null : t[0]); }));
      });
    }
    function setType(t) { state.type = t; renderTypes(); showDisclaimer(); changed(); }
    function renderAllergens() {
      while (allergenRow.childNodes.length > 1) allergenRow.removeChild(allergenRow.lastChild);
      ALLERGENS.forEach(function (a) {
        var on = state.exclude.indexOf(a[0]) !== -1;
        allergenRow.appendChild(pill(a[1], on, function () {
          state.exclude = on ? state.exclude.filter(function (x) { return x !== a[0]; }) : state.exclude.concat(a[0]);
          renderAllergens(); changed();
        }, 'cb-excl'));
      });
    }
    function renderDistance() {
      while (distanceRow.childNodes.length > 2) distanceRow.removeChild(distanceRow.childNodes[1]);
      [null].concat(MILES).forEach(function (m) {
        var b = pill(m ? 'Within ' + m + ' mi' : 'Any distance', state.miles === m, function () { pickMiles(m); });
        b.disabled = locating;
        distanceRow.insertBefore(b, distanceHint);
      });
    }
    async function pickMiles(m) {
      if (m === null || m === state.miles) { state.miles = null; nearbyIds = null; renderDistance(); render(); return; }
      if (!state.coords) {
        locating = true; distanceHint.textContent = 'Finding your location…'; renderDistance();
        state.coords = await locate();
        locating = false;
        if (!state.coords) {
          distanceHint.textContent = "Couldn't get your location. Allow location access in your browser to use this.";
          renderDistance(); return;
        }
        distanceHint.textContent = '';
      }
      state.miles = m;
      renderDistance();
      await refresh();
    }

    qInput.value = state.q;
    var qTimer;
    qInput.addEventListener('input', function () {
      clearTimeout(qTimer);
      qTimer = setTimeout(function () {
        var q = qInput.value.trim();
        if (q === state.q) return;
        state.q = q; doSyncUrl(); refresh();
      }, 300);
    });
    maxSel.value = state.maxPrice === null ? '' : String(state.maxPrice);
    maxSel.addEventListener('change', function () { state.maxPrice = maxSel.value ? Number(maxSel.value) : null; changed(); });
    sortSel.value = state.sort;
    sortSel.addEventListener('change', function () { state.sort = sortSel.value; changed(); });
    soldBox.checked = state.hideSold;
    soldBox.addEventListener('change', function () { state.hideSold = soldBox.checked; changed(); });
    clearBtn.addEventListener('click', function () {
      state.q = ''; qInput.value = ''; state.type = null; state.exclude = []; state.maxPrice = null; state.hideSold = false; state.miles = null;
      maxSel.value = ''; soldBox.checked = false; nearbyIds = null; search = { vendorIds: null, itemIds: null, directVendorIds: null };
      renderTypes(); renderAllergens(); renderDistance(); showDisclaimer(); changed();
    });

    // Re-run the server-side parts (search, distance), then draw. Older
    // responses are dropped if a newer request has started.
    async function refresh() {
      var seq = ++requestSeq;
      try {
        await Promise.all([runSearch(state.q), runDistance()]);
        if (seq === requestSeq) render();
      } catch (e) {
        if (seq === requestSeq) renderError(refresh);
      }
    }
    async function start() {
      try {
        data = await loadAll();
        await refresh();
      } catch (e) {
        renderError(function () { clear(results); results.appendChild(el('p', { class: 'cb-empty', text: 'Loading kitchens…' })); start(); });
      }
    }

    renderSeg();
    renderTypes();
    renderAllergens();
    if ('geolocation' in navigator) { distanceRow.hidden = false; renderDistance(); }
    showDisclaimer();
    start();
  }

  // ---------- find and fill data-cotto-browse elements ----------
  var instances = []; // { root, dialog }: lets a redrawn page drop old dialogs
  function mountAll() {
    instances = instances.filter(function (x) {
      if (x.root.isConnected && x.root.querySelector('.cb-controls')) return true;
      if (x.dialog.open) x.dialog.close();
      x.dialog.remove();
      return false;
    });
    var nodes = document.querySelectorAll('[data-cotto-browse]');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      // Skip ones already filled (unless the page builder redrew them empty).
      if (node.__cottoBrowse && node.querySelector('.cb-controls')) continue;
      node.__cottoBrowse = true;
      mount(node, {
        syncUrl: node.getAttribute('data-sync-url') === 'true',
        limit: Number(node.getAttribute('data-limit')) || null,
        seeAllHref: node.getAttribute('data-see-all') || '/vendors'
      });
    }
  }
  window.CottoBrowse = { mount: mount, mountAll: mountAll };

  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    setTimeout(function () { pending = false; mountAll(); }, 0);
  }
  function startWatching() {
    mountAll();
    new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) if (records[i].addedNodes.length || records[i].removedNodes.length) { schedule(); return; }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startWatching);
  else startWatching();
})();
