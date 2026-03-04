import React, { useState, useEffect } from 'react';
import { Comment } from '../types/comment';
import { commentsApi } from '../services/api';
import CommentInput from './CommentInput';
import CommentItem from './CommentItem';
import { categorizeError, retryWithBackoff, ErrorType } from '../utils/errorHandling';
import { useToast } from './ToastContainer';

interface CommentThreadProps {
  postId: string;
  isOpen: boolean;
  onClose: () => void;
  token: string;
  currentUserId: string;
  onCommentCreated?: () => void;
  onCommentDeleted?: () => void;
}

const CommentThread: React.FC<CommentThreadProps> = ({ 
  postId, 
  isOpen, 
  onClose, 
  token,
  currentUserId,
  onCommentCreated,
  onCommentDeleted
}) => {
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nextToken, setNextToken] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const { showError, showSuccess } = useToast();

  useEffect(() => {
    if (isOpen) {
      fetchComments();
    }
  }, [isOpen, postId]);

  const fetchComments = async (loadMore = false) => {
    try {
      if (loadMore) {
        setIsLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError(null);

      const options = loadMore && nextToken ? { nextToken } : {};
      
      // Use retry logic for network errors
      const response = await retryWithBackoff(
        () => commentsApi.getComments(postId, token, options)
      );
      
      if (loadMore) {
        setComments(prev => [...prev, ...response.comments]);
      } else {
        setComments(response.comments);
      }
      
      setNextToken(response.nextToken);
    } catch (err) {
      const categorized = categorizeError(err);
      
      // Handle authentication errors - redirect handled by parent
      if (categorized.type === ErrorType.AUTHENTICATION) {
        setError(categorized.userMessage);
        showError(categorized.userMessage);
        return;
      }
      
      // Show user-friendly error message
      setError(categorized.userMessage);
      
      // Show toast for transient errors
      if (categorized.isRetryable) {
        showError(categorized.userMessage);
      }
      
      console.error('Error fetching comments:', err);
    } finally {
      setLoading(false);
      setIsLoadingMore(false);
    }
  };

  const handleCreateComment = async (text: string) => {
    try {
      // Use retry logic for network errors
      const response = await retryWithBackoff(
        () => commentsApi.createComment(postId, text, token)
      );
      
      // Add new comment to the end of the list (chronological order)
      setComments(prev => [...prev, response.comment]);
      
      // Show success toast
      showSuccess('Comment posted successfully');
      
      // Notify parent component
      if (onCommentCreated) {
        onCommentCreated();
      }
    } catch (err) {
      const categorized = categorizeError(err);
      
      // Authentication errors
      if (categorized.type === ErrorType.AUTHENTICATION) {
        showError(categorized.userMessage);
        throw err;
      }
      
      // Validation errors - let CommentInput handle inline display
      if (categorized.type === ErrorType.VALIDATION) {
        throw err;
      }
      
      // Transient errors - show toast
      if (categorized.isRetryable) {
        showError(categorized.userMessage);
      }
      
      throw err;
    }
  };

  const handleLikeComment = async (commentId: string) => {
    try {
      // Use retry logic for network errors
      const response = await retryWithBackoff(
        () => commentsApi.likeComment(commentId, token)
      );
      
      // Update the comment in the list
      setComments(prev => prev.map(comment => 
        comment.id === commentId 
          ? { ...comment, liked: response.liked, likesCount: response.likesCount }
          : comment
      ));
    } catch (err) {
      const categorized = categorizeError(err);
      
      // Authentication errors
      if (categorized.type === ErrorType.AUTHENTICATION) {
        showError(categorized.userMessage);
      }
      
      // Not found errors
      if (categorized.type === ErrorType.NOT_FOUND) {
        showError('This comment no longer exists');
        // Remove the comment from the list
        setComments(prev => prev.filter(c => c.id !== commentId));
      }
      
      throw err; // Let CommentItem handle rollback
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      // Use retry logic for network errors
      await retryWithBackoff(
        () => commentsApi.deleteComment(commentId, token)
      );
      
      // Remove comment from the list
      setComments(prev => prev.filter(comment => comment.id !== commentId));
      
      // Show success toast
      showSuccess('Comment deleted successfully');
      
      // Notify parent component
      if (onCommentDeleted) {
        onCommentDeleted();
      }
    } catch (err) {
      const categorized = categorizeError(err);
      
      // Show user-friendly error message
      showError(categorized.userMessage);
      
      console.error('Failed to delete comment:', err);
      throw err;
    }
  };

  const handleRetry = () => {
    fetchComments();
  };

  const handleLoadMore = () => {
    if (nextToken && !isLoadingMore) {
      fetchComments(true);
    }
  };

  if (!isOpen) {
    return null;
  }

  return (
    <div className="comment-thread">
      <div className="comment-thread-header">
        <h3>Comments</h3>
        <button 
          onClick={onClose} 
          className="comment-thread-close"
          aria-label="Close comments"
        >
          ×
        </button>
      </div>

      <div className="comment-thread-content">
        <CommentInput 
          postId={postId} 
          onSubmit={handleCreateComment}
          disabled={loading}
        />

        {error && (
          <div className="error-message">
            <p>{error}</p>
            {!loading && (
              <button 
                onClick={handleRetry} 
                className="retry-button"
                disabled={loading}
              >
                Try Again
              </button>
            )}
          </div>
        )}

        {loading && comments.length === 0 ? (
          <div className="loading">Loading comments...</div>
        ) : comments.length === 0 ? (
          <div className="no-comments">
            No comments yet. Be the first to comment!
          </div>
        ) : (
          <>
            <div className="comments-list">
              {comments.map(comment => (
                <CommentItem
                  key={comment.id}
                  comment={comment}
                  currentUserId={currentUserId}
                  onLike={handleLikeComment}
                  onDelete={handleDeleteComment}
                />
              ))}
            </div>

            {nextToken && (
              <button
                onClick={handleLoadMore}
                disabled={isLoadingMore}
                className="load-more-button"
              >
                {isLoadingMore ? 'Loading...' : 'Load More Comments'}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default CommentThread;
