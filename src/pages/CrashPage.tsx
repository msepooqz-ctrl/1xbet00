import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { AppHeader } from '../components/AppHeader';
import { sfx } from '../utils/sound';
import {
  CrashGamePhase,
  CrashNoticeToast,
  CrashResultBanner,
  CrashScene,
} from '../components/crash/CrashScene';
import {
  ActiveBetState,
  AutoPlayConfig,
  BetPanel,
  BetSlotId,
  BetSlotState,
} from '../components/crash/BetPanel';

type ActiveSheet =
  | null
  | { type: 'terms' }
  | { type: 'history' }
  | { type: 'auto'; slotId: BetSlotId };

interface LiveBetRow {
  id: string;
  username: string;
  stake: number;
  targetCashout: number;
  cashedOutAt: number | null;
  payout: number;
  isMe?: boolean;
  status: 'active' | 'win' | 'loss';
}

const CRASH_ASSETS = {
  iconHistory: '/assets/aistudio/crash/icon-history.webp',
  iconBets: '/assets/aistudio/crash/icon-bets.webp',
  iconTotal: '/assets/aistudio/crash/icon-total.webp',
  iconProfit: '/assets/aistudio/crash/icon-profit.webp',
} as const;

const HISTORY_ICON_STYLE: React.CSSProperties = {
  maskImage: `url("${CRASH_ASSETS.iconHistory}")`,
  WebkitMaskImage: `url("${CRASH_ASSETS.iconHistory}")`,
};
const STATS_BETS_ICON_STYLE: React.CSSProperties = {
  maskImage: `url("${CRASH_ASSETS.iconBets}")`,
  WebkitMaskImage: `url("${CRASH_ASSETS.iconBets}")`,
};
const STATS_TOTAL_ICON_STYLE: React.CSSProperties = {
  maskImage: `url("${CRASH_ASSETS.iconTotal}")`,
  WebkitMaskImage: `url("${CRASH_ASSETS.iconTotal}")`,
};
const STATS_PROFIT_ICON_STYLE: React.CSSProperties = {
  maskImage: `url("${CRASH_ASSETS.iconProfit}")`,
  WebkitMaskImage: `url("${CRASH_ASSETS.iconProfit}")`,
};

const WAITING_SEC = 7;
const WAITING_MS = WAITING_SEC * 1000;
const CRASH_PAUSE_MS = 2300;
const FLIGHT_GROWTH_K = 0.14;
const MAX_CRASH_POINT = 35.0;
const SLOT_IDS: readonly BetSlotId[] = [0, 1, 2];

type BetSlotsTuple = [BetSlotState, BetSlotState, BetSlotState];

function floorMultiplier(val: number): number {
  return Math.floor(val * 100) / 100;
}

function multiplierAtFlightSec(sec: number): number {
  return Math.exp(FLIGHT_GROWTH_K * Math.max(0, sec));
}

function flightSecForMultiplier(mult: number): number {
  return Math.log(Math.max(1, mult)) / FLIGHT_GROWTH_K;
}

