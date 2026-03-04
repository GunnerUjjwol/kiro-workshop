# Design Document: Post Comments Feature

## Overview

The Post Comments feature enables threaded discussions on posts within the micro-blogging platform. Users can create comments on posts, view comment threads in chronological order, like/unlike comments, and delete their own comments. The feature integrates seamlessly with the existing post, user, and authentication systems.

### Key Capabilities

- Create comments on posts with validation (non-empty, max 500 characters)
- View comments in chronological order with pagination for threads >10 comments
- Like/unlike comments with real-time count updates
- Delete own comments with confirmation
- Display comment counts on posts
- Authenticate all comment operations via AWS Cognito
- Graceful error handling with user-friendly messages

### Design Goals

- Maintain consistency with existing post and like functionality patterns
- Ensure sub-500ms response times for comment retrieval (up to 1000 comments)
- Provide optimistic UI updates for better user experience
- Leverage existing DynamoDB table structure (already provisioned in infrastructure)
- Follow established Lambda function patterns for backend services

## Architecture

### System Components

```
┌─────────────────────────────────────────────────────────────┐
│                        Frontend (React)                      │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │ Feed Page    │  │ Post Card    │  │ Comment      │      │
│  │              │  │ Component    │  │ Thread       │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
│           │                │                  │              │
│           └────────────────┴──────────────────┘              │
│                            │                                 │
│                   ┌────────▼────────┐                        │
│                   │  Comments API   │                        │
│                   │  Service Layer  │                        │
│                   └────────┬────────┘                        │
└────────────────────────────┼──────────────────────────────────┘
                             │ HTTPS
                    ┌────────▼────────┐
                    │  API Gateway    │
                    └────────┬────────┘
                             │
        ┌────────────────────┼────────────────────┐
        │                    │                    │
┌───────▼────────┐  ┌────────▼────────┐  ┌───────▼────────┐
│ createComment  │  │ getComments     │  │ likeComment    │
│ Lambda         │  │ Lambda          │  │ Lambda         │
└───────┬────────┘  └────────┬────────┘  └───────┬────────┘
        │                    │                    │
        │           ┌────────▼────────┐           │
        │           │ deleteComment   │           │
        │           │ Lambda          │           │
        │           └────────┬────────┘           │
        │                    │                    │
        └────────────────────┼────────────────────┘
                             │
                    ┌────────▼────────┐
                    │   DynamoDB      │
                    │                 │
                    │ ┌─────────────┐ │
                    │ │ Comments    │ │
                    │ │ Table       │ │
                    │ └─────────────┘ │
                    │ ┌─────────────┐ │
                    │ │ CommentLikes│ │
                    │ │ Table       │ │
                    │ └─────────────┘ │
                    │ ┌─────────────┐ │
                    │ │ Posts Table │ │
                    │ │ (update     │ │
                    │ │  count)     │ │
                    │ └─────────────┘ │
                    └─────────────────┘
```

### Component Responsibilities

**Frontend Components:**
- **CommentThread**: Displays list of comments with pagination/lazy loading
- **CommentItem**: Individual comment display with like/delete actions
- **CommentInput**: Text input with validation and character counter
- **PostCard**: Enhanced to show comment count and toggle comment thread

**Backend Lambda Functions:**
- **createComment**: Validates and persists new comments, updates post comment count
- **getComments**: Retrieves paginated comments for a post with user data enrichment
- **likeComment**: Toggles like status and updates like count
- **deleteComment**: Removes comment and decrements post comment count

**Data Layer:**
- **Comments Table**: Stores comment data with GSI for post-based queries
- **CommentLikes Table**: Tracks user-comment like relationships
- **Posts Table**: Maintains comment count for each post

### Authentication Flow

All comment operations follow the existing authentication pattern:

1. Frontend includes JWT token in Authorization header
2. Lambda middleware (`withAuth`) validates token with Cognito
3. Middleware extracts user ID from token and queries Users table
4. Enriched event with user context passed to handler
5. Handler performs authorization checks (e.g., delete own comments only)

## Components and Interfaces

### Frontend Components

#### CommentThread Component

