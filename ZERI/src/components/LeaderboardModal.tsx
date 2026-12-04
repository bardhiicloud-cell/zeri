import { dt } from '@/src/lib/dt';
import { useState, useEffect } from 'react';
import { Award, Trophy, Medal, X } from 'lucide-react';
import { useStore } from '../lib/store';
import { AnimatePresence, motion } from 'framer-motion';
import { fetchWithTimeout, isJsonResponse } from '../lib/timeouts';

interface LeaderboardUser {
  id: string;
  name: string;
  points: number;
  municipality?: string;
}

interface LeaderboardModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function LeaderboardModal({ isOpen, onClose }: LeaderboardModalProps) {
  const [leaders, setLeaders] = useState<LeaderboardUser[]>([]);
  const [loading, setLoading] = useState(true);
  const currentUser = useStore(state => state.currentUser);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    fetchWithTimeout('/api/v1/public/leaderboard', { method: 'GET' }, 10000)
      .then(async (res) => {
        if (!res.ok || !isJsonResponse(res)) return [];
        const data = (await res.json().catch(() => ({}))) as { leaders?: LeaderboardUser[] };
        return Array.isArray(data.leaders) ? data.leaders : [];
      })
      .then((rows) => {
        if (!cancelled) setLeaders(rows);
      })
      .catch(() => {
        if (!cancelled) setLeaders([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        className="fixed inset-0 bg-slate-900/60 md:backdrop-blur-sm z-[10000] flex items-center justify-center p-4"
        onClick={onClose}
      >
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={dt('Tabela e Liderëve')}
          initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}
          className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden relative"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="bg-gradient-to-br from-amber-500 to-orange-600 p-6 text-white text-center relative">
            <button type="button" aria-label={dt('Mbyll')} onClick={onClose} className="absolute top-4 right-4 bg-white/20 p-1.5 rounded-full hover:bg-white/40 transition-colors">
              <X className="w-5 h-5" />
            </button>
            <Trophy className="w-12 h-12 mx-auto mb-3 text-amber-100" />
            <h2 className="text-2xl font-black title-serif tracking-wide">{dt(`Tabela e Liderëve`)}</h2>
            <p className="text-amber-100 text-sm font-medium mt-1">{dt(`Qytetarët më aktivë në platformë`)}</p>
          </div>

          <div className="p-4 max-h-[60vh] overflow-y-auto">
            {loading ? (
              <div className="py-10 text-center text-slate-400 font-medium">{dt(`Po ngarkohet...`)}</div>
            ) : leaders.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                Ende nuk ka të dhëna të mjaftueshme për renditje.
              </div>
            ) : (
              <div className="space-y-2">
                {leaders.map((user, index) => (
                  <div
                    key={user.id}
                    className={`flex items-center p-3 rounded-xl border ${user.id === currentUser?.id ? 'bg-amber-50 border-amber-200 shadow-sm dark:bg-amber-950/30 dark:border-amber-700/50 dark:shadow-none' : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200/60 dark:border-white/10'}`}
                  >
                    <div className="w-8 flex justify-center shrink-0">
                      {index === 0 ? <Medal className="w-6 h-6 text-yellow-500" /> :
                       index === 1 ? <Medal className="w-6 h-6 text-slate-400" /> :
                       index === 2 ? <Medal className="w-6 h-6 text-amber-700" /> :
                       <span className="font-bold text-slate-400">#{index + 1}</span>}
                    </div>
                    <div className="ml-3 flex-1 min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white text-sm truncate">
                        {user.name} {user.id === currentUser?.id && <span className="text-xs text-amber-600 ml-1 font-semibold">{dt(`(Ti)`)}</span>}
                      </p>
                      {user.municipality && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user.municipality}</p>
                      )}
                    </div>
                    <div className="shrink-0 flex items-center gap-1.5 bg-amber-100 text-amber-800 px-2.5 py-1 rounded-2xl font-bold text-xs border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60">
                      <Award className="w-3.5 h-3.5" />
                      {user.points} {dt(`pts`)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
