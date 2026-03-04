# Implementation Plan: Post Comments Feature

## Overview

This plan implements a threaded commenting system for posts, enabling users to create, view, like, and delete comments. The implementation follows the existing architecture patterns (React + TypeScript frontend, AWS Lambda backend, DynamoDB storage) and includes comprehensive property-based testing for all 18 correctness properties.

## Tasks

- [ ] 1. Set up infrastructure for comments system
  - [x] 1.1 Create CommentLikesTable in CDK stack
    - Add DynamoDB table with userId (PK) and commentId (SK)
    - Add GSI commentId-index for querying likes by comment
    - Configure pay-per-request billing mode
    - _Requirements: 3.4, 7.3_
  
  - [x] 1.2 Create Lambda functions in CDK stack
    - Add createComment, getComments, likeComment, deleteComment functions
    - Configure environment variables (table names)
    - Set up Node.js 22.x runtime
    - _Requirements: 1.7, 2.1, 3.2, 4.4_
  
  - [x] 1.3 Configure API Gateway routes
    - Add POST /posts/{postId}/comments
    - Add GET /posts/{postId}/comments
    - Add POST /comments/{commentId}/like
    - Add DELETE /comments/{commentId}
    - Configure CORS for all routes
    - _Requirements: 1.7, 2.1, 3.2, 4.4_
  
  - [x] 1.4 Grant IAM permissions to Lambda functions
    - Grant read/write access to CommentsTable
    - Grant read/write access to CommentLikesTable
    - Grant read/write access to PostsTable (for comment count)
    - Grant read access to UsersTable (for user enrichment)
    - _Requirements: 1.7, 2.1, 3.4, 4.5, 6.4_

- [x] 2. Implement backend Lambda functions
  - [x] 2.1 Implement createComment Lambda handler
    - Validate authentication via withAuth middleware
    - Validate comment text (non-empty, ≤500 chars, no whitespace-only)
    - Generate UUID for comment ID and ISO timestamp
    - Persist comment to CommentsTable
    - Atomically increment post commentsCount in PostsTable
    - Return created comment with 201 status
    - _Requirements: 1.2, 1.3, 1.5, 1.6, 1.7, 5.2, 7.1, 7.2, 8.1, 8.2_
  
  - [x] 2.2 Write property tests for createComment
    - **Property 1: Comment Creation Completeness** - verify all fields persisted and retrievable
    - **Property 2: Whitespace Rejection** - verify whitespace-only comments rejected
    - **Property 13: Comment Count Increment** - verify post count increases by 1
    - **Property 15: Comment ID Uniqueness** - verify all comment IDs unique
    - **Property 16: Authentication Requirement** - verify unauthenticated requests rejected
    - _Validates: Requirements 1.2, 1.3, 1.5, 1.7, 5.2, 7.1, 8.1_
  
  - [x] 2.3 Implement getComments Lambda handler
    - Validate authentication via withAuth middleware
    - Extract postId and pagination params (limit, nextToken)
    - Query CommentsTable using postId-index GSI
    - Sort results by createdAt ascending
    - Enrich comments with user data from UsersTable
    - Return paginated results with nextToken
    - _Requirements: 2.1, 2.2, 2.3, 2.5, 2.6, 6.1, 6.2, 6.4, 8.1_
  
  - [x] 2.4 Write property tests for getComments
    - **Property 3: Comment Retrieval Completeness** - verify all N comments returned
    - **Property 4: Chronological Ordering** - verify ascending timestamp order
    - **Property 6: Pagination Preservation** - verify pagination doesn't lose data
    - **Property 16: Authentication Requirement** - verify auth required
    - _Validates: Requirements 2.1, 2.2, 2.6, 6.1, 6.2, 8.1_
  
  - [x] 2.5 Implement likeComment Lambda handler
    - Validate authentication via withAuth middleware
    - Check if comment exists in CommentsTable
    - Query CommentLikesTable for existing like (userId + commentId)
    - If like exists: delete like record, decrement comment likesCount
    - If like doesn't exist: create like record, increment comment likesCount
    - Use atomic UpdateExpression for count changes
    - Return liked status and new likesCount
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 7.3, 8.5_
  
  - [x] 2.6 Write property tests for likeComment
    - **Property 7: Like Increment** - verify count increases by 1 on first like
    - **Property 8: Like/Unlike Round Trip** - verify like then unlike restores original count
    - **Property 16: Authentication Requirement** - verify auth required
    - _Validates: Requirements 3.2, 3.3, 3.4, 8.5_
  
  - [x] 2.7 Implement deleteComment Lambda handler
    - Validate authentication via withAuth middleware
    - Retrieve comment from CommentsTable
    - Verify current user is comment author (403 if not)
    - Delete comment record from CommentsTable
    - Delete associated like records from CommentLikesTable
    - Atomically decrement post commentsCount in PostsTable
    - Return success message
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 5.3, 7.4, 8.3, 8.4_
  
  - [x] 2.8 Write property tests for deleteComment
    - **Property 11: Comment Deletion Completeness** - verify comment removed from DB and not retrievable
    - **Property 14: Comment Count Decrement** - verify post count decreases by 1
    - **Property 16: Authentication Requirement** - verify auth required
    - **Property 17: Delete Authorization** - verify only author can delete
    - _Validates: Requirements 4.4, 4.5, 5.3, 7.4, 8.3, 8.4_

