(function () {
  const ACTIVE_MEMBER_KEY = 'skillswap_active_member_id';
  const HOUR_MS = 3600 * 1000;
  const DAY_MS = 24 * HOUR_MS;

  const CATEGORY_STYLE = {
    Coding: {
      img: 'images/cat_coding.svg',
      icon: 'code',
      pill: 'bg-[#FAFAFA] text-ink border border-borderline'
    },
    Design: {
      img: 'images/cat_design.svg',
      icon: 'palette',
      pill: 'bg-[#FAFAFA] text-ink border border-borderline'
    },
    Music: {
      img: 'images/cat_music.svg',
      icon: 'music_note',
      pill: 'bg-[#FAFAFA] text-ink border border-borderline'
    },
    Language: {
      img: 'images/cat_language.svg',
      icon: 'translate',
      pill: 'bg-[#FAFAFA] text-ink border border-borderline'
    },
    Academics: {
      img: 'images/cat_academics.svg',
      icon: 'menu_book',
      pill: 'bg-[#FAFAFA] text-ink border border-borderline'
    }
  };

  let appState = {
    members: [],
    offers: [],
    slots: [],
    bookings: [],
    ledger: []
  };
  let activeMemberId = loadSavedMemberId();
  let activeTab = 'marketplace';
  let draftSlots = [];
  let activeOfferId = null;
  let selectedSlotId = null;
  let pendingConfirm = null;
  let busy = false;

  function loadSavedMemberId() {
    try {
      return window.localStorage.getItem(ACTIVE_MEMBER_KEY) || 'm1';
    } catch (_) {
      return 'm1';
    }
  }

  function saveMemberId(id) {
    try {
      window.localStorage.setItem(ACTIVE_MEMBER_KEY, id);
    } catch (_) {}
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtDateTime(isoOrMs) {
    const d = new Date(isoOrMs);
    return (
      d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) +
      ' · ' +
      d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
    );
  }

  function getActiveMember() {
    return appState.members.find((m) => m.id === activeMemberId) || appState.members[0] || null;
  }

  function getMemberName(memberId) {
    const m = appState.members.find((x) => x.id === memberId);
    return m ? m.name : memberId;
  }

  function getOfferById(offerId) {
    return appState.offers.find((o) => o.id === offerId) || null;
  }

  function showFeedback(type, message) {
    const el = document.getElementById('global-feedback');
    const isSuccess = type === 'success';
    el.className = isSuccess
      ? 'flex items-center justify-between gap-3 px-5 py-3 rounded-[24px] bg-lime text-ink border border-ink'
      : 'flex items-center justify-between gap-3 px-5 py-3 rounded-[24px] bg-light-error-container text-light-on-error-container border border-light-error';
    el.setAttribute('role', isSuccess ? 'status' : 'alert');
    el.innerHTML = `
      <div class="flex items-center gap-2.5">
        <span class="material-symbols-outlined text-lg" aria-hidden="true">${isSuccess ? 'check_circle' : 'error'}</span>
        <span class="text-sm font-medium">${escapeHtml(message)}</span>
      </div>
      <button type="button" aria-label="Dismiss message" class="p-1 rounded-full hover:bg-black/10" id="dismiss-global-feedback">
        <span class="material-symbols-outlined text-lg" aria-hidden="true">close</span>
      </button>
    `;
    el.hidden = false;
    document.getElementById('dismiss-global-feedback').onclick = () => {
      el.hidden = true;
    };
  }

  async function refreshData() {
    appState = await window.SkillSwapAPI.fetchState();
    if (!appState.members.some((m) => m.id === activeMemberId) && appState.members.length > 0) {
      activeMemberId = appState.members[0].id;
      saveMemberId(activeMemberId);
    }
    renderHeader();
    renderActiveTab();
  }

  function getInitials(name) {
    return String(name || 'SS')
      .split(' ')
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }

  function renderHeader() {
    const switcher = document.getElementById('member-switcher');
    switcher.innerHTML = appState.members
      .map((m) => `<option value="${escapeHtml(m.id)}" ${m.id === activeMemberId ? 'selected' : ''}>${escapeHtml(m.name)}</option>`)
      .join('');

    const member = getActiveMember();
    const bal = member ? member.balance : 10;
    const creditLabel = `${bal} ${bal === 1 ? 'credit' : 'credits'}`;
    document.getElementById('header-balance-text').textContent = creditLabel;

    const initials = getInitials(member ? member.name : 'IT');
    const hAvatar = document.getElementById('header-member-avatar');
    if (hAvatar) hAvatar.textContent = initials;
    const heroAvatar = document.getElementById('hero-member-avatar');
    if (heroAvatar) heroAvatar.textContent = initials;
    const heroGreeting = document.getElementById('hero-member-greeting');
    if (heroGreeting) heroGreeting.textContent = member ? `Hi, ${member.name}` : 'Welcome back';
    const heroBal = document.getElementById('hero-balance-badge');
    if (heroBal) heroBal.textContent = creditLabel;

    const activeCount = appState.bookings.filter((b) => b.learner_id === activeMemberId && b.status === 'Booked').length;
    document.getElementById('badge-active-sessions').textContent = String(activeCount);
  }

  function switchTab(tabName) {
    activeTab = tabName;
    document.querySelectorAll('[role="tab"]').forEach((btn) => {
      const isSel = btn.dataset.tab === tabName;
      btn.setAttribute('aria-selected', String(isSel));
      btn.tabIndex = isSel ? 0 : -1;
      btn.className = isSel
        ? 'px-4 py-2 rounded-full bg-ink text-white text-sm font-bold whitespace-nowrap transition-colors duration-state-change flex items-center gap-1.5'
        : 'px-4 py-2 rounded-full bg-white text-ink border border-borderline hover:border-ink text-sm font-medium whitespace-nowrap transition-colors duration-state-change flex items-center gap-1.5';
    });
    document.querySelectorAll('.mobile-tab-btn').forEach((btn) => {
      const isSel = btn.dataset.mobileTab === tabName;
      btn.className = isSel
        ? 'mobile-tab-btn py-2 rounded-full bg-lime text-ink flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors'
        : 'mobile-tab-btn py-2 rounded-full text-white flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors';
    });
    ['marketplace', 'wallet', 'sessions', 'mentor'].forEach((t) => {
      document.getElementById(`panel-${t}`).hidden = t !== tabName;
    });
    renderActiveTab();
  }

  function syncCategoryChips() {
    const cat = document.getElementById('filter-category').value;
    document.querySelectorAll('.cat-chip').forEach((chip) => {
      const active = chip.dataset.cat === cat;
      chip.className = active
        ? 'cat-chip px-4 py-1.5 rounded-full bg-ink text-white border border-ink text-xs md:text-sm font-bold whitespace-nowrap transition-colors'
        : 'cat-chip px-4 py-1.5 rounded-full bg-white text-ink border border-borderline hover:border-ink text-xs md:text-sm font-medium whitespace-nowrap transition-colors';
    });
  }

  function renderFeaturedSkills() {
    const strip = document.getElementById('featured-skills-strip');
    if (!strip) return;
    const featured = [...appState.offers]
      .filter((o) => Number(o.open_slots || 0) > 0)
      .sort((a, b) => {
        const ra = a.avg_rating !== null && a.avg_rating !== undefined ? Number(a.avg_rating) : 0;
        const rb = b.avg_rating !== null && b.avg_rating !== undefined ? Number(b.avg_rating) : 0;
        return rb - ra || Number(b.open_slots) - Number(a.open_slots);
      })
      .slice(0, 3);

    strip.innerHTML = featured
      .map((o, idx) => {
        const catStyle = CATEGORY_STYLE[o.category] || CATEGORY_STYLE.Coding;
        const rating = o.avg_rating !== null && o.avg_rating !== undefined ? Number(o.avg_rating).toFixed(1) : 'New';
        const backBg = idx === 0 ? 'bg-lime' : 'bg-[#FAFAFA]';
        return `
          <div class="relative pt-1.5 pl-1.5">
            <div class="absolute inset-0 top-1.5 left-1.5 rounded-[28px] ${backBg} border border-ink/20" aria-hidden="true"></div>
            <div
              role="button"
              tabindex="0"
              data-offer-id="${escapeHtml(o.id)}"
              class="offer-card tilt-card-3d relative bg-white border border-borderline hover:border-ink rounded-[28px] p-4 flex items-center gap-3.5 cursor-pointer"
            >
              <img src="${catStyle.img}" alt="${escapeHtml(o.category)} illustration" class="w-16 h-16 rounded-[18px] object-contain border border-borderline bg-[#FAFAFA] p-1.5 shrink-0">
              <div class="flex-1 min-w-0">
                <div class="flex items-center justify-between gap-2">
                  <span class="px-2.5 py-0.5 rounded-full bg-lime border border-ink text-[11px] font-bold text-ink">${escapeHtml(o.category)}</span>
                  <span class="inline-flex items-center gap-1 text-xs font-bold text-ink">
                    <span class="material-symbols-outlined text-sm text-star" aria-hidden="true">star</span>
                    ${rating}
                  </span>
                </div>
                <h4 class="font-bold text-sm text-ink truncate mt-1.5">${escapeHtml(o.title)}</h4>
                <p class="text-xs text-[#525252] truncate">${escapeHtml(o.mentor_name)} · ${o.cost} cr</p>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    strip.querySelectorAll('.offer-card').forEach((card) => {
      const openCard = () => openSlotModal(card.dataset.offerId);
      card.addEventListener('click', openCard);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openCard();
        }
      });
    });
  }

  function renderMarketplace() {
    syncCategoryChips();
    renderFeaturedSkills();

    const q = document.getElementById('filter-search').value.trim().toLowerCase();
    const cat = document.getElementById('filter-category').value;
    const lvl = document.getElementById('filter-level').value;
    const sort = document.getElementById('filter-sort').value;

    const list = appState.offers.filter((o) => {
      const matchQ =
        !q ||
        o.title.toLowerCase().includes(q) ||
        o.mentor_name.toLowerCase().includes(q);
      const matchCat = cat === 'all' || o.category === cat;
      const matchLvl = lvl === 'all' || o.level === lvl;
      return matchQ && matchCat && matchLvl;
    });

    list.sort((a, b) => {
      if (sort === 'cost-asc') return a.cost - b.cost || a.title.localeCompare(b.title);
      if (sort === 'cost-desc') return b.cost - a.cost || a.title.localeCompare(b.title);
      const ra = a.avg_rating !== null && a.avg_rating !== undefined ? Number(a.avg_rating) : -1;
      const rb = b.avg_rating !== null && b.avg_rating !== undefined ? Number(b.avg_rating) : -1;
      return rb - ra || a.cost - b.cost;
    });

    document.getElementById('marketplace-count').textContent = `${list.length} ${list.length === 1 ? 'skill' : 'skills'}`;
    const grid = document.getElementById('marketplace-grid');

    if (list.length === 0) {
      grid.innerHTML = `
        <div class="md:col-span-2 lg:col-span-3 bg-[#FAFAFA] border border-borderline rounded-[28px] p-10 text-center flex flex-col items-center gap-4">
          <span class="material-symbols-outlined text-4xl text-[#525252]" aria-hidden="true">search_off</span>
          <div>
            <h3 class="text-lg font-extrabold text-ink">No matching skills found</h3>
            <p class="text-sm text-[#525252] mt-1">Try clearing your search or switching category and level filters.</p>
          </div>
          <button id="btn-clear-filters" type="button" class="px-5 py-2.5 rounded-full bg-ink text-white font-bold text-sm hover:opacity-90">
            Clear Filters
          </button>
        </div>
      `;
      document.getElementById('btn-clear-filters').onclick = () => {
        document.getElementById('filter-search').value = '';
        document.getElementById('filter-category').value = 'all';
        document.getElementById('filter-level').value = 'all';
        renderMarketplace();
      };
      return;
    }

    grid.innerHTML = list
      .map((o) => {
        const openCount = Number(o.open_slots || 0);
        const isOwn = o.mentor_id === activeMemberId;
        const isFull = openCount === 0;
        const ratingLabel =
          o.avg_rating !== null && o.avg_rating !== undefined
            ? `${Number(o.avg_rating).toFixed(1)} (${o.rating_count})`
            : 'New';
        const catStyle = CATEGORY_STYLE[o.category] || CATEGORY_STYLE.Coding;
        const initials = getInitials(o.mentor_name);

        let statusPill = `<span class="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-ink text-white text-xs font-bold tabular-nums">${openCount} open ${openCount === 1 ? 'slot' : 'slots'}</span>`;
        if (isFull) {
          statusPill = `<span class="px-3 py-1 rounded-full bg-[#F4F4F4] text-[#525252] border border-borderline text-xs font-bold">Fully Booked</span>`;
        } else if (isOwn) {
          statusPill = `<span class="px-3 py-1 rounded-full bg-lime text-ink border border-ink text-xs font-bold">Your Offer</span>`;
        }

        return `
          <div
            role="button"
            tabindex="0"
            data-offer-id="${escapeHtml(o.id)}"
            aria-disabled="${isFull ? 'true' : 'false'}"
            class="offer-card border border-borderline rounded-[28px] p-5 flex flex-col justify-between gap-4 ${
              isFull
                ? 'bg-[#FAFAFA] opacity-80 cursor-not-allowed'
                : 'tilt-card-3d bg-white hover:border-ink cursor-pointer'
            } focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <div class="flex flex-col gap-3.5">
              <div class="flex items-start justify-between gap-3">
                <img
                  src="${catStyle.img}"
                  alt="${escapeHtml(o.category)} illustration"
                  class="w-16 h-16 rounded-[18px] object-contain border border-borderline shrink-0 bg-[#FAFAFA] p-1.5"
                >
                <span class="px-3 py-1 rounded-full bg-lime text-ink border border-ink text-xs font-bold tabular-nums shrink-0">${o.cost} ${o.cost === 1 ? 'credit' : 'credits'}</span>
              </div>

              <div class="flex flex-wrap items-center gap-1.5">
                <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${catStyle.pill}">
                  <span class="material-symbols-outlined text-xs" aria-hidden="true">${catStyle.icon}</span>
                  ${escapeHtml(o.category)}
                </span>
                <span class="px-2.5 py-0.5 rounded-full bg-white border border-borderline text-[11px] font-medium text-[#525252]">${escapeHtml(o.level)}</span>
              </div>

              <div>
                <h3 class="text-lg font-extrabold text-ink leading-snug">${escapeHtml(o.title)}</h3>
                <div class="flex items-center gap-2 mt-2">
                  <span class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-ink text-lime text-[10px] font-bold" aria-hidden="true">${escapeHtml(initials)}</span>
                  <p class="text-sm font-medium text-[#404040]">${escapeHtml(o.mentor_name)}</p>
                </div>
              </div>
            </div>

            <div class="flex items-center justify-between border-t border-borderline pt-3.5">
              <span class="inline-flex items-center gap-1 text-xs font-bold text-ink tabular-nums">
                <span class="material-symbols-outlined text-sm text-star" aria-hidden="true">star</span>
                ${ratingLabel} · ${o.duration_min}m
              </span>
              ${statusPill}
            </div>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('.offer-card').forEach((card) => {
      const openCard = () => openSlotModal(card.dataset.offerId);
      card.addEventListener('click', openCard);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openCard();
        }
      });
    });
  }

  function openSlotModal(offerId) {
    const offer = getOfferById(offerId);
    if (!offer) return;

    if (offer.mentor_id === activeMemberId) {
      showFeedback('error', 'You cannot book your own offer. Switch members or manage slots in Mentor Desk.');
      return;
    }
    if (Number(offer.open_slots) === 0) {
      showFeedback('error', `"${offer.title}" is currently Fully Booked and cannot be booked.`);
      return;
    }

    activeOfferId = offerId;
    selectedSlotId = null;
    const catStyle = CATEGORY_STYLE[offer.category] || CATEGORY_STYLE.Coding;
    const activeCount = appState.bookings.filter((b) => b.learner_id === activeMemberId && b.status === 'Booked').length;

    document.getElementById('slot-modal-meta').textContent = `${offer.category} · ${offer.level} · ${offer.duration_min} min`;
    document.getElementById('slot-modal-cover').src = catStyle.img;
    document.getElementById('slot-modal-title').textContent = offer.title;
    document.getElementById('slot-modal-mentor-avatar').textContent = getInitials(offer.mentor_name);
    document.getElementById('slot-modal-mentor').textContent = `Mentor: ${offer.mentor_name}`;
    document.getElementById('slot-modal-rating').innerHTML = `
      <span class="material-symbols-outlined text-sm text-star" aria-hidden="true">star</span>
      <span>${offer.avg_rating !== null && offer.avg_rating !== undefined ? `${Number(offer.avg_rating).toFixed(1)} (${offer.rating_count})` : 'New'}</span>
    `;
    document.getElementById('slot-modal-active-text').textContent = `active bookings ${activeCount}/3`;
    document.getElementById('slot-modal-ring-label').textContent = `${activeCount}/3`;
    const ring = document.getElementById('slot-modal-progress-ring');
    if (ring) {
      const circumference = 119.38;
      ring.style.strokeDashoffset = String(circumference * (1 - Math.min(activeCount, 3) / 3));
    }

    document.getElementById('slot-modal-cost').textContent = `${offer.cost} ${offer.cost === 1 ? 'credit' : 'credits'}`;
    document.getElementById('slot-modal-error').hidden = true;
    document.getElementById('btn-confirm-book').disabled = true;

    renderSlotModalList(offer);
    document.getElementById('modal-slot-picker').showModal();
  }

  function renderSlotModalList(offer) {
    const now = Date.now();
    const sevenDays = now + 7 * DAY_MS;
    const slots = appState.slots
      .filter((s) => s.offer_id === offer.id && new Date(s.start_at).getTime() <= sevenDays)
      .sort((a, b) => new Date(a.start_at) - new Date(b.start_at));

    const listEl = document.getElementById('slot-modal-list');
    if (slots.length === 0) {
      listEl.innerHTML = `<p class="col-span-2 text-sm text-[#525252]">No slots scheduled in the next 7 days.</p>`;
      return;
    }

    listEl.innerHTML = slots
      .map((s) => {
        const startMs = new Date(s.start_at).getTime();
        const isPast = startMs <= now || s.status === 'Past';
        const isBooked = s.status === 'Booked';
        const isOpen = s.status === 'Open' && startMs > now;
        const isSelected = selectedSlotId === s.id;

        let statusText = 'Open';
        let cls = 'border-borderline bg-white hover:border-ink cursor-pointer';
        if (isPast) {
          statusText = 'Past';
          cls = 'border-borderline bg-[#FAFAFA] text-[#737373] opacity-60 cursor-not-allowed';
        } else if (isBooked) {
          statusText = 'Booked';
          cls = 'border-borderline bg-[#FAFAFA] text-[#737373] opacity-60 cursor-not-allowed';
        } else if (isSelected) {
          cls = 'border-ink bg-lime text-ink cursor-pointer';
        }

        return `
          <button
            type="button"
            data-slot-id="${escapeHtml(s.id)}"
            data-slot-open="${isOpen}"
            class="slot-choice px-4 py-3 rounded-[20px] border text-left flex flex-col gap-0.5 transition-colors duration-state-change ${cls}"
          >
            <span class="text-xs font-bold tabular-nums">${fmtDateTime(s.start_at)}</span>
            <span class="text-[11px] font-medium ${isSelected ? 'text-ink' : isOpen ? 'text-ink' : 'text-[#737373]'}">${statusText}</span>
          </button>
        `;
      })
      .join('');

    listEl.querySelectorAll('.slot-choice').forEach((btn) => {
      btn.onclick = () => {
        const errBox = document.getElementById('slot-modal-error');
        if (btn.dataset.slotOpen !== 'true') {
          errBox.className = 'px-4 py-2.5 rounded-[18px] bg-light-error-container text-light-on-error-container text-xs font-medium';
          errBox.textContent = 'This slot is already taken or in the past. Please choose an open slot.';
          errBox.hidden = false;
          return;
        }
        errBox.hidden = true;
        selectedSlotId = btn.dataset.slotId;
        document.getElementById('btn-confirm-book').disabled = false;
        renderSlotModalList(offer);
      };
    });
  }

  async function attemptBooking() {
    if (busy || !activeOfferId || !selectedSlotId) return;
    const errBox = document.getElementById('slot-modal-error');
    const bookBtn = document.getElementById('btn-confirm-book');
    busy = true;
    bookBtn.disabled = true;
    bookBtn.textContent = 'Booking...';

    try {
      const res = await window.SkillSwapAPI.bookSlot(activeMemberId, selectedSlotId);
      document.getElementById('modal-slot-picker').close();
      await refreshData();
      showFeedback(
        'success',
        `Session booked! Unique Booking ID: ${res.booking_id} (${res.skill_title} · -${res.credits_deducted} credits).`
      );
    } catch (err) {
      errBox.className = 'px-gutter-md py-gutter-sm rounded bg-light-error-container text-light-on-error-container font-body text-body-sm';
      errBox.textContent = err.message;
      errBox.hidden = false;
    } finally {
      busy = false;
      bookBtn.textContent = 'Book Slot';
      bookBtn.disabled = !selectedSlotId;
    }
  }

  function renderWallet() {
    const member = getActiveMember();
    const bal = member ? member.balance : 10;
    const activeCount = appState.bookings.filter((b) => b.learner_id === activeMemberId && b.status === 'Booked').length;
    document.getElementById('wallet-current-balance').textContent = `${bal} ${bal === 1 ? 'credit' : 'credits'}`;
    document.getElementById('wallet-active-bookings').textContent = `${activeCount} / 3`;

    const txs = appState.ledger.filter((entry) => entry.member_id === activeMemberId);
    const container = document.getElementById('wallet-transactions-container');
    if (txs.length === 0) {
      container.innerHTML = `
        <div class="bg-[#FAFAFA] border border-borderline rounded-[28px] p-10 text-center flex flex-col items-center gap-3">
          <span class="material-symbols-outlined text-4xl text-[#525252]" aria-hidden="true">receipt_long</span>
          <h4 class="text-base font-extrabold text-ink">No transactions yet</h4>
          <p class="text-sm text-[#525252] max-w-md">
            Book a session in the Marketplace or mark a mentored session completed to see credit activity here.
          </p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="w-full overflow-x-auto bg-white border border-borderline rounded-[28px]">
        <table class="w-full text-left border-collapse">
          <thead class="bg-[#FAFAFA] border-b border-borderline">
            <tr>
              <th scope="col" class="px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-[#525252]">Date</th>
              <th scope="col" class="px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-[#525252]">Type</th>
              <th scope="col" class="px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-[#525252]">Related Session</th>
              <th scope="col" class="px-5 py-3.5 text-right text-xs font-bold uppercase tracking-wider text-[#525252]">Amount</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-borderline">
            ${txs
              .map((tx) => {
                const sign = tx.amount > 0 ? `+${tx.amount}` : `${tx.amount}`;
                const amtColor = tx.amount > 0 ? 'text-ink bg-lime px-2.5 py-0.5 rounded-full border border-ink' : 'text-light-error font-bold';
                const typeLabel = tx.entry_type.charAt(0).toUpperCase() + tx.entry_type.slice(1);
                const sessionLabel = tx.booking_id ? `${tx.skill_title} (${tx.booking_id})` : tx.skill_title;
                return `
                  <tr>
                    <td class="px-5 py-3.5 text-xs text-[#525252] tabular-nums whitespace-nowrap">${fmtDateTime(tx.created_at)}</td>
                    <td class="px-5 py-3.5 text-sm font-bold text-ink">${escapeHtml(typeLabel)}</td>
                    <td class="px-5 py-3.5 text-sm text-ink">${escapeHtml(sessionLabel)}</td>
                    <td class="px-5 py-3.5 text-right text-sm font-bold tabular-nums"><span class="${amtColor}">${sign}</span></td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderSessions() {
    const myBookings = appState.bookings
      .filter((b) => b.learner_id === activeMemberId)
      .sort((a, b) => new Date(b.start_at) - new Date(a.start_at));

    document.getElementById('sessions-count').textContent = `${myBookings.length} ${myBookings.length === 1 ? 'session' : 'sessions'}`;
    const listEl = document.getElementById('sessions-list');

    if (myBookings.length === 0) {
      listEl.innerHTML = `
        <div class="md:col-span-2 lg:col-span-3 bg-[#FAFAFA] border border-borderline rounded-[28px] p-10 text-center flex flex-col items-center gap-4">
          <span class="material-symbols-outlined text-4xl text-[#525252]" aria-hidden="true">event_busy</span>
          <div>
            <h3 class="text-lg font-extrabold text-ink">No sessions booked yet</h3>
            <p class="text-sm text-[#525252] mt-1">Explore the Marketplace to book a peer-led skill session with your time credits.</p>
          </div>
          <button id="btn-go-marketplace" type="button" class="px-5 py-2.5 rounded-full bg-ink text-white font-bold text-sm hover:opacity-90">
            Browse Marketplace
          </button>
        </div>
      `;
      document.getElementById('btn-go-marketplace').onclick = () => switchTab('marketplace');
      return;
    }

    const now = Date.now();
    listEl.innerHTML = myBookings
      .map((b) => {
        const offer = getOfferById(b.offer_id);
        const title = offer ? offer.title : b.offer_id;
        const mentorName = offer ? offer.mentor_name : 'Mentor';
        const startMs = new Date(b.start_at).getTime();

        let badgeCls = 'bg-lime text-ink border border-ink';
        if (b.status === 'Completed') badgeCls = 'bg-ink text-white';
        if (b.status === 'Cancelled') badgeCls = 'bg-[#F4F4F4] text-[#525252] border border-borderline';

        const canCancel = b.status === 'Booked' && startMs > now;
        let footerHtml = '';
        if (canCancel) {
          footerHtml = `
            <footer class="flex items-center justify-end border-t border-borderline pt-3.5">
              <button type="button" data-cancel-id="${escapeHtml(b.id)}" class="btn-cancel-session px-4 py-2 rounded-full bg-white text-light-error border border-borderline hover:border-light-error text-xs font-bold transition-colors duration-state-change">
                Cancel Session
              </button>
            </footer>
          `;
        } else if (b.status === 'Booked' && startMs <= now) {
          footerHtml = `
            <footer class="flex items-center justify-between border-t border-borderline pt-3.5">
              <span class="text-xs text-[#525252]">Session already started — cancellation closed.</span>
            </footer>
          `;
        } else if (b.status === 'Completed') {
          if (b.rating) {
            footerHtml = `
              <footer class="flex items-center justify-between border-t border-borderline pt-3.5">
                <span class="text-xs text-[#525252]">Your rating</span>
                <span class="inline-flex items-center gap-1 text-xs font-bold text-ink tabular-nums"><span class="material-symbols-outlined text-sm text-star" aria-hidden="true">star</span>${b.rating} / 5 (Submitted)</span>
              </footer>
            `;
          } else {
            footerHtml = `
              <footer class="flex flex-wrap items-center justify-between gap-2 border-t border-borderline pt-3.5">
                <span class="text-xs font-bold text-ink">Rate session (1–5):</span>
                <div class="flex items-center gap-1.5">
                  ${[1, 2, 3, 4, 5]
                    .map(
                      (n) => `
                    <button type="button" data-rate-id="${escapeHtml(b.id)}" data-rate-val="${n}" class="btn-rate-session w-8 h-8 rounded-full border border-borderline bg-white hover:bg-lime hover:border-ink text-xs font-bold text-ink transition-colors">
                      ${n}
                    </button>
                  `
                    )
                    .join('')}
                </div>
              </footer>
            `;
          }
        }

        return `
          <article class="bg-white border border-borderline rounded-[28px] p-5 flex flex-col justify-between gap-4">
            <header class="flex items-start justify-between gap-3">
              <div>
                <p class="text-[11px] font-bold uppercase tracking-wider text-[#525252]">${escapeHtml(b.id)}</p>
                <h3 class="text-lg font-extrabold text-ink mt-1">${escapeHtml(title)}</h3>
                <p class="text-sm text-[#525252]">Mentor: ${escapeHtml(mentorName)}</p>
              </div>
              <span class="px-3 py-1 rounded-full text-xs font-bold ${badgeCls}">${escapeHtml(b.status)}</span>
            </header>
            <div class="flex flex-wrap items-center justify-between gap-3 border-t border-borderline pt-3.5">
              <span class="text-xs font-medium text-[#525252] tabular-nums">${fmtDateTime(b.start_at)}</span>
              <span class="px-3 py-1 rounded-full bg-lime border border-ink text-xs font-bold text-ink tabular-nums">${b.credits} ${b.credits === 1 ? 'credit' : 'credits'}</span>
            </div>
            ${footerHtml}
          </article>
        `;
      })
      .join('');

    listEl.querySelectorAll('.btn-cancel-session').forEach((btn) => {
      btn.onclick = () => confirmCancelSession(btn.dataset.cancelId);
    });
    listEl.querySelectorAll('.btn-rate-session').forEach((btn) => {
      btn.onclick = () => submitRating(btn.dataset.rateId, Number(btn.dataset.rateVal));
    });
  }

  function confirmCancelSession(bookingId) {
    const b = appState.bookings.find((x) => x.id === bookingId);
    if (!b) return;
    const offer = getOfferById(b.offer_id);
    const title = offer ? offer.title : b.offer_id;
    const mentorName = offer ? offer.mentor_name : 'Mentor';
    const hoursLeft = (new Date(b.start_at).getTime() - Date.now()) / HOUR_MS;
    const refund = hoursLeft >= 2 ? b.credits : Math.floor(b.credits / 2);
    const policyNote =
      hoursLeft >= 2
        ? 'Because 2 hours or more remain before start time, you will receive a full refund.'
        : 'Because less than 2 hours remain before start time, you will receive a 50% refund (rounded down).';

    openConfirmModal(
      `Cancel ${b.id}?`,
      `Cancel "${title}" with ${mentorName}? ${policyNote} Estimated refund: ${refund} ${refund === 1 ? 'credit' : 'credits'}.`,
      'Confirm Cancellation',
      async () => {
        try {
          const res = await window.SkillSwapAPI.cancelBooking(activeMemberId, b.id);
          await refreshData();
          showFeedback('success', `Session ${res.booking_id} cancelled. Refunded ${res.refund} ${res.refund === 1 ? 'credit' : 'credits'} to your wallet.`);
        } catch (err) {
          showFeedback('error', err.message);
        }
      }
    );
  }

  async function submitRating(bookingId, val) {
    if (busy) return;
    busy = true;
    try {
      const res = await window.SkillSwapAPI.rateBooking(activeMemberId, bookingId, val);
      await refreshData();
      showFeedback('success', `Thank you! Submitted a ${res.rating}/5 rating for ${res.booking_id}.`);
    } catch (err) {
      showFeedback('error', err.message);
    } finally {
      busy = false;
    }
  }

  function renderMentorDesk() {
    const myOfferIds = new Set(appState.offers.filter((o) => o.mentor_id === activeMemberId).map((o) => o.id));
    const mentorBookings = appState.bookings
      .filter((b) => myOfferIds.has(b.offer_id))
      .sort((a, b) => new Date(a.start_at) - new Date(b.start_at));

    document.getElementById('mentor-bookings-count').textContent = `${mentorBookings.length} ${mentorBookings.length === 1 ? 'booking' : 'bookings'}`;
    const listEl = document.getElementById('mentor-bookings-list');

    if (mentorBookings.length === 0) {
      listEl.innerHTML = `
        <div class="md:col-span-2 bg-[#FAFAFA] border border-borderline rounded-[28px] p-10 text-center flex flex-col items-center gap-3">
          <span class="material-symbols-outlined text-4xl text-[#525252]" aria-hidden="true">school</span>
          <h4 class="text-base font-extrabold text-ink">No bookings on your offers yet</h4>
          <p class="text-sm text-[#525252] max-w-md">
            Publish a skill offer on the left with open time slots so peers can book sessions with you.
          </p>
        </div>
      `;
      return;
    }

    const now = Date.now();
    listEl.innerHTML = mentorBookings
      .map((b) => {
        const offer = getOfferById(b.offer_id);
        const title = offer ? offer.title : b.offer_id;
        const learnerName = getMemberName(b.learner_id);
        const hasStarted = now >= new Date(b.start_at).getTime();

        let badgeCls = 'bg-lime text-ink border border-ink';
        if (b.status === 'Completed') badgeCls = 'bg-ink text-white';
        if (b.status === 'Cancelled') badgeCls = 'bg-[#F4F4F4] text-[#525252] border border-borderline';

        let actionHtml = '';
        if (b.status === 'Booked') {
          actionHtml = `
            <div class="flex flex-wrap items-center justify-between gap-2 border-t border-borderline pt-3.5">
              <span class="text-xs text-[#525252]">
                ${hasStarted ? 'Session start time reached.' : 'Enabled after start time.'}
              </span>
              <button
                type="button"
                data-complete-id="${escapeHtml(b.id)}"
                ${hasStarted ? '' : 'disabled'}
                class="btn-mark-completed px-4 py-2 rounded-full bg-ink text-white hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold"
              >
                Mark Completed
              </button>
            </div>
          `;
        }

        return `
          <article class="bg-white border border-borderline rounded-[28px] p-5 flex flex-col justify-between gap-4">
            <header class="flex items-start justify-between gap-3">
              <div>
                <p class="text-[11px] font-bold uppercase tracking-wider text-[#525252]">${escapeHtml(b.id)} · Learner: ${escapeHtml(learnerName)}</p>
                <h4 class="text-base font-extrabold text-ink mt-1">${escapeHtml(title)}</h4>
              </div>
              <span class="px-3 py-1 rounded-full text-xs font-bold ${badgeCls}">${escapeHtml(b.status)}</span>
            </header>
            <div class="flex items-center justify-between text-xs text-[#525252] tabular-nums">
              <span>${fmtDateTime(b.start_at)} (${b.duration_min} min)</span>
              <span class="px-2.5 py-0.5 rounded-full bg-lime border border-ink font-bold text-ink">+${b.credits} ${b.credits === 1 ? 'credit' : 'credits'}</span>
            </div>
            ${actionHtml}
          </article>
        `;
      })
      .join('');

    listEl.querySelectorAll('.btn-mark-completed').forEach((btn) => {
      btn.onclick = async () => {
        if (busy) return;
        busy = true;
        btn.disabled = true;
        try {
          const res = await window.SkillSwapAPI.completeBooking(activeMemberId, btn.dataset.completeId);
          await refreshData();
          showFeedback('success', `Marked ${res.booking_id} completed! Earned +${res.earned} ${res.earned === 1 ? 'credit' : 'credits'}.`);
        } catch (err) {
          showFeedback('error', err.message);
          btn.disabled = false;
        } finally {
          busy = false;
        }
      };
    });
  }

  function renderDraftSlots() {
    const container = document.getElementById('offer-slots-draft');
    container.innerHTML = draftSlots
      .map(
        (ts, idx) => `
      <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-lime border border-ink text-xs font-bold text-ink tabular-nums">
        ${fmtDateTime(ts)}
        <button type="button" data-idx="${idx}" aria-label="Remove slot" class="hover:text-light-error font-extrabold">×</button>
      </span>
    `
      )
      .join('');
    container.querySelectorAll('button').forEach((btn) => {
      btn.onclick = () => {
        draftSlots.splice(Number(btn.dataset.idx), 1);
        renderDraftSlots();
      };
    });
  }

  function openConfirmModal(title, body, okLabel, onOk) {
    document.getElementById('confirm-modal-title').textContent = title;
    document.getElementById('confirm-modal-body').textContent = body;
    document.getElementById('btn-confirm-ok').textContent = okLabel;
    pendingConfirm = onOk;
    document.getElementById('modal-confirm').showModal();
  }

  function renderActiveTab() {
    if (activeTab === 'marketplace') renderMarketplace();
    if (activeTab === 'wallet') renderWallet();
    if (activeTab === 'sessions') renderSessions();
    if (activeTab === 'mentor') renderMentorDesk();
  }

  // Event wiring
  document.getElementById('member-switcher').addEventListener('change', async (e) => {
    activeMemberId = e.target.value;
    saveMemberId(activeMemberId);
    try {
      await refreshData();
    } catch (err) {
      showFeedback('error', err.message);
    }
  });

  document.querySelectorAll('[role="tab"]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll('.mobile-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.mobileTab));
  });

  document.querySelectorAll('.cat-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.getElementById('filter-category').value = chip.dataset.cat;
      renderMarketplace();
    });
  });

  const welcomeEl = document.getElementById('welcome-screen');
  const appRootEl = document.getElementById('app-root');
  function enterApp() {
    if (welcomeEl) welcomeEl.hidden = true;
    if (appRootEl) appRootEl.hidden = false;
    try {
      window.sessionStorage.setItem('skillswap_entered', '1');
    } catch (_) {}
  }
  function showWelcome() {
    if (welcomeEl) welcomeEl.hidden = false;
    if (appRootEl) appRootEl.hidden = true;
  }
  try {
    if (window.sessionStorage.getItem('skillswap_entered') === '1') {
      enterApp();
    }
  } catch (_) {}

  const btnLetsStart = document.getElementById('btn-lets-start');
  if (btnLetsStart) btnLetsStart.addEventListener('click', enterApp);
  const btnShowWelcome = document.getElementById('btn-show-welcome');
  if (btnShowWelcome) btnShowWelcome.addEventListener('click', showWelcome);

  const welcomeCard3d = document.getElementById('welcome-3d-card');
  if (welcomeCard3d) {
    welcomeCard3d.style.transform = 'rotateX(3deg) rotateY(-5deg)';
    welcomeCard3d.addEventListener('pointermove', (e) => {
      const rect = welcomeCard3d.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      welcomeCard3d.style.transform = `rotateX(${(-ny * 12).toFixed(2)}deg) rotateY(${(nx * 14).toFixed(2)}deg)`;
    });
    welcomeCard3d.addEventListener('pointerleave', () => {
      welcomeCard3d.style.transform = 'rotateX(3deg) rotateY(-5deg)';
    });
  }

  ['filter-search', 'filter-category', 'filter-level', 'filter-sort'].forEach((id) => {
    document.getElementById(id).addEventListener('input', renderMarketplace);
    document.getElementById(id).addEventListener('change', renderMarketplace);
  });

  document.getElementById('btn-close-slot-modal').onclick = () => document.getElementById('modal-slot-picker').close();
  document.getElementById('btn-cancel-slot-modal').onclick = () => document.getElementById('modal-slot-picker').close();
  document.getElementById('btn-confirm-book').onclick = attemptBooking;

  document.getElementById('btn-reset-demo').onclick = () => {
    openConfirmModal(
      'Reset Demo Data?',
      'This restores all 6 members to their initial demo balances, offers, bookings, and ledger history.',
      'Reset Demo',
      async () => {
        try {
          await window.SkillSwapAPI.resetDemo();
          draftSlots = [];
          renderDraftSlots();
          await refreshData();
          showFeedback('success', 'Demo data has been reset to the initial state.');
        } catch (err) {
          const msg = err.message && err.message.includes('reset_demo')
            ? 'reset_demo() is not installed in Supabase yet. Run the reset_demo() block from schema.sql in the Supabase SQL Editor, then try again.'
            : err.message;
          showFeedback('error', msg);
        }
      }
    );
  };

  document.getElementById('btn-confirm-cancel').onclick = () => {
    pendingConfirm = null;
    document.getElementById('modal-confirm').close();
  };

  document.getElementById('btn-confirm-ok').onclick = async () => {
    const fn = pendingConfirm;
    pendingConfirm = null;
    document.getElementById('modal-confirm').close();
    if (fn) await fn();
  };

  document.getElementById('btn-add-slot').onclick = () => {
    const input = document.getElementById('offer-slot-input');
    const err = document.getElementById('err-offer-slots');
    if (!input.value) {
      err.textContent = 'Pick a date and time before adding a slot.';
      err.hidden = false;
      return;
    }
    const ts = new Date(input.value).getTime();
    const now = Date.now();
    if (Number.isNaN(ts) || ts <= now || ts > now + 7 * DAY_MS) {
      err.textContent = 'Time slot must be in the future and within the next 7 days.';
      err.hidden = false;
      return;
    }
    err.hidden = true;
    draftSlots.push(new Date(ts).toISOString());
    input.value = '';
    renderDraftSlots();
  };

  document.getElementById('create-offer-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;

    const title = document.getElementById('offer-title').value.trim();
    const category = document.getElementById('offer-category').value;
    const level = document.getElementById('offer-level').value;
    const duration = Number(document.getElementById('offer-duration').value);
    const cost = Number(document.getElementById('offer-cost').value);

    const setErr = (id, msg) => {
      const el = document.getElementById(id);
      el.textContent = msg || '';
      el.hidden = !msg;
    };

    let valid = true;
    if (!title) { setErr('err-offer-title', 'Please enter a skill title.'); valid = false; } else setErr('err-offer-title', '');
    if (!category) { setErr('err-offer-category', 'Select a category.'); valid = false; } else setErr('err-offer-category', '');
    if (!level) { setErr('err-offer-level', 'Select a level.'); valid = false; } else setErr('err-offer-level', '');
    if (!Number.isInteger(cost) || cost < 1 || cost > 5) { setErr('err-offer-cost', 'Cost must be a whole number between 1 and 5.'); valid = false; } else setErr('err-offer-cost', '');
    if (draftSlots.length === 0) { setErr('err-offer-slots', 'Add at least one future time slot within the next 7 days.'); valid = false; } else setErr('err-offer-slots', '');

    if (!valid) return;

    const submitBtn = document.getElementById('btn-publish-offer');
    busy = true;
    submitBtn.disabled = true;
    try {
      await window.SkillSwapAPI.createOffer({
        mentorId: activeMemberId,
        title,
        category,
        level,
        durationMin: duration,
        cost,
        slotStarts: draftSlots
      });
      document.getElementById('create-offer-form').reset();
      draftSlots = [];
      renderDraftSlots();
      await refreshData();
      showFeedback('success', `Published offer "${title}"! It is now live in the Marketplace.`);
    } catch (err) {
      showFeedback('error', err.message);
    } finally {
      busy = false;
      submitBtn.disabled = false;
    }
  });

  // 3D Hero Infographic Interaction
  const stage3d = document.getElementById('hero-3d-stage');
  const scene3d = document.getElementById('hero-3d-scene');
  if (stage3d && scene3d) {
    scene3d.style.transform = 'rotateX(4deg) rotateY(-6deg)';
    stage3d.addEventListener('pointermove', (e) => {
      const rect = stage3d.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      scene3d.style.transform = `rotateX(${(-ny * 14).toFixed(2)}deg) rotateY(${(nx * 16).toFixed(2)}deg)`;
    });
    stage3d.addEventListener('pointerleave', () => {
      scene3d.style.transform = 'rotateX(4deg) rotateY(-6deg)';
    });
  }

  const STEP_TILT = {
    '1': 'rotateX(5deg) rotateY(-7deg)',
    '2': 'rotateX(1deg) rotateY(4deg)',
    '3': 'rotateX(-5deg) rotateY(7deg)'
  };

  document.querySelectorAll('.hero-step-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const step = btn.dataset['3dStep'];
      if (scene3d && STEP_TILT[step]) {
        scene3d.style.transform = STEP_TILT[step];
      }
      document.querySelectorAll('.hero-step-btn').forEach((b) => {
        const active = b.dataset['3dStep'] === step;
        b.className = active
          ? 'hero-step-btn px-3 py-2 rounded-full bg-ink text-white border border-ink flex items-center justify-center gap-1.5 text-xs font-bold transition-colors duration-state-change'
          : 'hero-step-btn px-3 py-2 rounded-full bg-white text-ink border border-borderline hover:border-ink flex items-center justify-center gap-1.5 text-xs font-medium transition-colors duration-state-change';
      });
      [1, 2, 3].forEach((n) => {
        const card = document.getElementById(`hero-3d-card-${n}`);
        if (card) card.classList.toggle('hero-3d-active', String(n) === step);
      });
    });
  });

  // Boot
  refreshData().catch((err) => {
    showFeedback('error', `Unable to connect to SkillSwap database: ${err.message}`);
  });
})();
