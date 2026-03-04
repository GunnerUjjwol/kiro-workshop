import React, { useState } from 'react';
import { Comment } from '../types/comment';
import { categorizeError } from '../utils/errorHandling';
import { useToast } from './ToastContainer';

interface CommentItemProps {
  comment: Comment;
  currentUserId: string;
  onLike: (commentId: string) => Promise<void>;
  onDelete: (commentId: string) => Promise<void>;
}

const CommentItem: React.FC<CommentItemProps> = ({ 
  comment, 
  currentUserId, 
  onLike, 
  onDelete 
}) => {
  const [isLiked, setIsLiked] = useState(comment.liked || false);
  const [likesCount, setLikesCount] = useState(comment.likesCount);
  const [isLiking, setIsLiking] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const { showError } = useToast();

  const isAuthor = comment.userId === currentUserId;

  const handleLike = async () => {
    if (isLiking) return;

    // Store previous state for rollback
    const previousLiked = isLiked;
    const previousCount = likesCount;

    // Optimistic UI update
    setIsLiked(!isLiked);
    setLikesCount(isLiked ? likesCount - 1 : likesCount + 1);
    setIsLiking(true);

    try {
      await onLike(comment.id);
    } catch (err) {
      // Rollback on error
      setIsLiked(previousLiked);
      setLikesCount(previousCount);
      
      const categorized = categorizeError(err);
      
      // Show user-friendly error message via toast
      showError(categorized.userMessage);
      
      console.error('Failed to like comment:', err);
    } finally {
      setIsLiking(false);
    }
  };

  const handleDelete = async () => {
    if (isDeleting) return;

    const confirmed = window.confirm('Are you sure you want to delete this comment?');
    if (!confirmed) return;

    setIsDeleting(true);
    try {
      await onDelete(comment.id);
      // Success - component will be removed from DOM by parent
    } catch (err) {
      const categorized = categorizeError(err);
      
      // Show user-friendly error message
      showError(categorized.userMessage);
      
      console.error('Failed to delete comment:', err);
      setIsDeleting(false);
    }
  };

  const formatTimestamp = (timestamp: string) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'just now';
    if (diffMins < 60) return `${diffMins}m`;
    if (diffHours < 24) return `${diffHours}h`;
    if (diffDays < 7) return `${diffDays}d`;
    
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  return (
    <div className="comment-item">
      <div className="comment-header">
        <div className="comment-author-info">
          <span className="comment-author-name">
            {comment.user?.displayName || 'Unknown User'}
          </span>
          <span className="comment-username">
            @{comment.user?.username || 'unknown'}
          </span>
          <span className="comment-timestamp">
            · {formatTimestamp(comment.createdAt)}
          </span>
        </div>
        {isAuthor && (
          <button
            onClick={handleDelete}
            disabled={isDeleting}
            className="comment-delete-button"
            aria-label="Delete comment"
          >
            {isDeleting ? '...' : '×'}
          </button>
        )}
      </div>
      
      <div className="comment-text">
        {comment.text}
      </div>
      
      <div className="comment-footer">
        <button
          onClick={handleLike}
          disabled={isLiking}
          className={`like-button ${isLiked ? 'liked' : ''}`}
          aria-label={isLiked ? 'Unlike comment' : 'Like comment'}
        >
          <span className="like-icon">{isLiked ? '♥' : '♡'}</span>
          <span className="like-count">{likesCount}</span>
        </button>
      </div>
    </div>
  );
};

export default CommentItem;
