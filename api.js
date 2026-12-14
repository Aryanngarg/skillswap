(function (globalScope) {
  function getClient() {
    const cfg = globalScope.SKILLSWAP_CONFIG;
    if (!cfg || !cfg.supabaseUrl || !cfg.supabaseAnonKey) {
      throw new Error('Missing Supabase configuration in config.js');
    }
    if (!globalScope.supabase || typeof globalScope.supabase.createClient !== 'function') {
      throw new Error('Supabase JS client not loaded');
    }
    if (!globalScope.__skillswapSupabaseClient) {
      globalScope.__skillswapSupabaseClient = globalScope.supabase.createClient(
        cfg.supabaseUrl,
        cfg.supabaseAnonKey
      );
    }
    return globalScope.__skillswapSupabaseClient;
  }

  function unwrapRpc(res) {
    if (res.error) {
      throw new Error(res.error.message || 'Database request failed');
    }
    return res.data;
  }

  async function fetchState() {
    const sb = getClient();
    const [membersRes, offersRes, slotsRes, bookingsRes, ledgerRes] = await Promise.all([
      sb.from('member_balances').select('id, name, starting_credits, is_hidden, balance').eq('is_hidden', false).order('id'),
      sb.from('offer_summaries').select('id, title, mentor_id, mentor_name, category, level, duration_min, cost, avg_rating, rating_count, open_slots, created_at').order('created_at', { ascending: false }).order('id'),
      sb.from('slots').select('id, offer_id, start_at, status').order('start_at', { ascending: true }),
      sb.from('bookings').select('id, offer_id, slot_id, learner_id, start_at, duration_min, credits, status, rating, created_at').order('created_at', { ascending: false }),
      sb.from('ledger').select('id, member_id, entry_type, amount, booking_id, skill_title, created_at').order('created_at', { ascending: false }).order('id', { ascending: false })
    ]);

    for (const r of [membersRes, offersRes, slotsRes, bookingsRes, ledgerRes]) {
      if (r.error) throw new Error(r.error.message || 'Failed to load SkillSwap data');
    }

    return {
      members: membersRes.data || [],
      offers: offersRes.data || [],
      slots: slotsRes.data || [],
      bookings: bookingsRes.data || [],
      ledger: ledgerRes.data || []
    };
  }

  async function bookSlot(learnerId, slotId) {
    const sb = getClient();
    return unwrapRpc(await sb.rpc('book_slot', { p_learner_id: learnerId, p_slot_id: slotId }));
  }

  async function cancelBooking(memberId, bookingId) {
    const sb = getClient();
    return unwrapRpc(await sb.rpc('cancel_booking', { p_member_id: memberId, p_booking_id: bookingId }));
  }

  async function completeBooking(mentorId, bookingId) {
    const sb = getClient();
    return unwrapRpc(await sb.rpc('complete_booking', { p_mentor_id: mentorId, p_booking_id: bookingId }));
  }

  async function rateBooking(learnerId, bookingId, rating) {
    const sb = getClient();
    return unwrapRpc(await sb.rpc('rate_booking', { p_learner_id: learnerId, p_booking_id: bookingId, p_rating: rating }));
  }

  async function createOffer({ mentorId, title, category, level, durationMin, cost, slotStarts }) {
    const sb = getClient();
    return unwrapRpc(await sb.rpc('create_offer', {
      p_mentor_id: mentorId,
      p_title: title,
      p_category: category,
      p_level: level,
      p_duration_min: durationMin,
      p_cost: cost,
      p_slot_starts: slotStarts
    }));
  }

  async function resetDemo() {
    const sb = getClient();
    return unwrapRpc(await sb.rpc('reset_demo'));
  }

  globalScope.SkillSwapAPI = {
    fetchState,
    bookSlot,
    cancelBooking,
    completeBooking,
    rateBooking,
    createOffer,
    resetDemo
  };
})(typeof window !== 'undefined' ? window : globalThis);