- [x] 3. Checkpoint - Ensure backend tests pass
  - Ensure all backend tests pass, ask the user if questions arise.

- [x] 4. Implement frontend type definitions and API service
  - [x] 4.1 Create Comment type definition
    - Create frontend/src/types/comment.ts
    - Define Comment interface with id, postId, userId, text, createdAt, likesCount, user, liked fields
    - Export Comment type
    - _Requirements: 2.3, 6.4_
  
  - [x] 4.2 Implement commentsApi service layer
    - Add commentsApi object to frontend/src/services/api.ts
    - Implement getComments(postId, token, options) with pagination support
    - Implement createComment(postId, text, token)
    - Implement likeComment(commentId, token)
    - Implement deleteComment(commentId, token)
    - Include Authorization header with JWT token
    - Handle error responses and throw appropriate errors
    - _Requirements: 1.7, 2.1, 3.2, 4.4_

- [x] 5. Implement frontend comment components
  - [x] 5.1 Create CommentInput component
    - Create frontend/src/components/CommentInput.tsx
    - Implement text input with 500 character limit
    - Add real-time character counter display
    - Implement client-side validation (non-empty, no whitespace-only, ≤500 chars)
    - Display inline validation errors
    - Disable submit button when validation fails
    - Call onSubmit prop with comment text
    - Clear input after successful submission
    - _Requirements: 1.1, 1.5, 1.6_
  
  - [ ]* 5.2 Write unit tests for CommentInput
    - Test character counter updates
    - Test validation error display
    - Test submit button disabled state
    - Test input clearing after submission
    - _Validates: Requirements 1.5, 1.6_
  
  - [x] 5.3 Create CommentItem component
    - Create frontend/src/components/CommentItem.tsx
    - Display comment author name, profile picture, text, timestamp, like count
    - Implement like button with visual indication of user's like status
    - Show delete button only when currentUserId matches comment author
    - Handle optimistic UI updates for like/unlike
    - Call onLike and onDelete props with commentId
    - Implement error rollback for failed like operations
    - _Requirements: 2.3, 3.1, 3.5, 3.6, 4.1, 4.2, 9.4_
  
  - [ ]* 5.4 Write unit tests for CommentItem
    - Test delete button visibility based on author
    - Test like button visual state
    - Test optimistic UI updates
    - Test error rollback on failed like
    - _Validates: Requirements 3.6, 4.1, 4.2, 9.4_
  
  - [x] 5.5 Create CommentThread component
    - Create frontend/src/components/CommentThread.tsx
    - Fetch comments on mount using commentsApi.getComments
    - Display comments in chronological order (oldest first)
    - Implement pagination/lazy loading for threads >10 comments
    - Show "No comments yet" message when empty
    - Integrate CommentInput for creating new comments
    - Integrate CommentItem for displaying each comment
    - Handle comment creation and add to thread immediately
    - Handle comment deletion and remove from thread immediately
    - Handle like/unlike and update comment in thread
    - Display loading states and error messages
    - _Requirements: 1.1, 1.4, 2.1, 2.2, 2.4, 2.5, 2.6, 3.5, 4.6, 9.1, 9.2, 9.3_
  
  - [ ]* 5.6 Write property tests for CommentThread
    - **Property 5: Comment Display Completeness** - verify all comment fields rendered
    - **Property 9: Like Status Visibility** - verify like status matches persisted state
    - **Property 10: Delete Button Authorization** - verify delete button only for author
    - **Property 18: Optimistic UI Rollback** - verify UI reverts on failed operations
    - _Validates: Requirements 2.3, 3.6, 4.1, 9.4_
  
  - [ ]* 5.7 Write unit tests for CommentThread
    - Test empty state display
    - Test pagination loading
    - Test comment creation flow
    - Test comment deletion flow
    - Test error message display
    - _Validates: Requirements 2.4, 9.1, 9.2, 9.3_

