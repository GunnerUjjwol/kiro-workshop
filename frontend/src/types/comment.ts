import { User } from './user';

export interface Comment {
  id: string;
  postId: string;
  userId: string;
  text: string;
  createdAt: string;
  likesCount: number;
  user?: User;
  liked?: boolean;
}
