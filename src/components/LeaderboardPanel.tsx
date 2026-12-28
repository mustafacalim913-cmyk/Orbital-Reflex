import { useEffect, useState } from 'react';
import { fetchTopScores } from '../service/scores';
import type { ScoreRow } from '../supabase';

export function LeaderboardPanel({ refreshKey = 0 }: { refreshKey?: number }) {
  const [rows, setRows] = useState<ScoreRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchTopScores(10)
      .then((data) => {
        if (active) setRows(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  return (
    <div>
      <h3>Liderlik Tablosu (Top 10)</h3>
      {loading ? (
        <p>Yükleniyor...</p>
      ) : rows.length === 0 ? (
        <p>Henüz kayıtlı skor yok.</p>
      ) : (
        <ol>
          {rows.map((r) => (
            <li key={r.id}>
              {r.username} — {r.score}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
