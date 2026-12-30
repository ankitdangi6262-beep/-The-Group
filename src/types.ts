export const ADMIN_EMAIL = 'ankitdangi6262@gmail.com';

export const ALLOWED_ICONS = [
  'scale',
  'briefcase',
  'calculator',
  'shield',
  'wrench',
  'trending',
  'heart',
  'crown',
  'flag',
  'target',
  'cpu',
  'globe',
] as const;

export type PostIcon = (typeof ALLOWED_ICONS)[number];

export const LIMITS = {
  USERNAME_MIN: 3,
  USERNAME_MAX: 30,
  GROUP_NAME_MAX: 60,
  SUBTITLE_MAX: 160,
  OWNER_NAME_MAX: 80,
  PROFESSION_MAX: 100,
  PERSON_NAME_MAX: 80,
  DESCRIPTION_MAX: 240,
  RULE_TEXT_MAX: 300,
  MILESTONE_TEXT_MAX: 300,
  NOTE_MAX: 280,
  ORDER_MAX: 1000,
  BACKUP_LABEL_MAX: 80,
  MEETING_TITLE_MAX: 100,
  MEETING_DESC_MAX: 300,
  MEETING_LOCATION_MAX: 160,
  MEETING_LINK_MAX: 300,
} as const;

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_-]{2,29}$/;

export const RESERVED_USERNAMES = new Set([
  'admin',
  'groups',
  'create',
  'new',
  'settings',
  'api',
  'login',
  'signup',
  'help',
  'about',
  'terms',
  'privacy',
  'explore',
  'home',
  'app',
  'nior-group',
]);

export type GroupVisibility = 'public' | 'unlisted';
export type JoinMode = 'request' | 'invite_auto' | 'open';
export type MemberRole = 'owner' | 'member';
export type JoinedVia = 'owner' | 'request' | 'invite' | 'open';
export type RequestStatus = 'pending' | 'approved' | 'declined';

export interface SiteSettings {
  groupName: string;
  subtitle: string;
  updatedAt?: Date | null;
}

export interface GroupMeta {
  username: string;
  groupName: string;
  subtitle: string;
  ownerId: string;
  ownerName: string;
  visibility: GroupVisibility;
  joinMode: JoinMode;
  inviteCode: string;
  memberCount: number;
  postCount: number;
  filledCount: number;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface TeamPost {
  id: string;
  profession: string;
  personName: string | null;
  description: string;
  icon: PostIcon;
  order: number;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface GroupRule {
  id: string;
  text: string;
  order: number;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface Milestone {
  id: string;
  postId: string | null;
  text: string;
  completed: boolean;
  order: number;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface GroupMember {
  userId: string;
  displayName: string;
  role: MemberRole;
  assignedPostId: string | null;
  joinedVia: JoinedVia;
  joinedAt?: Date | null;
  updatedAt?: Date | null;
}

export interface JoinRequest {
  userId: string;
  displayName: string;
  preferredPostId: string | null;
  note: string;
  invited: boolean;
  status: RequestStatus;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface UserMembership {
  username: string;
  groupName: string;
  role: MemberRole;
  joinedAt?: Date | null;
}

export interface GroupData {
  settings: SiteSettings;
  posts: TeamPost[];
  rules: GroupRule[];
  milestones: Milestone[];
  isSeededInDb: boolean;
  meta?: GroupMeta | null;
}

export interface BackupPostItem {
  id: string;
  profession: string;
  personName: string | null;
  description: string;
  icon: PostIcon;
  order: number;
}

export interface BackupRuleItem {
  id: string;
  text: string;
  order: number;
}

export interface BackupMilestoneItem {
  id: string;
  postId: string | null;
  text: string;
  completed: boolean;
  order: number;
}

export interface BackupPayload {
  settings: {
    groupName: string;
    subtitle: string;
  };
  posts: BackupPostItem[];
  rules: BackupRuleItem[];
  milestones: BackupMilestoneItem[];
}

export interface GroupBackup extends BackupPayload {
  id: string;
  label: string;
  postCount: number;
  ruleCount: number;
  milestoneCount: number;
  createdBy: string;
  createdAt: Date | null;
}

export type MeetingStatus = 'upcoming' | 'completed' | 'cancelled';

export interface GroupMeeting {
  id: string;
  title: string;
  description: string;
  dateTime: string;
  location: string;
  meetingLink: string;
  status: MeetingStatus;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export type PublicTab = 'team' | 'rules' | 'milestone' | 'meetings';
export type AdminTab = 'requests' | 'members' | 'posts' | 'rules' | 'milestones' | 'meetings' | 'branding';
