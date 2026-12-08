// Bidirectional control characters (embeddings, overrides, isolates). Text from email (subjects, sender
// names, file names) can carry them to disguise itself: "‮gnp.exe" displays as "exe.png". Plain
// right-to-left text (Arabic, Hebrew) does not need them to display correctly, so they are dropped.
const BIDI = /[‪-‮⁦-⁩]/g;

export const stripBidi = (s: string) => s.replace(BIDI, '');

// For React children: strings (alone or in an array) are cleaned, anything else passes through.
export function stripBidiChildren<T>(children: T): T {
  if (typeof children === 'string') return stripBidi(children) as T;
  if (Array.isArray(children)) return children.map((c) => (typeof c === 'string' ? stripBidi(c) : c)) as T;
  return children;
}
