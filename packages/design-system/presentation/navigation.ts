import { type CompactPolicy, type Placement } from './model.ts';

function compareKey(left: string, right: string): number {
  const a = new TextEncoder().encode(left), b = new TextEncoder().encode(right);
  for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
    const one = a[index], two = b[index];
    if (one !== undefined && two !== undefined && one !== two) return one - two;
  }
  return a.length - b.length;
}
export function orderValue(offers: readonly Placement[], groups: readonly (string | null)[], ranks: ReadonlyMap<string, number>): number[] {
  const groupOrder = [...groups];
  for (const offer of offers) if (!groupOrder.includes(offer.group)) groupOrder.push(offer.group);
  return offers.map((offer, index) => ({ offer, index })).sort((left, right) => {
    const a = left.offer, b = right.offer;
    return groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group)
      || (ranks.get(a.key) ?? a.rank) - (ranks.get(b.key) ?? b.rank)
      || a.rank - b.rank || compareKey(a.key, b.key);
  }).map(({ index }) => index);
}
export function order(offers: readonly Placement[], groups: readonly (string | null)[], ranks: ReadonlyMap<string, number>): readonly number[] {
  return orderValue(offers, groups, ranks);
}
export function attentionRank(mark: string): number | null {
  switch (mark) {
    case 'blocked': return 4;
    case 'interrupted': return 3;
    case 'ended': return 2;
    case 'working': return 1;
    default: return null;
  }
}
export const BLOCKED_WORDS = 'needs you';
export function looseSection(hasRuntime: boolean, conflict: boolean): 'live' | 'terminals' {
  return hasRuntime && !conflict ? 'live' : 'terminals';
}
export function sidebarSections(terminals: number, references: number, offers: number, matchingOffers: number,
  workspace: boolean, searching: boolean): Array<'live' | 'terminals' | 'memo' | 'references' | 'new'> {
  const sections: Array<'live' | 'terminals' | 'memo' | 'references' | 'new'> = ['live'];
  if (terminals > 0) sections.push('terminals');
  if (workspace) sections.push('memo');
  if (references > 0) sections.push('references');
  if (workspace || (offers > 0 && (!searching || matchingOffers > 0))) sections.push('new');
  return sections;
}
export function heldMark(held: string, mark: string, observed: string): string {
  const rank = attentionRank(mark);
  const most = attentionRank(held);
  if (rank !== null && (most === null || rank > most)) return mark;
  if (most !== null) return held;
  return held === 'idle' || (observed !== 'unknown' && observed !== 'gone') ? 'idle' : 'unknown';
}
export function sidebarCount(kind: string, count: number): number | null {
  return (kind === 'group' || kind === 'folder' || kind === 'tag') && count > 0 ? count : null;
}
export function quietMark(mark: string): boolean {
  return mark === 'unknown' || mark === 'idle';
}
export function markWord(mark: string): string {
  if (mark === 'blocked') return BLOCKED_WORDS;
  if (mark === 'ended') return 'turn ended';
  return mark;
}
export function stableOrder(ranks: readonly number[]): number[] {
  return ranks.map((rank, index) => ({ rank, index }))
    .sort((left, right) => left.rank - right.rank || left.index - right.index)
    .map(({ index }) => index);
}
export function bracketOrder(groups: readonly (string | null)[]): number[] {
  const indices = groups.flatMap((group, index) => group === null ? [index] : []);
  const seen: string[] = [];
  for (const group of groups) if (group !== null && !seen.includes(group)) seen.push(group);
  for (const group of seen) groups.forEach((candidate, index) => { if (candidate === group) indices.push(index); });
  return indices;
}
export function sessionTitle(title: string, flavor: string, nativeId: string): string {
  if (title !== '') return title;
  return `${flavor} ${Array.from(nativeId).slice(0, 8).join('')}`.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '');
}
export function shortId(nativeId: string): string {
  return Array.from(nativeId).filter((char) => /^[A-Za-z0-9]$/.test(char)).slice(-4).join('');
}
export function compact(full: readonly number[], priorities: readonly number[], limit: number, policy: CompactPolicy): number[] {
  const output: number[] = [];
  if (policy === 'recent') for (const index of priorities) if (full.includes(index) && !output.includes(index)) output.push(index);
  for (const index of full) if (!output.includes(index)) output.push(index);
  return output.slice(0, limit);
}
export function compactInListOrder(full: readonly number[], priorities: readonly number[], limit: number, policy: CompactPolicy): number[] {
  const kept = compact(full, priorities, limit, policy);
  return full.filter((index) => kept.includes(index));
}
export function foldedNow(folded: boolean, searching: boolean): boolean {
  return folded && !searching;
}