```typescript
interface CommentThreadProps {
  postId: string;
  isOpen: boolean;
  onClose: () => void;
}

interface CommentThreadState {
  comments: Comment[];
  loading: boolean;
  error: string | null;
  nextToken: string | null;
  isLoadingMore: boolean;
  newCommentText: string;
  isSubmitting: boolean;
}
```

**Responsibilities:**
- Fetch and display comments for a post
- Handle pagination/lazy loading when >10 comments
- Manage comment input and submission
- Coordinate with CommentItem components

#### CommentItem Component

```typescript
interface CommentItemProps {
  comment: Comment;
  currentUserId: string;
  onLike: (commentId: string) => Promise<void>;
  onDelete: (commentId: string) => Promise<void>;
}
```

**Responsibilities:**
- Display comment content, author, timestamp, like count
- Show like button with visual indication of user's like status
- Show delete button only for comment author
- Handle optimistic UI updates

#### CommentInput Component

```typescript
interface CommentInputProps {
  postId: string;
  onSubmit: (text: string) => Promise<void>;
  disabled?: boolean;
}

interface CommentInputState {
  text: string;
  charCount: number;
  error: string | null;
}
```

**Responsibilities:**
- Text input with 500 character limit
- Real-time character counter
- Client-side validation (non-empty, whitespace-only, length)
- Submit button state management

### Backend Lambda Handlers

#### createComment Handler

```javascript
// Input: API Gateway event
{
  body: {
    postId: string,
    text: string
  },
  user: {
    id: string,
    username: string
  }
}

// Output: API Gateway response
{
  statusCode: 201,
  body: {
    message: string,
    comment: Comment
  }
}
```

**Logic:**
1. Validate authentication (via middleware)
2. Parse and validate request body
3. Validate comment text (non-empty, ≤500 chars)
4. Generate comment ID and timestamp
5. Create comment record in DynamoDB
6. Increment post comment count
7. Return created comment

#### getComments Handler

```javascript
// Input: API Gateway event
{
  pathParameters: {
    postId: string
  },
  queryStringParameters: {
    limit?: number,
    nextToken?: string
  },
  user: { id: string, username: string }
}

// Output: API Gateway response
{
  statusCode: 200,
  body: {
    comments: Comment[],
    nextToken: string | null
  }
}
```

**Logic:**
1. Validate authentication
2. Extract postId and pagination params
3. Query Comments table using postId-index GSI
4. Sort by createdAt ascending
5. Enrich with user data for each comment
6. Return paginated results

#### likeComment Handler

```javascript
// Input: API Gateway event
{
  pathParameters: {
    commentId: string
  },
  user: { id: string, username: string }
}

// Output: API Gateway response
{
  statusCode: 200,
  body: {
    message: string,
    liked: boolean,
    likesCount: number
  }
}
```

**Logic:**
1. Validate authentication
2. Check if comment exists
3. Query CommentLikes table for existing like
4. If exists: delete like record, decrement count (unlike)
5. If not exists: create like record, increment count (like)
6. Update comment like count atomically
7. Return new state

#### deleteComment Handler

```javascript
// Input: API Gateway event
{
  pathParameters: {
    commentId: string
  },
  user: { id: string, username: string }
}

// Output: API Gateway response
{
  statusCode: 200,
  body: {
    message: string
  }
}
```

**Logic:**
1. Validate authentication
2. Retrieve comment from DynamoDB
3. Verify user is comment author (403 if not)
4. Delete comment record
5. Delete associated like records
6. Decrement post comment count
7. Return success

### API Service Layer (Frontend)

```typescript
export const commentsApi = {
  getComments: async (
    postId: string,
    token: string,
    options?: { limit?: number; nextToken?: string }
  ): Promise<{ comments: Comment[]; nextToken: string | null }>,

  createComment: async (
    postId: string,
    text: string,
    token: string
  ): Promise<{ comment: Comment }>,

  likeComment: async (
    commentId: string,
    token: string
  ): Promise<{ liked: boolean; likesCount: number }>,

  deleteComment: async (
    commentId: string,
    token: string
  ): Promise<void>
}
```

## Data Models

### Comment Type (Frontend)

