import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Post } from '../types/post';
import CommentThread from './CommentThread';

interface PostCardProps {
  post: Post;
  currentUserId: string;
  token: string;
  onLike: (postId: string) => void;
  onCommentCountChange?: (postId: string, delta: number) => void;
}

const PostCard: React.FC<PostCardProps> = ({ 
  post, 
  currentUserId, 
  token, 
  onLike,
  onCommentCountChange 
}) => {
  const [isCommentThreadOpen, setIsCommentThreadOpen] = useState(false);
  const [localCommentsCount, setLocalCommentsCount] = useState(post.commentsCount);

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleString();
  };

  const handleToggleComments = () => {
    setIsCommentThreadOpen(!isCommentThreadOpen);
  };

  const handleCommentCreated = () => {
    const newCount = localCommentsCount + 1;
    setLocalCommentsCount(newCount);
    if (onCommentCountChange) {
      onCommentCountChange(post.id, 1);
    }
  };

  const handleCommentDeleted = () => {
    const newCount = localCommentsCount - 1;
    setLocalCommentsCount(newCount);
    if (onCommentCountChange) {
      onCommentCountChange(post.id, -1);
    }
  };

  return (
    <div className="post-card">
      <div className="post-header">
        <Link to={`/profile/${post.userId}`} className="user-link">
          {post.user ? post.user.displayName : 'Unknown User'}
        </Link>
        <span className="post-date">{formatDate(post.createdAt)}</span>
      </div>
      <div className="post-content">{post.content}</div>
      <div className="post-footer">
        <button 
          onClick={() => onLike(post.id)} 
          className={`like-button ${post.liked ? 'liked' : ''}`}
          disabled={post.liked}
        >
          {post.likesCount} {post.likesCount === 1 ? 'Like' : 'Likes'}
        </button>
        <button 
          onClick={handleToggleComments}
          className="comments-button"
        >
          {localCommentsCount} {localCommentsCount === 1 ? 'Comment' : 'Comments'}
        </button>
      </div>

      {isCommentThreadOpen && (
        <CommentThread
          postId={post.id}
          isOpen={isCommentThreadOpen}
          onClose={() => setIsCommentThreadOpen(false)}
          token={token}
          currentUserId={currentUserId}
          onCommentCreated={handleCommentCreated}
          onCommentDeleted={handleCommentDeleted}
        />
      )}
    </div>
  );
};

export default PostCard;
