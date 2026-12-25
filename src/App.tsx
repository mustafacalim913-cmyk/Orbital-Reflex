import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase, type ScoreRow } from './supabase';

const LOCAL_SCORES_KEY = 'orbital_reflex_local_scores_v1';

function loadLocalScores(): ScoreRow[] {
  try {
    const raw = localStorage.getItem(LOCAL_SCORES_KEY);
    return raw ? (JSON.parse(raw) as ScoreRow[]) : [];
  } catch {
    return [];
  }
}

function saveLocalScore(username: string, score: number): ScoreRow[] {
  const current = loadLocalScores();
  const next: ScoreRow[] = [
    ...current,
    {
      id: crypto.randomUUID(),
      user_id: 'local',
      username,
      score,
      created_at: new Date().toISOString(),
    },
  ]
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);

  localStorage.setItem(LOCAL_SCORES_KEY, JSON.stringify(next));
  return next;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [authMsg, setAuthMsg] = useState('');

  const [scores, setScores] = useState<ScoreRow[]>([]);
  const [scoreStatus, setScoreStatus] = useState('');
  const [gameState, setGameState] = useState<'menu' | 'playing' | 'gameover'>('menu');
  const [hudScore, setHudScore] = useState(0);
  const [finalScore, setFinalScore] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const keysRef = useRef<{ left: boolean; right: boolean }>({ left: false, right: false });

  const displayName =
    (user?.user_metadata?.username as string | undefined) ||
    user?.email?.split('@')[0] ||
    (username.trim() || 'Misafir');

  async function fetchLeaderboard() {
    if (!supabase) {
      setScores(loadLocalScores());
      return;
    }
    const { data, error } = await supabase
      .from('scores')
      .select('id, user_id, username, score, created_at')
      .order('score', { ascending: false })
      .limit(10);

    if (!error && data) {
      setScores(data as ScoreRow[]);
    }
  }

  useEffect(() => {
    fetchLeaderboard();

    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  async function handleAuth(e: FormEvent) {
    e.preventDefault();
    setAuthMsg('');

    if (!supabase) {
      setAuthMsg('Yedek moddasın: ortam değişkenleri tanımlanınca gerçek giriş açılır.');
      return;
    }

    if (authMode === 'signup') {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { username: username.trim() || email.split('@')[0] } },
      });
      setAuthMsg(error ? error.message : 'Kayıt başarılı. E-posta doğrulaması açıksa onaylayın.');
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setAuthMsg(error ? error.message : 'Giriş yapıldı.');
    }
  }

  async function handleLogout() {
    if (!supabase) return;
    await supabase.auth.signOut();
  }

  async function submitScore(value: number) {
    setScoreStatus('Skor kaydediliyor...');
    if (!supabase || !user) {
      const updated = saveLocalScore(displayName, value);
      setScores(updated);
      setScoreStatus('Yerel skor tablosuna kaydedildi (Yedek/Misafir).');
      return;
    }

    const { error } = await supabase.from('scores').insert({
      user_id: user.id,
      username: displayName,
      score: value,
    });

    if (error) {
      setScoreStatus(`Kayıt hatası: ${error.message}`);
      return;
    }

    setScoreStatus('Skor tablosuna kaydedildi.');
    await fetchLeaderboard();
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keysRef.current.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keysRef.current.right = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keysRef.current.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keysRef.current.right = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  useEffect(() => {
    if (gameState !== 'playing') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = 420;
    const height = 520;
    canvas.width = width;
    canvas.height = height;

    let playerX = width / 2;
    const playerY = height - 48;
    const playerRadius = 16;

    const hazards: Array<{ x: number; y: number; r: number; speed: number }> = [];
    let spawnTimer = 0;
    let score = 0;
    let elapsed = 0;
    let lastTime = performance.now();
    let rafId = 0;
    let finished = false;

    const loop = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;
      score = Math.floor(elapsed * 25);
      setHudScore(score);

      const moveSpeed = 320;
      if (keysRef.current.left) playerX -= moveSpeed * dt;
      if (keysRef.current.right) playerX += moveSpeed * dt;
      playerX = Math.max(playerRadius + 8, Math.min(width - playerRadius - 8, playerX));

      spawnTimer += dt;
      const spawnInterval = Math.max(0.28, 0.85 - elapsed * 0.02);
      if (spawnTimer >= spawnInterval) {
        spawnTimer = 0;
        hazards.push({
          x: 20 + Math.random() * (width - 40),
          y: -18,
          r: 12 + Math.random() * 10,
          speed: 170 + elapsed * 14 + Math.random() * 70,
        });
      }

      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, width, height);

      ctx.beginPath();
      ctx.arc(playerX, playerY, playerRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fill();

      for (let i = hazards.length - 1; i >= 0; i--) {
        const h = hazards[i];
        h.y += h.speed * dt;

        ctx.beginPath();
        ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
        ctx.fillStyle = '#fb7185';
        ctx.fill();

        const dx = h.x - playerX;
        const dy = h.y - playerY;
        if (Math.hypot(dx, dy) < h.r + playerRadius - 2 && !finished) {
          finished = true;
          setFinalScore(score);
          setGameState('gameover');
          void submitScore(score);
          return;
        }

        if (h.y > height + 30) hazards.splice(i, 1);
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [gameState]);

  return (
    <div className="container">
      <header className="topbar">
        <div>
          <h1>Orbital Reflex</h1>
          <p className="muted">Oyuncu: <strong>{displayName}</strong></p>
        </div>
        {user && (
          <button onClick={handleLogout} className="secondary">Çıkış Yap</button>
        )}
      </header>

      {!isSupabaseConfigured && (
        <div className="banner">
          Yedek mod aktif: ortam değişkenleri eksik.
        </div>
      )}

      <main className="grid">
        <section className="card">
          <div className="hud">
            <span>Skor: <strong>{hudScore}</strong></span>
            <span>Kontrol: A/D, Ok Tuşları veya Buton</span>
          </div>

          <canvas ref={canvasRef} className="canvas" />

          <div className="touch-controls">
            <button
              onPointerDown={() => (keysRef.current.left = true)}
              onPointerUp={() => (keysRef.current.left = false)}
              onPointerLeave={() => (keysRef.current.left = false)}
            >
              Sol
            </button>
            <button
              onPointerDown={() => (keysRef.current.right = true)}
              onPointerUp={() => (keysRef.current.right = false)}
              onPointerLeave={() => (keysRef.current.right = false)}
            >
              Sağ
            </button>
          </div>

          {gameState !== 'playing' && (
            <div className="overlay">
              {gameState === 'gameover' && (
                <p>Oyun Bitti! Skorun: <strong>{finalScore}</strong> — {scoreStatus}</p>
              )}
              <button onClick={() => { setScoreStatus(''); setGameState('playing'); }}>
                {gameState === 'gameover' ? 'Tekrar Oyna' : 'Oyuna Başla'}
              </button>
            </div>
          )}
        </section>

        <aside className="side">
          {!user && (
            <section className="card">
              <h2>{authMode === 'login' ? 'Giriş Yap' : 'Kayıt Ol'}</h2>
              <form onSubmit={handleAuth} className="form">
                {authMode === 'signup' && (
                  <input
                    placeholder="Kullanıcı adı"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                )}
                <input
                  type="email"
                  required
                  placeholder="E-posta"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Şifre (en az 6 karakter)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button type="submit">{authMode === 'login' ? 'Giriş' : 'Kayıt Ol'}</button>
              </form>
              <button
                className="link"
                onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')}
              >
                {authMode === 'login' ? 'Hesabın yok mu? Kayıt ol' : 'Zaten hesabın var mı? Giriş yap'}
              </button>
              {authMsg && <p className="msg">{authMsg}</p>}
            </section>
          )}

          <section className="card">
            <h2>Skor Tablosu (İlk 10)</h2>
            <ol className="leaderboard">
              {scores.map((row, idx) => (
                <li key={row.id}>
                  <span>#{idx + 1} {row.username}</span>
                  <strong>{row.score}</strong>
                </li>
              ))}
              {scores.length === 0 && <li className="muted">Henüz skor kaydı yok.</li>}
            </ol>
          </section>
        </aside>
      </main>
    </div>
  );
}