```typescript
export interface Comment {
  id: string;              // UUID
  postId: string;          // Post this comment belongs to
  userId: string;          // Author's user ID
  text: string;            // Comment content (max 500 chars)
  createdAt: string;       // ISO 8601 timestamp
  likesCount: number;      // Number of likes
  user?: User;             // Enriched user data (displayName, username)
  liked?: boolean;         // Whether current user liked this comment
}
```

### DynamoDB Schema

#### Comments Table

**Table Name:** `CommentsTable` (already provisioned in infrastructure)

**Primary Key:**
- Partition Key: `id` (String) - Comment UUID
- Sort Key: None

**Global Secondary Index:** `postId-index`
- Partition Key: `postId` (String)
- Sort Key: `createdAt` (String)
- Projection: ALL

**Attributes:**
```javascript
{
  id: string,              // UUID (partition key)
  postId: string,          // Post ID (GSI partition key)
  userId: string,          // Comment author ID
  text: string,            // Comment content
  createdAt: string,       // ISO 8601 timestamp (GSI sort key)
  likesCount: number       // Like count (default 0)
}
```

**Access Patterns:**
1. Get comment by ID: Query on primary key `id`
2. Get comments for post: Query on GSI `postId-index` with `postId`, sorted by `createdAt`
3. Update comment like count: UpdateItem on primary key `id`
4. Delete comment: DeleteItem on primary key `id`

#### CommentLikes Table (New)

**Table Name:** `CommentLikesTable` (needs to be added to infrastructure)

**Primary Key:**
- Partition Key: `userId` (String)
- Sort Key: `commentId` (String)

**Global Secondary Index:** `commentId-index`
- Partition Key: `commentId` (String)
- Projection: ALL

**Attributes:**
```javascript
{
  userId: string,          // User who liked (partition key)
  commentId: string,       // Comment that was liked (sort key)
  createdAt: string        // ISO 8601 timestamp
}
```

**Access Patterns:**
1. Check if user liked comment: Query on primary key `userId` + `commentId`
2. Get all likes for comment: Query on GSI `commentId-index` with `commentId`
3. Create like: PutItem
4. Remove like: DeleteItem on primary key

#### Posts Table Update

**Existing Attributes:**
```javascript
{
  id: string,
  userId: string,
  content: string,
  createdAt: string,
  updatedAt: string,
  likesCount: number,
  commentsCount: number    // Already exists, will be updated
}
```

**Update Operations:**
- Increment `commentsCount` when comment created
- Decrement `commentsCount` when comment deleted

### Data Consistency

**Comment Count Synchronization:**
- Use atomic UpdateExpression with `ADD` operation
- Handle race conditions with conditional expressions
- No eventual consistency issues (strong consistency on primary key operations)

**Like Count Synchronization:**
- Use atomic UpdateExpression for increment/decrement
- Transaction not required (single item update)
- Optimistic locking not needed (additive operations are commutative)

## API Endpoints

### POST /posts/{postId}/comments

Create a new comment on a post.

**Request:**
```
POST /posts/{postId}/comments
Authorization: Bearer <token>
Content-Type: application/json

{
  "text": "This is a comment"
}
```

**Response (201 Created):**
```json
{
  "message": "Comment created successfully",
  "comment": {
    "id": "comment-uuid",
    "postId": "post-uuid",
    "userId": "user-uuid",
    "text": "This is a comment",
    "createdAt": "2024-01-15T10:30:00.000Z",
    "likesCount": 0
  }
}
```

**Error Responses:**
- 400: Empty text, whitespace-only, or >500 characters
- 401: Missing or invalid authentication token
- 404: Post not found
- 500: Server error

### GET /posts/{postId}/comments

Retrieve comments for a post with pagination.

**Request:**
```
GET /posts/{postId}/comments?limit=10&nextToken=<token>
Authorization: Bearer <token>
```

**Query Parameters:**
- `limit` (optional): Number of comments to return (default: 10, max: 50)
- `nextToken` (optional): Pagination token from previous response

