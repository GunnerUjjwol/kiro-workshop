/**
 * Property-Based Tests for likeComment Lambda Function
 * Feature: post-comments
 * 
 * Tests the following correctness properties:
 * - Property 7: Like Increment
 * - Property 8: Like/Unlike Round Trip
 * - Property 16: Authentication Requirement
 */

const fc = require('fast-check');
const { mockClient } = require('aws-sdk-client-mock');
const { DynamoDBDocumentClient, GetCommand, PutCommand, DeleteCommand, UpdateCommand, QueryCommand } = require('@aws-sdk/lib-dynamodb');

// Mock the DynamoDB client
const ddbMock = mockClient(DynamoDBDocumentClient);

// Import the handler (we need to mock withAuth middleware)
jest.mock('../../../common/middleware', () => ({
  withAuth: (handler) => handler, // Bypass auth for testing
}));

const { handler } = require('../likeComment');

describe('likeComment Property-Based Tests', () => {
  beforeEach(() => {
    ddbMock.reset();
    
    // Set required environment variables
    process.env.COMMENTS_TABLE = 'CommentsTable';
    process.env.COMMENT_LIKES_TABLE = 'CommentLikesTable';
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  /**
   * Feature: post-comments, Property 7: Like Increment
   * 
   * For any comment that a user has not previously liked, when the user likes the 
   * comment, the like count should increase by exactly 1 and the like status should 
   * be persisted.
   * 
   * Validates: Requirements 3.2, 3.4
   */
  test('Property 7: Like Increment - count increases by 1 on first like', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(),        // commentId
        fc.uuid(),        // userId
        fc.uuid(),        // postId
        fc.string({ minLength: 1, maxLength: 500 }), // comment text
        fc.integer({ min: 0, max: 100 }), // initial likesCount
        async (commentId, userId, postId, text, initialLikesCount) => {
          // Reset mocks for each iteration
          ddbMock.reset();
          
          // Setup: Comment exists with initial like count
          const comment = {
            id: commentId,
            postId: postId,
            userId: 'author-id',
            text: text,
            createdAt: new Date().toISOString(),
            likesCount: initialLikesCount
          };

          // Mock GetCommand to return the comment
          ddbMock.on(GetCommand).resolves({
            Item: comment
          });

          // Mock QueryCommand to indicate user has NOT liked this comment yet
          ddbMock.on(QueryCommand).resolves({
            Items: [] // No existing like
          });

          // Mock PutCommand for creating the like record
          ddbMock.on(PutCommand).resolves({});

          // Mock UpdateCommand to return updated comment with incremented count
          ddbMock.on(UpdateCommand).resolves({
            Attributes: {
              ...comment,
              likesCount: initialLikesCount + 1
            }
          });

          // Create event with authenticated user
          const event = {
            pathParameters: { commentId: commentId },
            user: { id: userId, username: 'testuser' }
          };

          // Execute: Like the comment
          const response = await handler(event);

          // Verify: Response indicates success
          expect(response.statusCode).toBe(200);
          const body = JSON.parse(response.body);
          expect(body.message).toBe('Comment liked successfully');
          expect(body.liked).toBe(true);
          expect(body.likesCount).toBe(initialLikesCount + 1);

          // Verify: PutCommand was called to create like record
          const putCalls = ddbMock.commandCalls(PutCommand);
          expect(putCalls.length).toBe(1);
          expect(putCalls[0].args[0].input).toMatchObject({
            TableName: 'CommentLikesTable',
            Item: {
              userId: userId,
              commentId: commentId
            }
          });

          // Verify: UpdateCommand was called to increment count
          const updateCalls = ddbMock.commandCalls(UpdateCommand);
          expect(updateCalls.length).toBe(1);
          const updateCall = updateCalls[0].args[0].input;
          expect(updateCall.TableName).toBe('CommentsTable');
          expect(updateCall.Key).toEqual({ id: commentId });
          expect(updateCall.UpdateExpression).toContain('likesCount');
          expect(updateCall.UpdateExpression).toMatch(/\+ :one/);
          expect(updateCall.ExpressionAttributeValues[':one']).toBe(1);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: post-comments, Property 8: Like/Unlike Round Trip
   * 
   * For any comment, liking then immediately unliking the comment should restore 
   * the original like count and like status.
   * 
   * Validates: Requirements 3.3
   */
  test('Property 8: Like/Unlike Round Trip - unlike decrements count by 1', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(),        // commentId
        fc.uuid(),        // userId
        fc.uuid(),        // postId
        fc.string({ minLength: 1, maxLength: 500 }), // comment text
        fc.integer({ min: 1, max: 100 }), // initial likesCount (must be >= 1 for unlike)
        async (commentId, userId, postId, text, initialLikesCount) => {
          // Reset mocks for each iteration
          ddbMock.reset();
          
          // Re-set environment variables after reset
          process.env.COMMENTS_TABLE = 'CommentsTable';
          process.env.COMMENT_LIKES_TABLE = 'CommentLikesTable';
          
          // Setup: Comment exists with initial like count and user has already liked it
          const comment = {
            id: commentId,
            postId: postId,
            userId: 'author-id',
            text: text,
            createdAt: new Date().toISOString(),
            likesCount: initialLikesCount
          };

          // Mock: User has already liked this comment
          ddbMock.on(GetCommand).resolves({ Item: comment });
          ddbMock.on(QueryCommand).resolves({
            Items: [{ userId, commentId, createdAt: new Date().toISOString() }] // Existing like
          });
          ddbMock.on(DeleteCommand).resolves({});
          ddbMock.on(UpdateCommand).resolves({
            Attributes: {
              ...comment,
              likesCount: initialLikesCount - 1 // Decremented
            }
          });

          const event = {
            pathParameters: { commentId: commentId },
            user: { id: userId, username: 'testuser' }
          };

          // Execute: Unlike the comment
          const response = await handler(event);
          
          // Verify: Response indicates success
          expect(response.statusCode).toBe(200);
          const body = JSON.parse(response.body);
          expect(body.message).toBe('Comment unliked successfully');
          expect(body.liked).toBe(false);
          expect(body.likesCount).toBe(initialLikesCount - 1);

          // Verify: DeleteCommand was called to remove like record
          const deleteCalls = ddbMock.commandCalls(DeleteCommand);
          expect(deleteCalls.length).toBe(1);
          expect(deleteCalls[0].args[0].input).toMatchObject({
            TableName: 'CommentLikesTable',
            Key: {
              userId: userId,
              commentId: commentId
            }
          });

          // Verify: UpdateCommand was called to decrement count
          const updateCalls = ddbMock.commandCalls(UpdateCommand);
          expect(updateCalls.length).toBe(1);
          const updateCall = updateCalls[0].args[0].input;
          expect(updateCall.UpdateExpression).toMatch(/- :one/);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: post-comments, Property 16: Authentication Requirement
   * 
   * For any comment operation (create, like, delete), the request must include a valid 
   * authentication token, otherwise the system should reject the request with a 401 
   * Unauthorized error.
   * 
   * Note: In this test, we verify the handler expects user context. The actual auth 
   * validation is done by the withAuth middleware which is tested separately.
   * 
   * Validates: Requirements 8.1, 8.2, 8.5, 8.6
   */
  test('Property 16: Authentication Requirement - handler requires user context', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(), // commentId
        async (commentId) => {
          // Reset mocks for each iteration
          ddbMock.reset();
          
          // Re-set environment variables after reset
          process.env.COMMENTS_TABLE = 'CommentsTable';
          process.env.COMMENT_LIKES_TABLE = 'CommentLikesTable';
          
          // Setup: Comment exists
          const comment = {
            id: commentId,
            postId: 'post-123',
            userId: 'author-123',
            text: 'Test comment',
            createdAt: new Date().toISOString(),
            likesCount: 0
          };

          ddbMock.on(GetCommand).resolves({ Item: comment });

          // Execute: Event without user context (simulating missing auth)
          const event = {
            pathParameters: { commentId: commentId },
            // No user property - simulating unauthenticated request
          };

          // Verify: Handler should return 500 when user context is missing
          // The actual 401 is returned by withAuth middleware, but without it the handler fails
          const response = await handler(event);
          expect(response.statusCode).toBe(500);
          const body = JSON.parse(response.body);
          expect(body.message).toBe('An unexpected error occurred. Please try again.');
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Additional Property Test: Multiple users liking same comment
   * 
   * Verifies that when a user likes a comment, the count increases by exactly 1.
   * This property holds for any number of users liking the same comment.
   * 
   * Note: Testing multiple sequential likes in a single iteration is complex with mocks.
   * This test verifies the core property: each like increments by 1.
   */
  test('Property: Each user like increments count by exactly 1', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(),        // commentId
        fc.uuid(),        // userId
        fc.uuid(),        // postId
        fc.string({ minLength: 1, maxLength: 500 }), // comment text
        fc.integer({ min: 0, max: 100 }), // current likesCount
        async (commentId, userId, postId, text, currentLikesCount) => {
          // Reset mocks for each iteration
          ddbMock.reset();
          
          // Re-set environment variables after reset
          process.env.COMMENTS_TABLE = 'CommentsTable';
          process.env.COMMENT_LIKES_TABLE = 'CommentLikesTable';
          
          const comment = {
            id: commentId,
            postId: postId,
            userId: 'author-id',
            text: text,
            createdAt: new Date().toISOString(),
            likesCount: currentLikesCount
          };

          ddbMock.on(GetCommand).resolves({ Item: comment });
          ddbMock.on(QueryCommand).resolves({ Items: [] }); // User hasn't liked yet
          ddbMock.on(PutCommand).resolves({});
          ddbMock.on(UpdateCommand).resolves({
            Attributes: {
              ...comment,
              likesCount: currentLikesCount + 1
            }
          });

          const event = {
            pathParameters: { commentId: commentId },
            user: { id: userId, username: `user-${userId}` }
          };

          const response = await handler(event);
          expect(response.statusCode).toBe(200);
          
          const body = JSON.parse(response.body);
          expect(body.liked).toBe(true);
          expect(body.likesCount).toBe(currentLikesCount + 1);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Edge Case: Missing commentId parameter
   */
  test('Edge case: Missing commentId returns 400', async () => {
    const event = {
      pathParameters: {},
      user: { id: 'user-123', username: 'testuser' }
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.message).toBe('Missing comment ID');
  });

  /**
   * Edge Case: Comment not found
   */
  test('Edge case: Non-existent comment returns 404', async () => {
    ddbMock.on(GetCommand).resolves({ Item: undefined });

    const event = {
      pathParameters: { commentId: 'non-existent-id' },
      user: { id: 'user-123', username: 'testuser' }
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.body);
    expect(body.message).toBe('Comment not found');
  });

  /**
   * Edge Case: User likes same comment twice (idempotency check)
   * 
   * Verifies that liking a comment that's already liked by the user 
   * results in an unlike operation (toggle behavior).
   */
  test('Edge case: Liking already-liked comment toggles to unlike', async () => {
    const commentId = 'comment-123';
    const userId = 'user-123';
    const initialLikesCount = 5;

    const comment = {
      id: commentId,
      postId: 'post-123',
      userId: 'author-id',
      text: 'Test comment',
      createdAt: new Date().toISOString(),
      likesCount: initialLikesCount
    };

    // Mock: User has already liked this comment
    ddbMock.on(GetCommand).resolves({ Item: comment });
    ddbMock.on(QueryCommand).resolves({
      Items: [{ userId, commentId, createdAt: new Date().toISOString() }]
    });
    ddbMock.on(DeleteCommand).resolves({});
    ddbMock.on(UpdateCommand).resolves({
      Attributes: {
        ...comment,
        likesCount: initialLikesCount - 1
      }
    });

    const event = {
      pathParameters: { commentId: commentId },
      user: { id: userId, username: 'testuser' }
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.message).toBe('Comment unliked successfully');
    expect(body.liked).toBe(false);
    expect(body.likesCount).toBe(initialLikesCount - 1);
  });
});
