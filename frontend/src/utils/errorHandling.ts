/**
 * Error handling utilities for comment operations
 */

export enum ErrorType {
  VALIDATION = 'validation',
  AUTHENTICATION = 'authentication',
  AUTHORIZATION = 'authorization',
  NETWORK = 'network',
  SERVER = 'server',
  NOT_FOUND = 'not_found',
  UNKNOWN = 'unknown'
}

export interface CategorizedError {
  type: ErrorType;
  message: string;
  userMessage: string;
  isRetryable: boolean;
}

/**
 * Categorizes an error and provides user-friendly messaging
 */
export const categorizeError = (error: unknown): CategorizedError => {
  const errorMessage = error instanceof Error ? error.message : String(error);
  
  // Authentication errors (401)
  if (errorMessage.includes('401') || errorMessage.toLowerCase().includes('unauthorized')) {
    return {
      type: ErrorType.AUTHENTICATION,
      message: errorMessage,
      userMessage: 'Your session has expired. Please log in again.',
      isRetryable: false
    };
  }
  
  // Authorization errors (403)
  if (errorMessage.includes('403') || errorMessage.toLowerCase().includes('forbidden')) {
    return {
      type: ErrorType.AUTHORIZATION,
      message: errorMessage,
      userMessage: 'You do not have permission to perform this action.',
      isRetryable: false
    };
  }
  
  // Not found errors (404)
  if (errorMessage.includes('404') || errorMessage.toLowerCase().includes('not found')) {
    return {
      type: ErrorType.NOT_FOUND,
      message: errorMessage,
      userMessage: 'This content no longer exists.',
      isRetryable: false
    };
  }
  
  // Validation errors (400)
  if (errorMessage.includes('400') || 
      errorMessage.toLowerCase().includes('validation') ||
      errorMessage.toLowerCase().includes('invalid') ||
      errorMessage.toLowerCase().includes('cannot be empty') ||
      errorMessage.toLowerCase().includes('cannot exceed')) {
    return {
      type: ErrorType.VALIDATION,
      message: errorMessage,
      userMessage: errorMessage.replace(/API error: \d+/, '').trim(),
      isRetryable: false
    };
  }
  
  // Network errors
  if (errorMessage.toLowerCase().includes('network') ||
      errorMessage.toLowerCase().includes('fetch') ||
      errorMessage.toLowerCase().includes('timeout') ||
      errorMessage.toLowerCase().includes('connection')) {
    return {
      type: ErrorType.NETWORK,
      message: errorMessage,
      userMessage: 'Network error. Please check your connection and try again.',
      isRetryable: true
    };
  }
  
  // Server errors (500)
  if (errorMessage.includes('500') || errorMessage.toLowerCase().includes('server error')) {
    return {
      type: ErrorType.SERVER,
      message: errorMessage,
      userMessage: 'Something went wrong on our end. Please try again.',
      isRetryable: true
    };
  }
  
  // Unknown errors
  return {
    type: ErrorType.UNKNOWN,
    message: errorMessage,
    userMessage: 'An unexpected error occurred. Please try again.',
    isRetryable: true
  };
};

/**
 * Retry logic with exponential backoff
 */
export const retryWithBackoff = async <T>(
  fn: () => Promise<T>,
  maxRetries: number = 2,
  baseDelay: number = 1000
): Promise<T> => {
  let lastError: unknown;
  
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const categorized = categorizeError(error);
      
      // Don't retry if error is not retryable
      if (!categorized.isRetryable) {
        throw error;
      }
      
      // Don't retry on last attempt
      if (attempt === maxRetries) {
        throw error;
      }
      
      // Exponential backoff: 1s, 2s, 4s...
      const delay = baseDelay * Math.pow(2, attempt);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  throw lastError;
};
