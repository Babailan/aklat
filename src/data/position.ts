/**
 * The numbers that lead to a position, in order. A range counts from where it starts:
 * `epubcfi(/6/4!/4,/2/1:0,/8/1:5)` is parent, start and end.
 */
const steps = (position: string) => {
  const [parent = '', start = ''] = position
    .replace(/^epubcfi\((.*)\)$/, '$1')
    .replace(/\[(?:\^.|[^\]^])*\]/g, '') // names that only help to repair a position
    .split(',');
  return (parent + start).match(/\d+(\.\d+)?/g)?.map(Number) ?? [];
};

/** Sorts positions in the same book by where they are in it. */
export function comparePositions(a: string, b: string) {
  const [first, second] = [steps(a), steps(b)];
  for (let i = 0; i < Math.max(first.length, second.length); i++) {
    const difference = (first[i] ?? -1) - (second[i] ?? -1);
    if (difference) return difference;
  }
  return 0;
}