function formatEgpAmount(amount: number): string {
  const rounded = Number(amount.toFixed(2));
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

// Fair local RNG (no Firebase, no rigging)
function generateCrashPoint(): number {
  const r = Math.random();
  if (r < 0.04) return 1.0;
  const raw = 0.96 / (1 - r);
  return Number(Math.min(MAX_CRASH_POINT, Math.max(1.01, raw)).toFixed(2));
}

function generateSimulatedBets(): {
  rows: LiveBetRow[];
  totalBetsCount: number;
  baseTotalPool: number;
} {
  const prefixes = [
    '17', '75', '35', '97', '83', '15', '86', '10', '76', '53', '62', '41',
    '93', '73', '55', '21', '47', '89', '39', '68', '19', '27', '58', '44',
  ];
  const baseStakes = [
    4855.99, 1848.7, 1506.07, 1389.69, 1388.5, 1357.77, 1338.31, 1283.07,
    1246.56, 1212.73, 971.2, 516.97, 342.4, 210.5, 189.63, 145.0, 103.4, 100,
    97.9, 70.54, 56.89, 51.7, 41.36, 37.93,
  ];
  const rows: LiveBetRow[] = baseStakes.map((base, i) => {
    const jitter = 0.78 + Math.random() * 0.44;
    const stake = Number((base * jitter).toFixed(2));
    const pref =
      prefixes[(i + Math.floor(Math.random() * prefixes.length)) % prefixes.length];
    const targetCashout = Number(
      (1.12 + Math.pow(Math.random(), 1.45) * 6.5).toFixed(2)
    );
    return {
      id: `sim-${i}-${Math.random().toString(36).slice(2, 6)}`,
      username: `${pref}*******`,
      stake,
      targetCashout,
      cashedOutAt: null,
      payout: 0,
      status: 'active',
    };
  });
  rows.sort((a, b) => b.stake - a.stake);
  const totalBetsCount = 240 + Math.floor(Math.random() * 140);
  const baseTotalPool = Number(
    (
      rows.reduce((acc, r) => acc + r.stake, 0) *
      (1.28 + Math.random() * 0.4)
    ).toFixed(2)
  );
  return { rows, totalBetsCount, baseTotalPool };
}

function createInitialSlot(id: BetSlotId): BetSlotState {
  return {
    id,
    inputValue: '20',
    activeBet: null,
    queuedBet: null,
    autoConfig: {
      enabled: false,
      baseStake: 20,
      autoCashout: 2,
      roundsRemaining: null,
      onWin: 'continue',
      onLoss: 'continue',
    },
  };
}

export const CrashPage: React.FC = () => {
  const {
    balance,
    user,
    adjustBalance,
    crashHistory,
    recordCrashRound,
    soundEnabled,
  } = useApp();

  const [phase, setPhase] = useState<CrashGamePhase>('waiting');
  const [countdownSeconds, setCountdownSeconds] = useState<number>(WAITING_SEC);
  const [waitStartTime, setWaitStartTime] = useState<number>(() => performance.now());
  const [flightStartTime, setFlightStartTime] = useState<number>(0);
  const [crashStartTime, setCrashStartTime] = useState<number>(0);
  const [crashedMultiplier, setCrashedMultiplier] = useState<number>(1.0);
  const [flightCrashedSec, setFlightCrashedSec] = useState<number>(0);
  const [showThirdSlot, setShowThirdSlot] = useState<boolean>(false);

  const [slots, setSlots] = useState<BetSlotsTuple>(() => [
    createInitialSlot(0),
    createInitialSlot(1),
    createInitialSlot(2),
  ]);
  const [pendingCashouts, setPendingCashouts] = useState<[boolean, boolean, boolean]>([
    false,
    false,
    false,
  ]);
  const [simData, setSimData] = useState(() => generateSimulatedBets());
  const [betNotice, setBetNotice] = useState<CrashNoticeToast | null>(null);
  const [resultBanner, setResultBanner] = useState<CrashResultBanner | null>(null);
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);

  // Auto-play draft state
  const [autoStakeDraft, setAutoStakeDraft] = useState('20');
  const [autoMultDraft, setAutoMultDraft] = useState('2');
  const [autoRoundsDraft, setAutoRoundsDraft] = useState('');
  const [autoOnWinDraft, setAutoOnWinDraft] = useState<'continue' | 'stop'>('continue');
  const [autoOnLossDraft, setAutoOnLossDraft] = useState<'continue' | 'stop'>('continue');
  const [autoError, setAutoError] = useState('');

  const [upcomingCrashPoint, setUpcomingCrashPoint] = useState<number>(() =>
    generateCrashPoint()
  );

  const phaseRef = useRef<CrashGamePhase>('waiting');
  const phaseStartRef = useRef<number>(waitStartTime);
  const crashPointRef = useRef<number>(upcomingCrashPoint);
  const slotsRef = useRef<BetSlotsTuple>(slots);
  const balanceRef = useRef<number>(balance);
  const toastCounterRef = useRef<number>(1);
  const settledCrashRef = useRef<boolean>(false);
  const pendingCashoutTimersRef = useRef<
    [
      { mult: number; timerId: number } | null,
      { mult: number; timerId: number } | null,
      { mult: number; timerId: number } | null,
    ]
  >([null, null, null]);

  slotsRef.current = slots;
  balanceRef.current = balance;
  phaseRef.current = phase;

  const showNotice = useCallback((type: 'success' | 'error', text: string) => {
    const id = ++toastCounterRef.current;
    setBetNotice({ id, type, text });
    window.setTimeout(() => {
      setBetNotice((curr) => (curr?.id === id ? null : curr));
    }, 2200);
  }, []);

  const showBanner = useCallback((type: 'win' | 'loss', text: string) => {
    const id = ++toastCounterRef.current;
    setResultBanner({ id, type, text });
    window.setTimeout(() => {
      setResultBanner((curr) => (curr?.id === id ? null : curr));
    }, 2400);
  }, []);

  const settleCashout = useCallback(
    (slotId: BetSlotId, atMultiplier: number) => {
      const targetSlot = slotsRef.current[slotId];
      if (!targetSlot.activeBet || targetSlot.activeBet.cashedOutAt !== null) return;

      const cappedMult = Number(
        Math.min(MAX_CRASH_POINT, Math.max(1.01, atMultiplier)).toFixed(2)
      );
      const payout = Number((targetSlot.activeBet.stake * cappedMult).toFixed(2));

      setSlots((prev) => {
        const next: BetSlotsTuple = [prev[0], prev[1], prev[2]];
        const curr = next[slotId];
        if (!curr.activeBet || curr.activeBet.cashedOutAt !== null) return prev;
        next[slotId] = {
          ...curr,
          activeBet: {
            ...curr.activeBet,
            cashedOutAt: cappedMult,
            payout,
          },
        };
        slotsRef.current = next;
        return next;
      });

      adjustBalance(payout, {
        type: 'win',
        title: `سحب Crash #${slotId + 1} (x${cappedMult.toFixed(2)})`,
        amount: payout,
        status: 'completed',
        game: 'Crash',
      });

      if (soundEnabled) sfx.cashout();
      showBanner('win', `لقد فزت: EGP ${formatEgpAmount(payout)}`);
    },
    [adjustBalance, showBanner, soundEnabled]
  );

  const promoteSlotsForNextRound = useCallback(() => {
    const prevSlots = slotsRef.current;
    let deductedTotal = 0;
    const updatedSlots: BetSlotsTuple = [prevSlots[0], prevSlots[1], prevSlots[2]];

    for (const idx of SLOT_IDS) {
      const s = prevSlots[idx];
      const wonPrev = s.activeBet !== null && s.activeBet.cashedOutAt !== null;
      const lostPrev = s.activeBet !== null && s.activeBet.cashedOutAt === null;

      const nextAuto = { ...s.autoConfig };
      if (nextAuto.enabled && s.activeBet !== null) {
        if (wonPrev && nextAuto.onWin === 'stop') {
          nextAuto.enabled = false;
        } else if (lostPrev && nextAuto.onLoss === 'stop') {
          nextAuto.enabled = false;
        } else if (nextAuto.roundsRemaining !== null) {
          const left = nextAuto.roundsRemaining - 1;
          if (left <= 0) {
            nextAuto.enabled = false;
            nextAuto.roundsRemaining = null;
          } else {
            nextAuto.roundsRemaining = left;
          }
        }
      }

      let nextActive: ActiveBetState | null = null;
      if (s.queuedBet !== null) {
        nextActive = { stake: s.queuedBet, cashedOutAt: null, payout: 0 };
      } else if (nextAuto.enabled) {
        if (user.status === 'banned') {
          nextAuto.enabled = false;
          showNotice('error', 'حسابك محظور حالياً — يجب عمل طلب إيداع جديد وموافقة الإدارة');
        } else {
        const available = balanceRef.current - deductedTotal;
        if (available >= nextAuto.baseStake) {
          deductedTotal += nextAuto.baseStake;
          nextActive = { stake: nextAuto.baseStake, cashedOutAt: null, payout: 0 };
          adjustBalance(-nextAuto.baseStake, {
            type: 'bet',
            title: `رهان تلقائي Crash #${idx + 1}`,
            amount: nextAuto.baseStake,
            status: 'completed',
            game: 'Crash',
          });
        } else {
          nextAuto.enabled = false;
          showNotice('error', 'الرصيد غير كافٍ لإكمال التشغيل التلقائي');
        }
        }
      }

      updatedSlots[idx] = {
        ...s,
        activeBet: nextActive,
        queuedBet: null,
        autoConfig: nextAuto,
      };
    }

    slotsRef.current = updatedSlots;
    setSlots(updatedSlots);
    setSimData(generateSimulatedBets());
  }, [adjustBalance, showNotice]);

  // Lightweight phase loop — CrashScene renders animation frames directly on GPU with zero React re-render lag
  useEffect(() => {
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - phaseStartRef.current;
      const currPhase = phaseRef.current;

      if (currPhase === 'waiting') {
        const remainingMs = Math.max(0, WAITING_MS - elapsed);
        const sec = Math.max(
          1,
          Math.min(WAITING_SEC, Math.ceil((remainingMs / WAITING_MS) * WAITING_SEC))
        );
        setCountdownSeconds((prev) => (prev !== sec ? sec : prev));

        if (elapsed >= WAITING_MS) {
          settledCrashRef.current = false;
          phaseStartRef.current = now;
          phaseRef.current = 'flight';
          setFlightStartTime(now);
          setPhase('flight');
        }
      } else if (currPhase === 'flight') {
        const sec = Math.max(0, elapsed / 1000);
        const nextMult = floorMultiplier(multiplierAtFlightSec(sec));
        const crashTarget = crashPointRef.current;

        if (nextMult >= crashTarget || nextMult >= MAX_CRASH_POINT) {
          if (!settledCrashRef.current) {
            settledCrashRef.current = true;
            const safeCrash = Number(
              Math.min(MAX_CRASH_POINT, Math.max(1, crashTarget)).toFixed(2)
            );
            const crashSec = flightSecForMultiplier(safeCrash);

            phaseStartRef.current = now;
            phaseRef.current = 'crashed';
            setCrashStartTime(now);
            setFlightCrashedSec(crashSec);
            setCrashedMultiplier(safeCrash);
            setPhase('crashed');

            // Settle simulated rows
            setSimData((prev) => ({
              ...prev,
              rows: prev.rows.map((row) =>
                row.cashedOutAt !== null
                  ? row
                  : row.targetCashout < safeCrash
                  ? {
                      ...row,
                      cashedOutAt: row.targetCashout,
                      payout: Number((row.stake * row.targetCashout).toFixed(2)),
                      status: 'win',
                    }
                  : { ...row, status: 'loss', payout: 0 }
              ),
            }));

            // Resolve pending locked cashouts & auto-cashouts strictly below crashPoint
            const resolvedSlots: BetSlotsTuple = [
              slotsRef.current[0],
              slotsRef.current[1],
              slotsRef.current[2],
            ];
            let extraPayout = 0;
            let clearedAnyPending = false;

            for (const idx of SLOT_IDS) {
              const lock = pendingCashoutTimersRef.current[idx];
              if (lock) {
                window.clearTimeout(lock.timerId);
                pendingCashoutTimersRef.current[idx] = null;
                clearedAnyPending = true;
              }
              const s = resolvedSlots[idx];
              if (lock && s.activeBet && s.activeBet.cashedOutAt === null) {
                const pay = Number((s.activeBet.stake * lock.mult).toFixed(2));
                extraPayout += pay;
                resolvedSlots[idx] = {
                  ...s,
                  activeBet: { ...s.activeBet, cashedOutAt: lock.mult, payout: pay },
                };
                adjustBalance(pay, {
                  type: 'win',
                  title: `سحب Crash #${idx + 1} (x${lock.mult.toFixed(2)})`,
                  amount: pay,
                  status: 'completed',
                  game: 'Crash',
                });
              } else if (
                s.activeBet &&
                s.activeBet.cashedOutAt === null &&
                s.autoConfig.enabled &&
                s.autoConfig.autoCashout < safeCrash
              ) {
                const pay = Number(
                  (s.activeBet.stake * s.autoConfig.autoCashout).toFixed(2)
                );
                extraPayout += pay;
                resolvedSlots[idx] = {
                  ...s,
                  activeBet: {
                    ...s.activeBet,
                    cashedOutAt: s.autoConfig.autoCashout,
                    payout: pay,
                  },
                };
                adjustBalance(pay, {
                  type: 'win',
                  title: `سحب تلقائي Crash #${idx + 1} (x${s.autoConfig.autoCashout.toFixed(2)})`,
                  amount: pay,
                  status: 'completed',
                  game: 'Crash',
                });
              }
            }

            if (clearedAnyPending) setPendingCashouts([false, false, false]);
            if (extraPayout > 0) {
              slotsRef.current = resolvedSlots;
              setSlots(resolvedSlots);
              if (soundEnabled) sfx.cashout();
              showBanner('win', `لقد فزت: EGP ${formatEgpAmount(extraPayout)}`);
            }

            let roundStake = 0;
            let roundPayout = 0;
            let bestCashout: number | undefined;
            let hadLoss = false;

            resolvedSlots.forEach((slot) => {
              if (!slot.activeBet) return;
              roundStake += slot.activeBet.stake;
              if (slot.activeBet.cashedOutAt !== null) {
                roundPayout += slot.activeBet.payout;
                bestCashout =
                  bestCashout === undefined
                    ? slot.activeBet.cashedOutAt
                    : Math.max(bestCashout, slot.activeBet.cashedOutAt);
              } else {
                hadLoss = true;
              }
            });

            if (roundStake > 0 && hadLoss && roundPayout === 0) {
              if (soundEnabled) sfx.lose();
              showBanner('loss', 'سيحالفك الحظ في المرة القادمة');
            } else if (soundEnabled) {
              sfx.lose();
            }

            recordCrashRound({
              crashPoint: safeCrash,
              betAmount: roundStake > 0 ? Number(roundStake.toFixed(2)) : undefined,
              cashedOutAt: bestCashout,
              profit:
                roundStake > 0 ? Number((roundPayout - roundStake).toFixed(2)) : undefined,
            });
          }
        } else {
          // Only update simulated rows when a row actually cashes out
          setSimData((prev) => {
            let changed = false;
            const nextRows = prev.rows.map((row) => {
              if (row.cashedOutAt === null && nextMult >= row.targetCashout) {
                changed = true;
                return {
                  ...row,
                  cashedOutAt: row.targetCashout,
                  payout: Number((row.stake * row.targetCashout).toFixed(2)),
                  status: 'win' as const,
                };
              }
              return row;
            });
            return changed ? { ...prev, rows: nextRows } : prev;
          });

          // Auto-cashout check
          slotsRef.current.forEach((slot) => {
            if (
              slot.activeBet &&
              slot.activeBet.cashedOutAt === null &&
              slot.autoConfig.enabled &&
              nextMult >= slot.autoConfig.autoCashout
            ) {
              settleCashout(slot.id, slot.autoConfig.autoCashout);
            }
          });
        }
      } else if (currPhase === 'crashed') {
        if (elapsed >= CRASH_PAUSE_MS) {
          promoteSlotsForNextRound();
          const nextCrash = generateCrashPoint();
          crashPointRef.current = nextCrash;
          setUpcomingCrashPoint(nextCrash);
          phaseStartRef.current = now;
          phaseRef.current = 'waiting';
          setWaitStartTime(now);
          setCountdownSeconds(WAITING_SEC);
          setCrashedMultiplier(1.0);
          setFlightCrashedSec(0);
          setPhase('waiting');
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      pendingCashoutTimersRef.current.forEach((t) => {
        if (t) window.clearTimeout(t.timerId);
      });
    };
  }, [
    adjustBalance,
    promoteSlotsForNextRound,
    recordCrashRound,
    settleCashout,
    showBanner,
    soundEnabled,
  ]);

  const handleChangeInput = (slotId: BetSlotId, value: string) => {
    let sanitized = value.replace(/[^0-9.]/g, '');
    if (/^0[0-9]/.test(sanitized)) sanitized = sanitized.replace(/^0+/, '') || '0';
    setSlots((prev) => {
      const next: BetSlotsTuple = [prev[0], prev[1], prev[2]];
      next[slotId] = { ...next[slotId], inputValue: sanitized };
      return next;
    });
  };

  // Additive presets matching reference Crash — MaxBet behavior
  const handlePickPreset = (slotId: BetSlotId, amount: number) => {
    setSlots((prev) => {
      const next: BetSlotsTuple = [prev[0], prev[1], prev[2]];
      const currentVal = Number.parseFloat(next[slotId].inputValue);
      const safeCurrent = Number.isFinite(currentVal) && currentVal > 0 ? currentVal : 0;
      const sum = Math.round((safeCurrent + amount) * 100) / 100;
      next[slotId] = { ...next[slotId], inputValue: String(sum) };
      return next;
    });
  };

  const handleClearInput = (slotId: BetSlotId) => {
    setSlots((prev) => {
      const next: BetSlotsTuple = [prev[0], prev[1], prev[2]];
      next[slotId] = { ...next[slotId], inputValue: '0' };
      return next;
    });
  };

  const handleAction = (slotId: BetSlotId) => {
    const slot = slots[slotId];

    // 1. Live cashout during flight with brief 3-dot lock (480ms)
    if (
      phase === 'flight' &&
      slot.activeBet !== null &&
      slot.activeBet.cashedOutAt === null
    ) {
      if (pendingCashoutTimersRef.current[slotId]) return;
      const elapsedSec = Math.max(0, (performance.now() - phaseStartRef.current) / 1000);
      const snapshot = floorMultiplier(multiplierAtFlightSec(elapsedSec));
      if (snapshot < crashPointRef.current && snapshot < MAX_CRASH_POINT) {
        const snapshotMult = Number(
          Math.min(MAX_CRASH_POINT, Math.max(1.01, snapshot)).toFixed(2)
        );
        setPendingCashouts((prev) => {
          const next: [boolean, boolean, boolean] = [prev[0], prev[1], prev[2]];
          next[slotId] = true;
          return next;
        });
        const timerId = window.setTimeout(() => {
          const locked = pendingCashoutTimersRef.current[slotId];
          pendingCashoutTimersRef.current[slotId] = null;
          setPendingCashouts((prev) => {
            const next: [boolean, boolean, boolean] = [prev[0], prev[1], prev[2]];
            next[slotId] = false;
            return next;
          });
          if (locked) settleCashout(slotId, locked.mult);
        }, 480);
        pendingCashoutTimersRef.current[slotId] = { mult: snapshotMult, timerId };
      }
      return;
    }

    // 2. Waiting accepted or queued locked cleanly
    if ((phase === 'waiting' && slot.activeBet !== null) || slot.queuedBet !== null) {
      return;
    }

    // 3. Place new bet
    if (user.status === 'banned') {
      showNotice('error', 'حسابك محظور حالياً — يجب عمل طلب إيداع جديد وموافقة الإدارة');
      return;
    }
    const stake = Number.parseFloat(slot.inputValue);
    if (Number.isNaN(stake) || stake < 1) {
      showNotice('error', 'أدخل قيمة رهان صالحة (1 EGP على الأقل)');
      return;
    }
    if (balance <= 0) {
      showNotice('error', 'يجب عمل إيداع أولاً قبل اللعب');
      return;
    }
    if (stake > balance) {
      showNotice('error', 'الرصيد غير كافٍ — قم بالإيداع أولاً');
      return;
    }

    const roundedStake = Number(stake.toFixed(2));
    adjustBalance(-roundedStake, {
      type: 'bet',
      title:
        phase === 'waiting'
          ? `رهان Crash #${slotId + 1}`
          : `رهان الجولة القادمة Crash #${slotId + 1}`,
      amount: roundedStake,
      status: 'completed',
      game: 'Crash',
    });

    if (soundEnabled) sfx.click();

    if (phase === 'waiting') {
      setSlots((prev) => {
        const next: BetSlotsTuple = [prev[0], prev[1], prev[2]];
        next[slotId] = {
          ...next[slotId],
          activeBet: { stake: roundedStake, cashedOutAt: null, payout: 0 },
        };
        slotsRef.current = next;
        return next;
      });
      showNotice('success', 'تم قبول الرهان!');
    } else {
      setSlots((prev) => {
        const next: BetSlotsTuple = [prev[0], prev[1], prev[2]];
        next[slotId] = { ...next[slotId], queuedBet: roundedStake };
        slotsRef.current = next;
        return next;
      });
      showNotice('success', 'تم الرهان في الجولة القادمة');
    }
  };

  const openAutoModal = (slotId: BetSlotId) => {
    const slot = slots[slotId];
    setAutoStakeDraft(
      String(slot.autoConfig.enabled ? slot.autoConfig.baseStake : slot.inputValue || '20')
    );
    setAutoMultDraft(String(slot.autoConfig.autoCashout || 2));
    setAutoRoundsDraft(
      slot.autoConfig.roundsRemaining ? String(slot.autoConfig.roundsRemaining) : ''
    );
    setAutoOnWinDraft(slot.autoConfig.onWin);
    setAutoOnLossDraft(slot.autoConfig.onLoss);
    setAutoError('');
    setActiveSheet({ type: 'auto', slotId });
  };

  const handleSaveAutoPlay = () => {
    if (activeSheet?.type !== 'auto') return;
    const slotId = activeSheet.slotId;
    const stake = Number.parseFloat(autoStakeDraft);
    const mult = Number.parseFloat(autoMultDraft);
    const roundsRaw = autoRoundsDraft.trim();
    const rounds = roundsRaw ? Number.parseInt(roundsRaw, 10) : null;

    if (Number.isNaN(stake) || stake < 1) {
      setAutoError('أدخل قيمة رهان صالحة (1 EGP على الأقل)');
      return;
    }
    if (Number.isNaN(mult) || mult < 1.05 || mult > MAX_CRASH_POINT) {
      setAutoError(`أدخل مضاعف سحب بين 1.05 و ${MAX_CRASH_POINT}`);
      return;
    }
    if (rounds !== null && (Number.isNaN(rounds) || rounds < 1)) {
      setAutoError('أدخل عدد جولات صحيح');
      return;
    }
    if (user.status === 'banned') {
      setAutoError('حسابك محظور حالياً — يجب عمل طلب إيداع جديد وموافقة الإدارة');
      return;
    }
    if (balance <= 0) {
      setAutoError('يجب عمل إيداع أولاً قبل التشغيل التلقائي');
      return;
    }
    if (stake > balance) {
      setAutoError(`الرصيد غير كافٍ — المتاح ${balance.toFixed(2)} ج.م`);
      return;
    }

    const roundedStake = Number(stake.toFixed(2));
    const roundedMult = Number(mult.toFixed(2));
    const config: AutoPlayConfig = {
      enabled: true,
      baseStake: roundedStake,
      autoCashout: roundedMult,
      roundsRemaining: rounds,
      onWin: autoOnWinDraft,
      onLoss: autoOnLossDraft,
    };

    const slot = slots[slotId];
    const shouldPlaceNow =
      phase === 'waiting' && slot.activeBet === null && balance >= roundedStake;

    if (shouldPlaceNow) {
      adjustBalance(-roundedStake, {
        type: 'bet',
        title: `رهان تلقائي Crash #${slotId + 1}`,
        amount: roundedStake,
        status: 'completed',
        game: 'Crash',
      });
    }

    setSlots((prev) => {
      const next: BetSlotsTuple = [prev[0], prev[1], prev[2]];
      next[slotId] = {
        ...next[slotId],
        inputValue: String(roundedStake),
        autoConfig: config,
        activeBet: shouldPlaceNow
          ? { stake: roundedStake, cashedOutAt: null, payout: 0 }
          : next[slotId].activeBet,
      };
      slotsRef.current = next;
      return next;
    });

    setActiveSheet(null);
    showNotice('success', `تم تفعيل التشغيل التلقائي عند x${roundedMult}`);
  };

  const handleDisableAutoPlay = (slotId: BetSlotId) => {
    setSlots((prev) => {
      const next: BetSlotsTuple = [prev[0], prev[1], prev[2]];
      next[slotId] = {
        ...next[slotId],
        autoConfig: { ...next[slotId].autoConfig, enabled: false },
      };
      slotsRef.current = next;
      return next;
    });
    setActiveSheet(null);
    showNotice('success', 'تم إيقاف التشغيل التلقائي');
  };

  // Build user live rows + countdown ramp matching reference Crash — MaxBet
  const userLiveRows: LiveBetRow[] = [];
  slots.forEach((slot) => {
    if (slot.activeBet) {
      const isWin = slot.activeBet.cashedOutAt !== null;
      const isLoss = phase === 'crashed' && !isWin;
      userLiveRows.push({
        id: `me-${slot.id}`,
        username: user.id,
        stake: slot.activeBet.stake,
        targetCashout: slot.autoConfig.enabled ? slot.autoConfig.autoCashout : 0,
        cashedOutAt: slot.activeBet.cashedOutAt,
        payout: slot.activeBet.payout,
        isMe: true,
        status: isWin ? 'win' : isLoss ? 'loss' : 'active',
      });
    }
  });

  const waitRampSteps = [0.014, 0.022, 0.036, 0.085, 0.145, 0.23, 0.96];
  const waitStepIdx = Math.max(
    0,
    Math.min(waitRampSteps.length - 1, WAITING_SEC - countdownSeconds)
  );
  const waitRampRatio = phase === 'waiting' ? waitRampSteps[waitStepIdx] : 1;

  const visibleSimRows =
    phase === 'waiting'
      ? simData.rows.slice(
          0,
          Math.min(
            simData.rows.length,
            Math.max(2, Math.round(simData.rows.length * Math.min(1, waitRampRatio * 1.45)))
          )
        )
      : simData.rows;

  const combinedRows = [...userLiveRows, ...visibleSimRows];
  const userStakeSum = userLiveRows.reduce((acc, r) => acc + r.stake, 0);
  const simProfitSum = visibleSimRows.reduce(
    (acc, r) => acc + (r.cashedOutAt !== null ? r.payout : 0),
    0
  );
  const userProfitSum = userLiveRows.reduce((acc, r) => acc + r.payout, 0);

  const displayBetsCount =
    Math.max(visibleSimRows.length, Math.round(simData.totalBetsCount * waitRampRatio)) +
    userLiveRows.length;
  const visibleSimStakeSum = visibleSimRows.reduce((acc, r) => acc + r.stake, 0);
  const displayTotalPool = Number(
    (
      (phase === 'waiting' && waitRampRatio < 0.5
        ? visibleSimStakeSum
        : simData.baseTotalPool * waitRampRatio) + userStakeSum
    ).toFixed(2)
  );
  const displayTotalProfit =
    phase === 'waiting' ? 0 : Number((simProfitSum * 0.55 + userProfitSum).toFixed(2));

  const visibleSlotIds: BetSlotId[] = showThirdSlot ? [0, 1, 2] : [0, 1];
  const activeAutoSlot =
    activeSheet?.type === 'auto' ? slots[activeSheet.slotId] : undefined;

  return (
    <div className="flex min-h-dvh w-full flex-col bg-[#080d2a]">
      {/* Preserve platform white xBet header */}
      <div className="sticky top-0 z-50" dir="rtl">
        <AppHeader compact showBack />
      </div>

      <div className="c1x">
        <main className="recording-shell">
          <div className="game-canvas" dir="rtl">
            <div className="game-content">
              {/* Row 1: Tabs (RIGHT: الأحكام و الشروط, LEFT: السجل) */}
              <nav className="game-tabs" aria-label="تبويبات اللعبة">
                <button
                  type="button"
                  className="terms-tab"
                  onClick={() => setActiveSheet({ type: 'terms' })}
                >
                  الأحكام و الشروط
                </button>
                <button
                  type="button"
                  className="history-tab"
                  onClick={() => setActiveSheet({ type: 'history' })}
                >
                  <i className="ico" aria-hidden="true" style={HISTORY_ICON_STYLE} />
                  <span>السجل</span>
                </button>
              </nav>

              {/* Row 2: Exact reference CrashScene */}
              <CrashScene
                phase={phase}
                countdownSeconds={countdownSeconds}
                waitingSec={WAITING_SEC}
                waitStartTime={waitStartTime}
                flightStartTime={flightStartTime}
                crashStartTime={crashStartTime}
                crashedMultiplier={crashedMultiplier}
                flightCrashedSec={flightCrashedSec}
                flightGrowthK={FLIGHT_GROWTH_K}
                maxCrashPoint={MAX_CRASH_POINT}
                upcomingCrashPoint={upcomingCrashPoint}
                resultBanner={resultBanner}
                betNotice={betNotice}
              />

              {/* Row 3: Reference BetPanel Stack */}
              <div className="bet-stack">
                {visibleSlotIds.map((slotId) => (
                  <BetPanel
                    key={slotId}
                    slot={slots[slotId]}
                    phase={phase}
                    isCashoutPending={pendingCashouts[slotId]}
                    canClose={slotId === 2}
                    onChangeInput={handleChangeInput}
                    onPickPreset={handlePickPreset}
                    onClearInput={handleClearInput}
                    onAction={handleAction}
                    onOpenAuto={openAutoModal}
                    onClosePanel={() => setShowThirdSlot(false)}
                  />
                ))}

                {!showThirdSlot && (
                  <button
                    type="button"
                    className="add-bet-btn"
                    onClick={() => setShowThirdSlot(true)}
                  >
                    <span>+</span>
                    <span>إضافة رهان</span>
                  </button>
                )}
              </div>

              {/* Row 4: Gradient Stats Row */}
              <section className="stats-row">
                <div>
                  <span>عدد الرهانات</span>
                  <b>
                    {displayBetsCount}{' '}
                    <i className="ico" aria-hidden="true" style={STATS_BETS_ICON_STYLE} />
                  </b>
                </div>
                <div>
                  <span>مجموع الرهانات</span>
                  <b>
                    {displayTotalPool.toFixed(2)}{' '}
                    <i className="ico" aria-hidden="true" style={STATS_TOTAL_ICON_STYLE} />
                  </b>
                  <strong>EGP</strong>
                </div>
                <div>
                  <span>مجموع الربح</span>
                  <b>
                    {displayTotalProfit <= 0 ? '0' : displayTotalProfit.toFixed(2)}{' '}
                    <i className="ico" aria-hidden="true" style={STATS_PROFIT_ICON_STYLE} />
                  </b>
                  <strong>EGP</strong>
                </div>
              </section>

              {/* Row 5: Live Bets List */}
              <section className="bets-list" aria-label="قائمة الرهانات">
                <div className="list-head">
                  <span>اسم المستخدم</span>
                  <span>الفرص</span>
                  <span>الرهان</span>
                  <span>الأرباح</span>
                </div>

                {combinedRows.map((row) => (
                  <div
                    key={row.id}
                    className={`bet-row ${
                      row.status === 'win'
                        ? 'is-win'
                        : row.status === 'loss'
                        ? 'is-loss'
                        : ''
                    } ${row.isMe ? 'is-me' : ''}`}
                  >
                    <span>{row.username}</span>
                    <span>
                      x{row.cashedOutAt !== null ? row.cashedOutAt.toFixed(2) : '0'}
                    </span>
                    <span>EGP {Number(row.stake.toFixed(2))}</span>
                    <span>
                      EGP {row.cashedOutAt !== null ? Number(row.payout.toFixed(2)) : 0}
                    </span>
                  </div>
                ))}
              </section>
            </div>
          </div>
        </main>
      </div>

      {/* Terms Modal */}
      {activeSheet?.type === 'terms' && (
        <div className="c1x-overlay" onClick={() => setActiveSheet(null)}>
          <div className="c1x-sheet" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="c1x-sheet-x"
              onClick={() => setActiveSheet(null)}
              aria-label="إغلاق"
            >
              ×
            </button>
            <div className="c1x-sheet-title">الأحكام و الشروط</div>
            <div className="c1x-sheet-body">
              <ol className="c1x-rules">
                <li>
                  يمكنك وضع رهان واحد أو أكثر (حتى 3 رهانات) في نفس الجولة قبل إقلاع
                  الطائرة.
                </li>
                <li>مع انطلاق الطائرة يزداد المضاعف تدريجياً بشكل عشوائي وعادل.</li>
                <li>
                  اضغط على زر <strong>اجمع</strong> قبل انفجار الطائرة لحصد أرباحك.
                </li>
                <li>في حال انفجار الطائرة قبل جمع الأرباح، يُعد الرهان خاسراً.</li>
                <li>
                  يمكنك استخدام ميزة التشغيل التلقائي لتحديد قيمة الرهان ومضاعف السحب
                  التلقائي.
                </li>
              </ol>
            </div>
          </div>
        </div>
      )}

      {/* History Modal */}
      {activeSheet?.type === 'history' && (
        <div className="c1x-overlay" onClick={() => setActiveSheet(null)}>
          <div className="c1x-sheet is-history" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="c1x-sheet-x"
              onClick={() => setActiveSheet(null)}
              aria-label="إغلاق"
            >
              ×
            </button>
            <div className="c1x-sheet-title">
              <span
                className="c1x-clock"
                aria-hidden="true"
                style={{
                  display: 'inline-block',
                  width: '1em',
                  height: '1em',
                  background: 'currentColor',
                  maskImage: `url("${CRASH_ASSETS.iconHistory}")`,
                  WebkitMaskImage: `url("${CRASH_ASSETS.iconHistory}")`,
                  maskSize: 'contain',
                  WebkitMaskSize: 'contain',
                  maskRepeat: 'no-repeat',
                  WebkitMaskRepeat: 'no-repeat',
                  maskPosition: '50%',
                  WebkitMaskPosition: '50%',
                }}
              />
              <span>السجل</span>
            </div>
            <div className="c1x-sheet-body">
              {crashHistory.length === 0 ? (
                <div className="c1x-empty">لا توجد جولات مسجلة بعد</div>
              ) : (
                crashHistory.map((h) => {
                  const isWin = h.profit !== undefined && h.profit >= 0;
                  const isLoss = h.profit !== undefined && h.profit < 0;
                  return (
                    <div key={h.id} className="c1x-hcard">
                      <div className="c1x-hhead">
                        <span>الجولة #{h.id}</span>
                        <span>{h.timeLabel}</span>
                      </div>
                      <div
                        className={`c1x-hrows ${
                          isWin ? 'is-win' : isLoss ? 'is-loss' : ''
                        }`}
                      >
                        <div>
                          <span>نقطة الانفجار</span>
                          <em>x{h.crashPoint.toFixed(2)}</em>
                        </div>
                        {h.betAmount !== undefined && (
                          <div>
                            <span>الرهان</span>
                            <em>EGP {formatEgpAmount(h.betAmount)}</em>
                          </div>
                        )}
                        {h.cashedOutAt !== undefined && (
                          <div>
                            <span>الفرص</span>
                            <em>x{h.cashedOutAt.toFixed(2)}</em>
                          </div>
                        )}
                        <div>
                          <span>الأرباح</span>
                          <em>
                            {h.profit === undefined
                              ? '—'
                              : h.profit >= 0
                              ? `EGP ${formatEgpAmount((h.betAmount ?? 0) + h.profit)}`
                              : 'EGP 0'}
                          </em>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Auto-Play Config Modal */}
      {activeSheet?.type === 'auto' && activeAutoSlot && (
        <div className="c1x-overlay" onClick={() => setActiveSheet(null)}>
          <div className="c1x-sheet is-auto" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="c1x-sheet-x"
              onClick={() => setActiveSheet(null)}
              aria-label="إغلاق"
            >
              ×
            </button>
            <div className="c1x-sheet-title">إعداد التشغيل التلقائي</div>
            <div className="c1x-sheet-body">
              <div className="c1x-afield">
                <span>قيمة الرهان الأساسي (EGP)</span>
                <div className="amount-input">
                  <input
                    inputMode="decimal"
                    value={autoStakeDraft}
                    onChange={(e) =>
                      setAutoStakeDraft(e.target.value.replace(/[^0-9.]/g, ''))
                    }
                    placeholder="20"
                  />
                  <button
                    type="button"
                    onClick={() => setAutoStakeDraft('0')}
                    aria-label="مسح"
                  >
                    ×
                  </button>
                </div>
              </div>

              <div className="c1x-afield">
                <span>مضاعف السحب التلقائي (x)</span>
                <div className="amount-input">
                  <input
                    inputMode="decimal"
                    value={autoMultDraft}
                    onChange={(e) =>
                      setAutoMultDraft(e.target.value.replace(/[^0-9.]/g, ''))
                    }
                    placeholder="2.00"
                  />
                  <button
                    type="button"
                    onClick={() => setAutoMultDraft('2')}
                    aria-label="إعادة تعيين"
                  >
                    ×
                  </button>
                </div>
              </div>

              <div className="c1x-afield">
                <span>عدد الجولات (اتركه فارغاً للتشغيل المستمر)</span>
                <div className="amount-input">
                  <input
                    inputMode="numeric"
                    value={autoRoundsDraft}
                    onChange={(e) =>
                      setAutoRoundsDraft(e.target.value.replace(/[^0-9]/g, ''))
                    }
                    placeholder="مثال: 10"
                  />
                  <button
                    type="button"
                    onClick={() => setAutoRoundsDraft('')}
                    aria-label="مسح"
                  >
                    ×
                  </button>
                </div>
              </div>

              <div className="c1x-aopts">
                <div>
                  <b className="win">عند الربح</b>
                  <button
                    type="button"
                    className={`c1x-radio win ${
                      autoOnWinDraft === 'continue' ? 'is-on' : ''
                    }`}
                    onClick={() => setAutoOnWinDraft('continue')}
                  >
                    <i />
                    <span>الاستمرار</span>
                  </button>
                  <button
                    type="button"
                    className={`c1x-radio win ${
                      autoOnWinDraft === 'stop' ? 'is-on' : ''
                    }`}
                    onClick={() => setAutoOnWinDraft('stop')}
                  >
                    <i />
                    <span>إيقاف</span>
                  </button>
                </div>
                <div>
                  <b className="loss">عند الخسارة</b>
                  <button
                    type="button"
                    className={`c1x-radio loss ${
                      autoOnLossDraft === 'continue' ? 'is-on' : ''
                    }`}
                    onClick={() => setAutoOnLossDraft('continue')}
                  >
                    <i />
                    <span>الاستمرار</span>
                  </button>
                  <button
                    type="button"
                    className={`c1x-radio loss ${
                      autoOnLossDraft === 'stop' ? 'is-on' : ''
                    }`}
                    onClick={() => setAutoOnLossDraft('stop')}
                  >
                    <i />
                    <span>إيقاف</span>
                  </button>
                </div>
              </div>

              {autoError && <div className="c1x-aerr">{autoError}</div>}

              {activeAutoSlot.autoConfig.enabled ? (
                <button
                  type="button"
                  className="c1x-astart"
                  style={{ background: '#ff292c' }}
                  onClick={() => handleDisableAutoPlay(activeSheet.slotId)}
                >
                  إيقاف التشغيل التلقائي
                </button>
              ) : (
                <button
                  type="button"
                  className="c1x-astart"
                  onClick={handleSaveAutoPlay}
                >
                  تمكين التشغيل التلقائي
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