**Response (200 OK):**
```json
{
  "comments": [
    {
      "id": "comment-uuid",
      "postId": "post-uuid",
      "userId": "user-uuid",
      "text": "This is a comment",
      "createdAt": "2024-01-15T10:30:00.000Z",
      "likesCount": 5,
      "user": {
        "id": "user-uuid",
        "username": "johndoe",
        "displayName": "John Doe"
      }
    }
  ],
  "nextToken": "next-page-token"
}
```

**Error Responses:**
- 401: Missing or invalid authentication token
- 404: Post not found
- 500: Server error

### POST /comments/{commentId}/like

Like or unlike a comment (toggle).

**Request:**
```
POST /comments/{commentId}/like
Authorization: Bearer <token>
```

**Response (200 OK):**
```json
{
  "message": "Comment liked successfully",
  "liked": true,
  "likesCount": 6
}
```

**Error Responses:**
- 401: Missing or invalid authentication token
- 404: Comment not found
- 500: Server error

### DELETE /comments/{commentId}

Delete a comment (author only).

**Request:**
```
DELETE /comments/{commentId}
Authorization: Bearer <token>
```

**Response (200 OK):**
```json
{
  "message": "Comment deleted successfully"
}
```

**Error Responses:**
- 401: Missing or invalid authentication token
- 403: User is not the comment author
- 404: Comment not found
- 500: Server error

## Integration Points

### Existing Systems Integration

**Authentication System (AWS Cognito):**
- Reuse existing `withAuth` middleware from `backend/src/common/middleware.js`
- No changes required to authentication flow
- User context automatically available in `event.user`

**Posts System:**
- Update `commentsCount` field when comments created/deleted
- No changes to existing post Lambda functions
- Posts table already has `commentsCount` field

**Users System:**
- Fetch user data for comment author enrichment
- Use existing Users table with username-index GSI
- No changes to user Lambda functions

**Feed System:**
- Frontend Feed component already displays `commentsCount`
- Add click handler to open comment thread
- No backend changes required

### New Infrastructure Requirements

**DynamoDB Table:**
- Add `CommentLikesTable` to CDK stack (similar to existing `LikesTable`)

**Lambda Functions:**
- Create 4 new Lambda functions in `backend/src/functions/comments/`
- Add to CDK stack with appropriate IAM permissions

**API Gateway Routes:**
- Add 4 new routes to existing API Gateway
- Follow existing CORS configuration

### Frontend Integration

**New Components:**
- `CommentThread.tsx` in `frontend/src/components/`
- `CommentItem.tsx` in `frontend/src/components/`
- `CommentInput.tsx` in `frontend/src/components/`

**Updated Components:**
- `Feed.tsx`: Add comment thread toggle
- `PostCard.tsx` (if exists): Add comment section

**API Service:**
- Add `commentsApi` to `frontend/src/services/api.ts`

**Types:**
- Add `Comment` interface to `frontend/src/types/comment.ts`


## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property Reflection

After analyzing all acceptance criteria, I identified several areas of redundancy:

**Redundancy Analysis:**
1. Properties 1.2, 1.3, and 1.7 all relate to comment creation and persistence - these can be combined into a comprehensive creation property
2. Properties 2.1 and 6.1 both test comment retrieval completeness - these are duplicates
3. Properties 2.2 and 6.2 both test chronological ordering - these are duplicates
4. Properties 3.2 and 3.4 both test like persistence - the persistence is implied by the count increment
5. Properties 4.4 and 4.5 both test deletion - persistence is implied by removal from thread
6. Properties 5.2 and 5.3 are specific cases of count synchronization that can be combined
7. Properties 7.2, 7.3, and 7.4 are covered by the CRUD operation properties already defined
8. Properties 8.1 and 8.5 both test authentication requirement - can be combined
9. UI update properties (1.4, 3.5, 4.6) are covered by the state management properties

**Consolidated Property Set:**
After removing redundancies, we have 18 core properties that provide comprehensive coverage without overlap.

### Property 1: Comment Creation Completeness

*For any* valid comment text (non-empty, ≤500 characters) and authenticated user, when a comment is created on a post, the system should persist a comment record with a unique ID, the correct post ID, user ID, the provided text, a timestamp, and zero initial likes, and the comment should be retrievable in the post's comment thread.

**Validates: Requirements 1.2, 1.3, 1.7, 7.1, 7.2**

