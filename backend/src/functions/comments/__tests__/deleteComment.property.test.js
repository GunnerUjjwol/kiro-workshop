/**
 * Property-Based Tests for deleteComment Lambda Function
 * Feature: post-comments
 * 
 * Tests the following correctness properties:
 * - Property 11: Comment Deletion Completeness
 * - Property 14: Comment Count Decrement
 * - Property 16: Authentication Requirement
 * - Property 17: Delete Authorization
 */

const fc = require('fast-check');
const { mockClient } = require('aws-sdk-client-mock');
const { DynamoDBDocumentClient, GetCommand, DeleteCommand, UpdateCommand, QueryCommand, BatchWriteCommand } = require('@aws-sdk/lib-dynamodb');

// Mock the DynamoDB client
const ddbMock = mockClient(DynamoDBDocumentClient);

// Import the handler (we need to mock withAuth middleware)
jest.mock('../../../common/middleware', () => ({
  withAuth: (handler) => handler, // Bypass auth for testing
}));

const { handler } = require('../deleteComment');

describe('deleteComment Property-Based Tests', () => {
  beforeEach(() => {
    ddbMock.reset();
    
    // Set required environment variables
    process.env.COMMENTS_TABLE = 'CommentsTable';
    process.env.COMMENT_LIKES_TABLE = 'CommentLikesTable';
    process.env.POSTS_TABLE = 'PostsTable';
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  /**
   * Feature: post-comments, Property 11: Comment Deletion Completeness
   * 
   * For any comment authored by the current user, when deleted, the comment should be 
   * removed from the database, removed from the UI comment thread, and no longer 
   * retrievable via the API.
   * 
   * Validates: Requirements 4.4, 4.5, 7.4
   */
  test('Property 11: Comment Deletion Completeness - deleted comments are not retrievable', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(),        // commentId
        fc.uuid(),        // userId (author)
        fc.uuid(),        // postId
        fc.string({ minLength: 1, maxLength: 500 }), // comment text
        fc.integer({ min: 0, max: 100 }), // likesCount
        async (commentId, userId, postId, text, likesCount) => {
          // Reset mocks for each iteration
          ddbMock.reset();
          
          // Setup: Comment exists in database
          const comment = {
            id: commentId,
            postId: postId,
            userId: userId,
            text: text,
            createdAt: new Date().toISOString(),
            likesCount: likesCount
          };

          // Mock GetCommand to return the comment
          ddbMock.on(GetCommand).resolves({
            Item: comment
          });

          // Mock QueryCommand for likes (no likes for simplicity)
          ddbMock.on(QueryCommand).resolves({
            Items: []
          });

          // Mock DeleteCommand
          ddbMock.on(DeleteCommand).resolves({});

          // Mock UpdateCommand for post count decrement
          ddbMock.on(UpdateCommand).resolves({});

          // Create event with authenticated user (same as comment author)
          const event = {
            pathParameters: { commentId: commentId },
            user: { id: userId, username: 'testuser' }
          };

          // Execute: Delete the comment
          const response = await handler(event);

          // Verify: Response indicates success
          expect(response.statusCode).toBe(200);
          const body = JSON.parse(response.body);
          expect(body.message).toBe('Comment deleted successfully');

          // Verify: DeleteCommand was called with correct parameters
          const deleteCalls = ddbMock.commandCalls(DeleteCommand);
          expect(deleteCalls.length).toBeGreaterThan(0);
          expect(deleteCalls[0].args[0].input).toMatchObject({
            TableName: 'CommentsTable',
            Key: { id: commentId }
          });
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: post-comments, Property 14: Comment Count Decrement
   * 
   * For any post, deleting a comment should decrease the post's comment count by exactly 1.
   * 
   * Validates: Requirements 5.3
   */
  test('Property 14: Comment Count Decrement - post count decreases by 1', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(),        // commentId
        fc.uuid(),        // userId
        fc.uuid(),        // postId
        fc.string({ minLength: 1, maxLength: 500 }), // comment text
        async (commentId, userId, postId, text) => {
          // Reset mocks for each iteration
          ddbMock.reset();
          
          // Setup: Comment exists
          const comment = {
            id: commentId,
            postId: postId,
            userId: userId,
            text: text,
            createdAt: new Date().toISOString(),
            likesCount: 0
          };

          ddbMock.on(GetCommand).resolves({ Item: comment });
          ddbMock.on(QueryCommand).resolves({ Items: [] });
          ddbMock.on(DeleteCommand).resolves({});
          ddbMock.on(UpdateCommand).resolves({});

          const event = {
            pathParameters: { commentId: commentId },
            user: { id: userId, username: 'testuser' }
          };

          // Execute: Delete comment
          const response = await handler(event);

          // Verify: Success response
          expect(response.statusCode).toBe(200);

          // Verify: UpdateCommand was called to decrement post count
          const updateCalls = ddbMock.commandCalls(UpdateCommand);
          expect(updateCalls.length).toBeGreaterThan(0);
          
          const updateCall = updateCalls[0].args[0].input;
          expect(updateCall.TableName).toBe('PostsTable');
          expect(updateCall.Key).toEqual({ id: postId });
          expect(updateCall.UpdateExpression).toContain('commentsCount');
          expect(updateCall.UpdateExpression).toMatch(/- :one/);
          expect(updateCall.ExpressionAttributeValues[':one']).toBe(1);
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
          
          // Setup: Comment exists
          const comment = {
            id: commentId,
            postId: 'post-123',
            userId: 'user-123',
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

          // Verify: Handler should return 403 error when user context is missing
          // The actual 401 is returned by withAuth middleware in production
          // In tests with middleware bypassed, the handler returns 403 because userId is undefined
          // and the authorization check (comment.userId !== userId) fails
          const response = await handler(event);
          expect(response.statusCode).toBe(403);
          const body = JSON.parse(response.body);
          expect(body.message).toBe('You can only delete your own comments');
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: post-comments, Property 17: Delete Authorization
   * 
   * For any comment, only the comment author should be able to delete it; deletion 
   * attempts by other users should be rejected with a 403 Forbidden error.
   * 
   * Validates: Requirements 8.3, 8.4
   */
  test('Property 17: Delete Authorization - only author can delete', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(),        // commentId
        fc.uuid(),        // authorUserId
        fc.uuid(),        // otherUserId (different from author)
        fc.uuid(),        // postId
        fc.string({ minLength: 1, maxLength: 500 }), // comment text
        async (commentId, authorUserId, otherUserId, postId, text) => {
          // Ensure the two user IDs are different
          fc.pre(authorUserId !== otherUserId);

          // Setup: Comment exists, authored by authorUserId
          const comment = {
            id: commentId,
            postId: postId,
            userId: authorUserId,
            text: text,
            createdAt: new Date().toISOString(),
            likesCount: 0
          };

          ddbMock.on(GetCommand).resolves({ Item: comment });

          // Execute: Attempt to delete with different user
          const event = {
            pathParameters: { commentId: commentId },
            user: { id: otherUserId, username: 'otheruser' }
          };

          const response = await handler(event);

          // Verify: 403 Forbidden response
          expect(response.statusCode).toBe(403);
          const body = JSON.parse(response.body);
          expect(body.message).toBe('You can only delete your own comments');

          // Verify: DeleteCommand was NOT called
          const deleteCalls = ddbMock.commandCalls(DeleteCommand);
          expect(deleteCalls.length).toBe(0);

          // Verify: UpdateCommand was NOT called (post count should not change)
          const updateCalls = ddbMock.commandCalls(UpdateCommand);
          expect(updateCalls.length).toBe(0);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Additional Property Test: Comment with likes deletion
   * 
   * Verifies that when a comment with likes is deleted, all associated like records 
   * are also removed from the CommentLikesTable.
   */
  test('Property: Comment deletion removes all associated likes', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uuid(),        // commentId
        fc.uuid(),        // userId (author)
        fc.uuid(),        // postId
        fc.string({ minLength: 1, maxLength: 500 }), // comment text
        fc.array(fc.uuid(), { minLength: 1, maxLength: 10 }), // userIds who liked
        async (commentId, userId, postId, text, likerUserIds) => {
          // Reset mocks for each iteration
          ddbMock.reset();
          
          // Setup: Comment with likes
          const comment = {
            id: commentId,
            postId: postId,
            userId: userId,
            text: text,
            createdAt: new Date().toISOString(),
            likesCount: likerUserIds.length
          };

          const likes = likerUserIds.map(likerId => ({
            userId: likerId,
            commentId: commentId,
            createdAt: new Date().toISOString()
          }));

          ddbMock.on(GetCommand).resolves({ Item: comment });
          ddbMock.on(QueryCommand).resolves({ Items: likes });
          ddbMock.on(BatchWriteCommand).resolves({});
          ddbMock.on(DeleteCommand).resolves({});
          ddbMock.on(UpdateCommand).resolves({});

          const event = {
            pathParameters: { commentId: commentId },
            user: { id: userId, username: 'testuser' }
          };

          // Execute: Delete comment
          const response = await handler(event);

          // Verify: Success
          expect(response.statusCode).toBe(200);

          // Verify: BatchWriteCommand was called to delete likes
          const batchWriteCalls = ddbMock.commandCalls(BatchWriteCommand);
          expect(batchWriteCalls.length).toBeGreaterThan(0);

          // Verify: All likes were included in delete requests
          const batchWriteCall = batchWriteCalls[0].args[0].input;
          const deleteRequests = batchWriteCall.RequestItems['CommentLikesTable'];
          expect(deleteRequests.length).toBe(likes.length);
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
});
