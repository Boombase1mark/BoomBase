// UP and DOWN contracts use the same duration-based payout schedule.
export function getReturnPercentage(seconds) {
  if (seconds <= 60) return 20;
  if (seconds <= 120) return 30;
  if (seconds <= 180) return 40;
  if (seconds <= 360) return 50;
  if (seconds <= 600) return 60;
  if (seconds <= 1200) return 70;
  return 80;
}
