import { supabase, isSupabaseConfigured, type ScoreRow } from '../supabase';

export async function fetchTopScores(limit = 10): Promise<ScoreRow[]> {
  if (!isSupabaseConfigured || !supabase) return [];

  const { data, error } = await supabase
    .from('scores')
    .select('id, user_id, username, score, created_at')
    .order('score', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data ?? [];
}

export async function upsertBestScore(score: number): Promise<{ saved: boolean; reason?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { saved: false, reason: 'not_configured' };
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { saved: false, reason: 'guest' };
  }

  const username =
    (user.user_metadata?.username as string | undefined)?.trim() ||
    user.email?.split('@')[0] ||
    'Oyuncu';

  const { data: existing, error: selectError } = await supabase
    .from('scores')
    .select('id, score')
    .eq('user_id', user.id)
    .order('score', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (selectError) throw selectError;

  if (existing && existing.score >= score) {
    return { saved: false, reason: 'not_higher' };
  }

  if (existing) {
    const { error: updateError } = await supabase
      .from('scores')
      .update({ score, username, created_at: new Date().toISOString() })
      .eq('id', existing.id)
      .eq('user_id', user.id);

    if (updateError) throw updateError;
    return { saved: true };
  }

  const { error: insertError } = await supabase.from('scores').insert({
    user_id: user.id,
    username,
    score,
  });

  if (insertError) throw insertError;
  return { saved: true };
}