- [x] 6. Integrate comments into existing components
  - [x] 6.1 Update PostCard component to display comment count
    - Add comment count display to post card UI
    - Add click handler to toggle comment thread visibility
    - Integrate CommentThread component with isOpen prop
    - Update comment count when comments created/deleted
    - _Requirements: 5.1, 5.2, 5.3, 5.4_
  
  - [ ]* 6.2 Write property test for comment count synchronization
    - **Property 12: Comment Count Synchronization** - verify displayed count matches DB count
    - _Validates: Requirements 5.1_
  
  - [x] 6.3 Update Feed page to support comment interactions
    - Ensure Feed component passes necessary props to PostCard
    - Handle authentication context for comment operations
    - Test comment creation, viewing, liking, and deletion in feed context
    - _Requirements: 1.1, 2.1, 3.1, 4.1_

- [x] 7. Checkpoint - Ensure frontend tests pass
  - Ensure all frontend tests pass, ask the user if questions arise.

- [x] 8. Implement error handling and edge cases
  - [x] 8.1 Add error handling to all Lambda functions
    - Implement try-catch blocks with appropriate error responses
    - Return 400 for validation errors with descriptive messages
    - Return 401 for authentication failures
    - Return 403 for authorization failures
    - Return 404 for resource not found
    - Return 500 for server errors
    - Log all errors to CloudWatch with context
    - _Requirements: 8.2, 8.4, 8.6, 9.1, 9.2, 9.3, 9.5_
  
  - [x] 8.2 Add error handling to frontend components
    - Display user-friendly error messages for all error types
    - Implement error boundary for catastrophic failures
    - Show toast notifications for transient errors
    - Show inline errors for validation failures
    - Implement retry logic for network errors
    - Ensure UI never left in inconsistent state
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.6_
  
  - [ ]* 8.3 Write unit tests for error scenarios
    - Test validation error handling
    - Test authentication error handling
    - Test authorization error handling
    - Test network error handling
    - Test timeout error handling
    - _Validates: Requirements 9.1, 9.2, 9.3, 9.4_

- [x] 9. End-to-end testing
  - [x]* 9.1 Write E2E test for complete comment creation flow
    - User logs in
    - User navigates to feed
    - User opens comment thread on a post
    - User types comment and submits
    - Comment appears in thread immediately
    - Comment count increments
    - _Validates: Requirements 1.1, 1.2, 1.3, 1.4, 5.2_
  
  - [x]* 9.2 Write E2E test for comment like/unlike flow
    - User views comment thread
    - User clicks like button on comment
    - Like count increments and button shows liked state
    - User clicks unlike button
    - Like count decrements and button shows unliked state
    - _Validates: Requirements 3.1, 3.2, 3.3, 3.5, 3.6_
  
  - [x]* 9.3 Write E2E test for comment deletion flow
    - User creates a comment
    - User sees delete button on their comment
    - User clicks delete button
    - Confirmation dialog appears
    - User confirms deletion
    - Comment removed from thread
    - Comment count decrements
    - _Validates: Requirements 4.1, 4.3, 4.4, 4.6, 5.3_
  
  - [x]* 9.4 Write E2E test for pagination
    - Create post with >10 comments
    - User opens comment thread
    - First 10 comments displayed
    - User scrolls/clicks "Load More"
    - Additional comments loaded
    - Previously loaded comments remain visible
    - _Validates: Requirements 2.5, 2.6_
  
  - [x]* 9.5 Write E2E test for error handling
    - Test comment creation with empty text
    - Test comment creation with >500 characters
    - Test deletion of another user's comment (should fail)
    - Verify appropriate error messages displayed
    - _Validates: Requirements 1.5, 1.6, 4.2, 9.1, 9.2, 9.3_

- [x] 10. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass (unit, property, E2E), ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Property tests validate universal correctness properties with 100+ iterations
- Unit tests validate specific examples and edge cases
- E2E tests validate critical user flows end-to-end
- Backend uses Node.js/JavaScript with Jest and fast-check
- Frontend uses React/TypeScript with Vitest and fast-check
- Infrastructure uses AWS CDK with TypeScript
- All 18 correctness properties from design document are covered in property tests
