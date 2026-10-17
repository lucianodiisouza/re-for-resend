import { useDomains } from '@/features/overview';

// The API has no team endpoint and the access token only carries team_id, so the header shows the
// team's main sending domain (first verified, else first). Renaming teams locally comes with the
// team switcher.
export function useTeam() {
  const { data } = useDomains();
  const main = data?.find((d) => d.status === 'verified') ?? data?.[0];
  const name = main?.name ?? 'Resend';
  return { name, initial: name.charAt(0).toUpperCase() };
}
