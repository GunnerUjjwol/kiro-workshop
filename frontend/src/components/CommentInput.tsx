import React, { useState } from 'react';
import { categorizeError, ErrorType } from '../utils/errorHandling';

const MAX_COMMENT_LENGTH = 500;

interface CommentInputProps {
  postId: string;
  onSubmit: (text: string) => Promise<void>;
  disabled?: boolean;
}

const CommentInput: React.FC<CommentInputProps> = ({ onSubmit, disabled = false }) => {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validateComment = (value: string): string | null => {
    if (!value.trim()) {
      return 'Comment cannot be empty';
    }
    if (value.length > MAX_COMMENT_LENGTH) {
      return `Comment cannot exceed ${MAX_COMMENT_LENGTH} characters`;
    }
    return null;
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newText = e.target.value;
    setText(newText);
    
    // Clear error when user starts typing
    if (error) {
      setError(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    const validationError = validateComment(text);
    if (validationError) {
      setError(validationError);
      return;
    }
    
    try {
      setIsSubmitting(true);
      setError(null);
      await onSubmit(text);
      
      // Clear input after successful submission
      setText('');
    } catch (err) {
      const categorized = categorizeError(err);
      
      // Display user-friendly error message
      // Validation errors show inline, others are handled by parent (toast)
      if (categorized.type === ErrorType.VALIDATION) {
        setError(categorized.userMessage);
      } else if (categorized.type === ErrorType.AUTHENTICATION) {
        setError(categorized.userMessage);
      } else {
        // Network and server errors are shown via toast by parent
        // Still show a generic message inline for user feedback
        setError('Failed to post comment. Please try again.');
      }
      
      console.error('Failed to submit comment:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const isValid = text.trim().length > 0 && text.length <= MAX_COMMENT_LENGTH;
  const charCount = text.length;
  const isNearLimit = charCount > MAX_COMMENT_LENGTH * 0.9;
  const isOverLimit = charCount > MAX_COMMENT_LENGTH;

  return (
    <div className="comment-input">
      <form onSubmit={handleSubmit}>
        {error && <div className="error-message">{error}</div>}
        
        <div className="form-group">
          <textarea
            value={text}
            onChange={handleTextChange}
            placeholder="Write a comment..."
            rows={3}
            disabled={disabled || isSubmitting}
            className="comment-textarea"
          />
          <div 
            className={`character-count ${isNearLimit ? 'warning' : ''} ${isOverLimit ? 'error' : ''}`}
          >
            {charCount}/{MAX_COMMENT_LENGTH}
          </div>
        </div>
        
        <button 
          type="submit" 
          disabled={!isValid || disabled || isSubmitting}
          className="comment-submit-button"
        >
          {isSubmitting ? 'Posting...' : 'Comment'}
        </button>
      </form>
    </div>
  );
};

export default CommentInput;