### Property 2: Whitespace Rejection

*For any* string composed entirely of whitespace characters, attempting to create a comment with that text should be rejected with a validation error, and no comment should be persisted.

**Validates: Requirements 1.5**

### Property 3: Comment Retrieval Completeness

*For any* post with N comments, retrieving the comment thread should return all N comments with complete data (comment ID, author, text, timestamp, like count).

**Validates: Requirements 2.1, 6.1, 6.4**

### Property 4: Chronological Ordering

*For any* set of comments on a post, when retrieved, the comments should be ordered by creation timestamp in ascending order (oldest first).

**Validates: Requirements 2.2, 6.2**

### Property 5: Comment Display Completeness

*For any* comment, when rendered in the UI, the display should include the author's display name, comment text, timestamp, and like count.

**Validates: Requirements 2.3**

### Property 6: Pagination Preservation

*For any* comment thread, when loading additional comments via pagination, previously loaded comments and post data should remain unchanged in the UI state.

**Validates: Requirements 2.6**

### Property 7: Like Increment

*For any* comment that a user has not previously liked, when the user likes the comment, the like count should increase by exactly 1 and the like status should be persisted.

**Validates: Requirements 3.2, 3.4**

### Property 8: Like/Unlike Round Trip

*For any* comment, liking then immediately unliking the comment should restore the original like count and like status.

**Validates: Requirements 3.3**

### Property 9: Like Status Visibility

*For any* comment, the UI should visually indicate whether the current authenticated user has liked that comment, matching the persisted like state.

**Validates: Requirements 3.6**

### Property 10: Delete Button Authorization

*For any* comment, the delete button should be visible if and only if the current authenticated user is the comment author.

**Validates: Requirements 4.1, 4.2**

### Property 11: Comment Deletion Completeness

*For any* comment authored by the current user, when deleted, the comment should be removed from the database, removed from the UI comment thread, and no longer retrievable via the API.

**Validates: Requirements 4.4, 4.5, 7.4**

### Property 12: Comment Count Synchronization

*For any* post, the displayed comment count should equal the actual number of comments in the database for that post at all times.

**Validates: Requirements 5.1**

### Property 13: Comment Count Increment

*For any* post, creating a comment should increase the post's comment count by exactly 1.

**Validates: Requirements 5.2**

### Property 14: Comment Count Decrement

*For any* post, deleting a comment should decrease the post's comment count by exactly 1.

**Validates: Requirements 5.3**

### Property 15: Comment ID Uniqueness

*For any* set of created comments, all comment IDs should be unique across the entire system.

**Validates: Requirements 7.1**

### Property 16: Authentication Requirement

*For any* comment operation (create, like, delete), the request must include a valid authentication token, otherwise the system should reject the request with a 401 Unauthorized error.

**Validates: Requirements 8.1, 8.2, 8.5, 8.6**

### Property 17: Delete Authorization

*For any* comment, only the comment author should be able to delete it; deletion attempts by other users should be rejected with a 403 Forbidden error.

**Validates: Requirements 8.3, 8.4**

### Property 18: Optimistic UI Rollback

*For any* like/unlike operation that fails, the UI should revert to the previous like state and display an error message, ensuring no inconsistent state.

**Validates: Requirements 9.4**

## Error Handling

### Validation Errors

**Client-Side Validation:**
- Empty or whitespace-only comment text → Display inline error: "Comment cannot be empty"
- Comment text >500 characters → Display inline error: "Comment cannot exceed 500 characters"
- Character counter turns red when approaching/exceeding limit
- Submit button disabled when validation fails

**Server-Side Validation:**
- Duplicate validation on backend for security
- Return 400 Bad Request with descriptive error message
- Frontend displays server error message if client validation bypassed

### Authentication Errors

**401 Unauthorized:**
- Missing or invalid token
- Expired token
- Frontend action: Redirect to login page
- Display message: "Your session has expired. Please log in again."

**403 Forbidden:**
- User attempting to delete another user's comment
- Display message: "You can only delete your own comments"
- No redirect, user remains on page

### Resource Errors

**404 Not Found:**
- Comment or post doesn't exist
- Display message: "This comment or post no longer exists"
- Remove deleted item from UI if applicable

