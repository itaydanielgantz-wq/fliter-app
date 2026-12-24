/** What ending a lease leaves behind: the faults still open on the apartment, and whether a visit is still ahead. Null when none. */
export function openFaultsNote(faults: { upcoming: boolean }[]): string | null {
  if (faults.length === 0) return null;
  const count = faults.length === 1 ? "נשארה תקלה פתוחה אחת בדירה" : `נשארו ${faults.length} תקלות פתוחות בדירה`;
  return faults.some((f) => f.upcoming) ? `${count}, ונקבע ביקור של איש מקצוע.` : `${count}.`;
}
