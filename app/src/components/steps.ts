import { Clock, GitBranch, Hourglass, Mail, UserCog, UserPlus, UserX, Zap, type LucideIcon } from 'lucide-react-native';

import type { StepType } from '@/api/resend';

export const STEP_ICON: Record<StepType, LucideIcon> = {
  trigger: Zap,
  condition: GitBranch,
  delay: Clock,
  wait_for_event: Hourglass,
  send_email: Mail,
  add_to_segment: UserPlus,
  contact_update: UserCog,
  contact_delete: UserX,
};