### Network Errors

**500 Internal Server Error:**
- Database operation failure
- Lambda function error
- Display message: "Something went wrong. Please try again."
- Log error details to console for debugging

**Timeout Errors:**
- Request takes >30 seconds
- Display message: "Request timed out. Please check your connection and try again."
- Retry button available

### Error Recovery Strategies

**Optimistic Updates:**
- Like/unlike: Immediately update UI, rollback on failure
- Delete: Show loading state, only remove on success
- Create: Show loading state, add to list on success

**Error Logging:**
- All errors logged to browser console with context
- Backend errors logged to CloudWatch with request ID
- Include user ID, timestamp, operation type, error details

**User Feedback:**
- Toast notifications for transient errors
- Inline error messages for validation errors
- Error boundary for catastrophic failures
- Clear error messages without technical jargon

## Testing Strategy

### Dual Testing Approach

This feature requires both unit tests and property-based tests for comprehensive coverage:

**Unit Tests:**
- Specific examples and edge cases
- Integration points between components
- Error conditions and boundary cases
- UI component rendering

**Property-Based Tests:**
- Universal properties across all inputs
- Comprehensive input coverage through randomization
- Minimum 100 iterations per property test
- Each test tagged with design property reference

### Property-Based Testing Configuration

**Library Selection:**
- **Frontend:** fast-check (JavaScript/TypeScript property testing library)
- **Backend:** fast-check (Node.js compatible)

**Test Configuration:**
- Minimum 100 iterations per property test (due to randomization)
- Each property test must reference its design document property
- Tag format: `// Feature: post-comments, Property {number}: {property_text}`

**Example Property Test Structure:**

```javascript
// Feature: post-comments, Property 1: Comment Creation Completeness
test('comment creation persists all required fields', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.string({ minLength: 1, maxLength: 500 }),
      fc.uuid(),
      async (commentText, userId) => {
        // Create comment
        const comment = await createComment(postId, commentText, userId);
        
        // Verify all fields present
        expect(comment.id).toBeDefined();
        expect(comment.postId).toBe(postId);
        expect(comment.userId).toBe(userId);
        expect(comment.text).toBe(commentText);
        expect(comment.createdAt).toBeDefined();
        expect(comment.likesCount).toBe(0);
        
        // Verify retrievable
        const retrieved = await getComment(comment.id);
        expect(retrieved).toEqual(comment);
      }
    ),
    { numRuns: 100 }
  );
});
```

### Unit Testing Strategy

**Frontend Component Tests:**
- CommentThread: Rendering, pagination, empty state
- CommentItem: Like button, delete button visibility, author display
- CommentInput: Character counter, validation, submit button state
- Integration: Comment creation flow, deletion flow

**Backend Lambda Tests:**
- createComment: Validation, persistence, count increment
- getComments: Retrieval, ordering, pagination
- likeComment: Toggle behavior, count updates
- deleteComment: Authorization, removal, count decrement

**Edge Cases to Test:**
- Empty comment thread (0 comments)
- Exactly 10 comments (pagination boundary)
- 500 character comment (length boundary)
- 501 character comment (over limit)
- Whitespace-only comments (various whitespace types)
- Concurrent like/unlike operations
- Deleting already-deleted comment
- Liking deleted comment

### Integration Testing

**E2E Tests (Playwright):**
- Complete comment creation flow
- Comment thread display and pagination
- Like/unlike interaction
- Delete own comment with confirmation
- Error handling scenarios

**API Integration Tests:**
- Full request/response cycle for each endpoint
- Authentication middleware integration
- DynamoDB query patterns
- Error response formats

### Test Coverage Goals

- Unit test coverage: >80% for business logic
- Property test coverage: All 18 correctness properties
- E2E test coverage: Critical user flows
- Edge case coverage: All identified boundary conditions

### Testing Tools

**Frontend:**
- Vitest for unit tests
- React Testing Library for component tests
- fast-check for property-based tests
- Playwright for E2E tests

**Backend:**
- Jest for unit tests
- fast-check for property-based tests
- AWS SDK mocks for DynamoDB testing
- Supertest for API endpoint testing

