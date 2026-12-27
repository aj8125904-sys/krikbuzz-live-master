// Shared deterministic IPL-style auction increment ladder (amounts in integer ₹ Lakhs: 100 = ₹1.00 Cr)

export function formatLakhs(lakhs: number): string {
  if (lakhs >= 100) {
    return `₹${(lakhs / 100).toFixed(2)} Cr`;
  }
  return `₹${lakhs} L`;
}

export function getAuctionIncrement(currentLakhs: number): number {
  if (currentLakhs < 100) return 10; // Under ₹1 Cr -> +₹10 L
  if (currentLakhs < 200) return 20; // ₹1–2 Cr -> +₹20 L
  if (currentLakhs < 500) return 25; // ₹2–5 Cr -> +₹25 L
  if (currentLakhs < 1000) return 50; // ₹5–10 Cr -> +₹50 L
  return 100; // ₹10 Cr+ -> +₹1.00 Cr
}

export function getQuickBidIncrements(currentLakhs: number): number[] {
  const base = getAuctionIncrement(currentLakhs);
  return [base, Math.max(base * 2, 50), Math.max(base * 4, 100)];
}

export function classifyAuctionSet(player: {
  rating: number;
  role: string;
  bowlingStyle?: string;
}): string {
  if (player.rating >= 865) return 'Marquee';
  if (player.role === 'Wicketkeeper') return 'Wicketkeepers';
  if (player.role === 'All-Rounder') return 'All-Rounders';
  if (player.role === 'Bowler') {
    const style = (player.bowlingStyle ?? '').toLowerCase();
    if (style.includes('spin') || style.includes('break') || style.includes('orthodox') || style.includes('googly') || style.includes('chinaman')) {
      return 'Spinners';
    }
    return 'Fast Bowlers';
  }
  return 'Batters';
}