## Performance Considerations

### Response Time Requirements

**Target Latencies:**
- Comment creation: <300ms (p95)
- Comment retrieval: <500ms for up to 1000 comments (p95)
- Like/unlike: <200ms (p95)
- Comment deletion: <300ms (p95)

### Optimization Strategies

**Database Query Optimization:**
- Use GSI `postId-index` for efficient comment retrieval by post
- Limit query results to 10-50 comments per page
- Use DynamoDB pagination tokens for large result sets
- Avoid scanning entire table

**Frontend Optimization:**
- Lazy load comment threads (don't fetch until user expands)
- Implement virtual scrolling for threads >100 comments
- Debounce character counter updates
- Optimistic UI updates for like/unlike

**Caching Strategy:**
- Cache comment threads in React state
- Invalidate cache on create/delete operations
- Cache user data to avoid repeated lookups
- Consider CloudFront caching for GET endpoints (short TTL)

### Scalability Considerations

**DynamoDB Capacity:**
- Pay-per-request billing mode (no capacity planning needed)
- GSI automatically scales with table
- Consider provisioned capacity if traffic becomes predictable

**Lambda Concurrency:**
- Default concurrency limits sufficient for initial launch
- Monitor throttling metrics in CloudWatch
- Request limit increase if needed

**Pagination Strategy:**
- Default page size: 10 comments
- Maximum page size: 50 comments
- Use DynamoDB LastEvaluatedKey for pagination tokens
- Frontend implements infinite scroll or "Load More" button

## Security Considerations

### Authentication & Authorization

**Token Validation:**
- All endpoints require valid JWT token
- Token validated via AWS Cognito
- User context extracted from token claims
- Expired tokens rejected with 401

**Authorization Rules:**
- Any authenticated user can create comments
- Any authenticated user can like comments
- Only comment author can delete their comments
- No admin override for comment deletion (future enhancement)

### Input Validation

**Comment Text:**
- Server-side validation (never trust client)
- Maximum length: 500 characters
- Reject empty or whitespace-only
- Sanitize HTML/script tags (prevent XSS)
- Validate UTF-8 encoding

**Request Parameters:**
- Validate UUID format for IDs
- Validate pagination tokens
- Reject malformed requests with 400

### Data Protection

**PII Handling:**
- Comments may contain user-generated PII
- No automatic PII detection/redaction
- User responsible for content
- Deletion removes all comment data

**SQL Injection Prevention:**
- DynamoDB NoSQL (not vulnerable to SQL injection)
- Use parameterized queries via AWS SDK
- Never concatenate user input into queries

### Rate Limiting

**API Gateway Throttling:**
- Default: 10,000 requests per second
- Burst: 5,000 requests
- Per-user rate limiting: Consider implementing if abuse detected

**DynamoDB Throttling:**
- Pay-per-request mode handles bursts automatically
- Monitor for hot partition issues
- Implement exponential backoff in Lambda

## Deployment Strategy

### Infrastructure Changes

**New DynamoDB Table:**
```typescript
// Add to infrastructure/lib/app-stack.ts
this.commentLikesTable = new dynamodb.Table(this, 'CommentLikesTable', {
  partitionKey: { name: 'userId', type: dynamodb.AttributeType.STRING },
  sortKey: { name: 'commentId', type: dynamodb.AttributeType.STRING },
  billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
  removalPolicy: cdk.RemovalPolicy.DESTROY
});

this.commentLikesTable.addGlobalSecondaryIndex({
  indexName: 'commentId-index',
  partitionKey: { name: 'commentId', type: dynamodb.AttributeType.STRING },
  projectionType: dynamodb.ProjectionType.ALL
});
```

**New Lambda Functions:**
```typescript
// Add 4 Lambda functions to CDK stack
const createCommentFunction = new lambda.Function(this, 'CreateCommentFunction', {
  runtime: lambda.Runtime.NODEJS_22_X,
  handler: 'createComment.handler',
  code: lambda.Code.fromAsset(getLambdaPackagePath('createComment')),
  environment: {
    COMMENTS_TABLE: this.commentsTable.tableName,
    POSTS_TABLE: this.postsTable.tableName,
    USERS_TABLE: this.usersTable.tableName
  }
});

// Similar for getComments, likeComment, deleteComment
```

**API Gateway Routes:**
```typescript
// Add to existing API Gateway
const postIdResource = posts.addResource('{postId}');
const commentsResource = postIdResource.addResource('comments');
commentsResource.addMethod('GET', new apigateway.LambdaIntegration(getCommentsFunction));
commentsResource.addMethod('POST', new apigateway.LambdaIntegration(createCommentFunction));

const comments = this.api.root.addResource('comments');
const commentId = comments.addResource('{commentId}');
commentId.addMethod('DELETE', new apigateway.LambdaIntegration(deleteCommentFunction));

const likeComment = commentId.addResource('like');
likeComment.addMethod('POST', new apigateway.LambdaIntegration(likeCommentFunction));
```

**IAM Permissions:**
```typescript
// Grant Lambda functions access to tables
this.commentsTable.grantReadWriteData(createCommentFunction);
this.commentsTable.grantReadData(getCommentsFunction);
this.commentsTable.grantReadWriteData(likeCommentFunction);
this.commentsTable.grantReadWriteData(deleteCommentFunction);
this.commentLikesTable.grantReadWriteData(likeCommentFunction);
this.commentLikesTable.grantReadWriteData(deleteCommentFunction);
this.postsTable.grantReadWriteData(createCommentFunction);
this.postsTable.grantReadWriteData(deleteCommentFunction);
this.usersTable.grantReadData(getCommentsFunction);
```

### Deployment Steps

1. **Deploy Infrastructure:**
   ```bash
   cd infrastructure
   yarn deploy:infra
   ```

2. **Deploy Backend:**
   ```bash
   cd backend
   yarn deploy
   ```

3. **Deploy Frontend:**
   ```bash
   cd frontend
   yarn build:frontend
   yarn deploy:frontend
   yarn invalidate:cdn
   ```

### Rollback Strategy

**Infrastructure Rollback:**
- CDK maintains stack history
- Rollback via AWS Console or CLI
- New tables can be deleted without data loss (development)

**Lambda Rollback:**
- Use Lambda versioning and aliases
- Point alias to previous version
- API Gateway automatically routes to correct version

**Frontend Rollback:**
- Redeploy previous S3 build
- Invalidate CloudFront cache
- Frontend backward compatible with existing backend

### Monitoring & Observability

**CloudWatch Metrics:**
- Lambda invocation count, duration, errors
- DynamoDB read/write capacity, throttles
- API Gateway 4xx/5xx errors, latency

**CloudWatch Logs:**
- Lambda function logs with request IDs
- Error stack traces
- User actions (create, like, delete)

**Alarms:**
- Lambda error rate >5%
- API Gateway 5xx rate >1%
- DynamoDB throttling events
- Lambda duration >3000ms (p95)

**Dashboards:**
- Comment creation rate over time
- Average comments per post
- Like/unlike ratio
- Error rates by endpoint

## Future Enhancements

### Phase 2 Features

**Nested Replies:**
- Allow comments on comments (one level deep)
- Update data model with `parentCommentId` field
- Modify UI to show threaded conversations

**Rich Text Comments:**
- Support markdown formatting
- Link previews
- Emoji picker
- @mentions

**Comment Editing:**
- Allow users to edit their comments within 5 minutes
- Show "edited" indicator
- Store edit history

**Comment Moderation:**
- Report inappropriate comments
- Admin dashboard for moderation
- Auto-hide reported comments pending review

### Performance Enhancements

**Real-time Updates:**
- WebSocket integration for live comment updates
- Push notifications for new comments
- Optimistic UI with conflict resolution

**Advanced Caching:**
- Redis cache for hot comment threads
- CDN caching with cache invalidation
- Client-side cache with service workers

**Search & Discovery:**
- Full-text search on comments
- Trending comment threads
- Most-liked comments

### Analytics

**Comment Metrics:**
- Average comments per post
- Comment engagement rate
- Peak commenting times
- User comment frequency

**A/B Testing:**
- Comment input placement
- Character limit variations
- Like button design
- Pagination vs infinite scroll

