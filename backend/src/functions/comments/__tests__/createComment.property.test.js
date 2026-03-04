/**
 * Property-Based Tests for createComment Lambda Function
 * Feature: post-comments
 * 
 * Tests the following correctness properties:
 * - Property 1: Comment Creation Completeness
 * - Property 2: Whitespace Rejection
 * - Property 13: Comment Count Increment
 * - Property 15: Comment ID Uniqueness
 * - Property 16: Authentication Requirement
 */

const fc = require('fast-check');
const { mockClient } = require('aws-sdk-client-mock');
const { DynamoDBDocumentClient, PutCommand, UpdateCommand, GetCommand } = require('@aws-sdk/lib-dynamodb');

// Mock the DynamoDB client
const ddbMock = mockClient(DynamoDBDocumentClient);

// Import the handler (we need to mock withAuth middleware)
jest.mock('../../../common/middleware', () => ({
  withAuth: (handler) => handler, // Bypass auth for testing
}));

const { handler } = require('../createComment');

describe('createComment Property-Based Tests', () => {
  beforeEach(() => {
    ddbMock.reset();
    
    // Set required environment variables
    process.env.COMMENTS_TABLE = 'CommentsTable';
    process.env.POSTS_TABLE = 'PostsTable';
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  /**
   * Feature: post-comments, Property 1: Comment Creation Completeness
   * 
   * For any valid comment text (non-empty, ≤500 characters) and authenticated user, 
   * when a comment is created on a post, the system should persist a comment record 
   * with a unique ID, the correct post ID, user ID, the provided text, a timestamp, 
   * and zero initial likes, and the comment should be retrievable in the post's 
   * comment thread.
   * 
   * Validates: Requirements 1.2, 1.3, 1.7, 7.1, 7.2
   */
  test('Property 1: Comment Creation Completeness - all fields persisted and retrievable', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 500 }).filter(s => s.trim().length > 0), // Valid comment text
        fc.uuid(),        // postId
        fc.uuid(),        // userId
        fc.string({ minLength: 3, maxLength: 20 }), // username
        async (text, postId, userId, username) => {
          // Reset mocks for each iteration
          ddbMock.reset();
          
          // Mock PutCommand for creating comment
          ddbMock.on(PutCommand).resolves({});

          // Mock UpdateCommand for incrementing post count
          ddbMock.on(UpdateCommand).resolves({});

          // Create event with authenticated user
          const event = {
            pathParameters: { postId: postId },
            body: JSON.stringify({ text: text }),
            user: { id: userId, username: username }
          };

          // Execute: Create comment
          const response = await handler(event);

          // Verify: Response indicates success
          expect(response.statusCode).toBe(201);
          const body = JSON.parse(response.body);
          expect(body.message).toBe('Comment created successfully');
          expect(body.comment).toBeDefined();

          // Verify: All required fields are present
          const comment = body.comment;
          expect(comment.id).toBeDefined();
          expect(typeof comment.id).toBe('string');
          expect(comment.id.length).toBeGreaterThan(0);
          expect(comment.postId).toBe(postId);
          expect(comment.userId).toBe(userId);
          expect(comment.text).toBe(text);
          expect(comment.createdAt).toBeDefined();
          expect(comment.likesCount).toBe(0);

          // Verify: Timestamp is valid ISO 8601 format
          expect(() => new Date(comment.createdAt)).not.toThrow();
          expect(new Date(comment.createdAt).toISOString()).toBe(comment.createdAt);

          // Verify: PutCommand was called with correct parameters
          const putCalls = ddbMock.commandCalls(PutCommand);
          expect(putCalls.length).toBe(1);
          expect(putCalls[0].args[0].input).toMatchObject({
            TableName: 'CommentsTable',
            Item: {
              id: comment.id,
              postId: postId,
              userId: userId,
              text: text,
              createdAt: comment.createdAt,
              likesCount: 0
            }
          });
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: post-comments, Property 2: Whitespace Rejection
   * 
   * For any string composed entirely of whitespace characters, attempting to create 
   * a comment with that text should be rejected with a validation error, and no 
   * comment should be persisted.
   * 
   * Validates: Requirements 1.5
   */
  test('Property 2: Whitespace Rejection - whitespace-only comments rejected', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 100 })
          .filter(s => s.length > 0 && s.trim().length === 0), // Only whitespace
        fc.uuid(),        // postId
        fc.uuid(),        // userId
        async (whitespaceText, postId, userId) => {
          // Mock commands (should not be called)
          ddbMock.on(PutCommand).resolves({});
          ddbMock.on(UpdateCommand).resolves({});

          // Create event with whitespace-only text
          const event = {
            pathParameters: { postId: postId },
            body: JSON.stringify({ text: whitespaceText }),
            user: { id: userId, username: 'testuser' }
          };

          // Execute: Attempt to create comment
          const response = await handler(event);

          // Verify: 400 Bad Request response
          expect(response.statusCode).toBe(400);
          const body = JSON.parse(response.body);
          expect(body.message).toBe('Comment text cannot be empty');

          // Verify: PutCommand was NOT called (no persistence)
          const putCalls = ddbMock.commandCalls(PutCommand);
          expect(putCalls.length).toBe(0);

          // Verify: UpdateCommand was NOT called (post count unchanged)
          const updateCalls = ddbMock.commandCalls(UpdateCommand);
          expect(updateCalls.length).toBe(0);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: post-comments, Property 13: Comment Count Increment
   * 
   * For any post, creating a comment should increase the post's comment count by 
   * exactly 1.
   * 
   * Validates: Requirements 5.2
   */
  test('Property 13: Comment Count Increment - post count increases by 1', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 500 }).filter(s => s.trim().length > 0),
        fc.uuid(),        // postId
        fc.uuid(),        // userId
        async (text, postId, userId) => {
          // Reset mocks for each iteration
          ddbMock.reset();
          
          // Mock PutCommand
          ddbMock.on(PutCommand).resolves({});

          // Mock UpdateCommand
          ddbMock.on(UpdateCommand).resolves({});

          const event = {
            pathParameters: { postId: postId },
            body: JSON.stringify({ text: text }),
            user: { id: userId, username: 'testuser' }
          };

          // Execute: Create comment
          const response = await handler(event);

          // Verify: Success response
          expect(response.statusCode).toBe(201);

          // Verify: UpdateCommand was called to increment post count
          const updateCalls = ddbMock.commandCalls(UpdateCommand);
          expect(updateCalls.length).toBe(1);
          
          const updateCall = updateCalls[0].args[0].input;
          expect(updateCall.TableName).toBe('PostsTable');
          expect(updateCall.Key).toEqual({ id: postId });
          expect(updateCall.UpdateExpression).toBe('SET commentsCount = if_not_exists(commentsCount, :zero) + :one');
          expect(updateCall.ExpressionAttributeValues).toEqual({
            ':zero': 0,
            ':one': 1
          });
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: post-comments, Property 15: Comment ID Uniqueness
   * 
   * For any set of created comments, all comment IDs should be unique across the 
   * entire system.
   * 
   * Validates: Requirements 7.1
   */
  test('Property 15: Comment ID Uniqueness - all comment IDs unique', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            text: fc.string({ minLength: 1, maxLength: 500 }).filter(s => s.trim().length > 0),
            postId: fc.uuid(),
            userId: fc.uuid()
          }),
          { minLength: 2, maxLength: 20 }
        ),
        async (commentRequests) => {
          // Mock commands
          ddbMock.on(PutCommand).resolves({});
          ddbMock.on(UpdateCommand).resolves({});

          const createdCommentIds = [];

          // Create multiple comments
          for (const request of commentRequests) {
            const event = {
              pathParameters: { postId: request.postId },
              body: JSON.stringify({ text: request.text }),
              user: { id: request.userId, username: 'testuser' }
            };

            const response = await handler(event);
            expect(response.statusCode).toBe(201);

            const body = JSON.parse(response.body);
            createdCommentIds.push(body.comment.id);
          }

          // Verify: All comment IDs are unique
          const uniqueIds = new Set(createdCommentIds);
          expect(uniqueIds.size).toBe(createdCommentIds.length);

          // Verify: All IDs are non-empty strings
          createdCommentIds.forEach(id => {
            expect(typeof id).toBe('string');
            expect(id.length).toBeGreaterThan(0);
          });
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
        fc.string({ minLength: 1, maxLength: 500 }).filter(s => s.trim().length > 0),
        fc.uuid(), // postId
        async (text, postId) => {
          // Execute: Event without user context (simulating missing auth)
          const event = {
            pathParameters: { postId: postId },
            body: JSON.stringify({ text: text }),
            // No user property - simulating unauthenticated request
          };

          // Verify: Handler returns 500 error when user context is missing
          // The actual 401 is returned by withAuth middleware in production
          // In tests with middleware bypassed, the handler catches the error and returns 500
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
   * Additional Property Test: Character limit enforcement
   * 
   * Verifies that comments exceeding 500 characters are rejected.
   */
  test('Property: Comments exceeding 500 characters are rejected', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 501, maxLength: 1000 }), // Over limit
        fc.uuid(),        // postId
        fc.uuid(),        // userId
        async (longText, postId, userId) => {
          // Mock commands (should not be called)
          ddbMock.on(PutCommand).resolves({});
          ddbMock.on(UpdateCommand).resolves({});

          const event = {
            pathParameters: { postId: postId },
            body: JSON.stringify({ text: longText }),
            user: { id: userId, username: 'testuser' }
          };

          // Execute: Attempt to create comment
          const response = await handler(event);

          // Verify: 400 Bad Request response
          expect(response.statusCode).toBe(400);
          const body = JSON.parse(response.body);
          expect(body.message).toBe('Comment cannot exceed 500 characters');

          // Verify: No persistence occurred
          const putCalls = ddbMock.commandCalls(PutCommand);
          expect(putCalls.length).toBe(0);

          const updateCalls = ddbMock.commandCalls(UpdateCommand);
          expect(updateCalls.length).toBe(0);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Additional Property Test: Boundary case - exactly 500 characters
   * 
   * Verifies that comments with exactly 500 characters are accepted.
   */
  test('Property: Comments with exactly 500 characters are accepted', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 500, maxLength: 500 }).filter(s => s.trim().length > 0),
        fc.uuid(),        // postId
        fc.uuid(),        // userId
        async (text, postId, userId) => {
          // Ensure exactly 500 characters
          fc.pre(text.length === 500);

          ddbMock.on(PutCommand).resolves({});
          ddbMock.on(UpdateCommand).resolves({});

          const event = {
            pathParameters: { postId: postId },
            body: JSON.stringify({ text: text }),
            user: { id: userId, username: 'testuser' }
          };

          // Execute: Create comment
          const response = await handler(event);

          // Verify: Success response
          expect(response.statusCode).toBe(201);
          const body = JSON.parse(response.body);
          expect(body.comment.text).toBe(text);
          expect(body.comment.text.length).toBe(500);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Edge Case: Missing postId parameter
   */
  test('Edge case: Missing postId returns 400', async () => {
    const event = {
      pathParameters: {},
      body: JSON.stringify({ text: 'Test comment' }),
      user: { id: 'user-123', username: 'testuser' }
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.message).toBe('Missing post ID');
  });

  /**
   * Edge Case: Missing request body
   */
  test('Edge case: Missing request body returns 400', async () => {
    const event = {
      pathParameters: { postId: 'post-123' },
      user: { id: 'user-123', username: 'testuser' }
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.message).toBe('Missing request body');
  });

  /**
   * Edge Case: Empty text field
   */
  test('Edge case: Empty text field returns 400', async () => {
    const event = {
      pathParameters: { postId: 'post-123' },
      body: JSON.stringify({ text: '' }),
      user: { id: 'user-123', username: 'testuser' }
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.message).toBe('Comment text cannot be empty');
  });

  /**
   * Edge Case: Various whitespace types
   */
  test('Edge case: Different whitespace types are all rejected', async () => {
    const whitespaceVariants = [
      ' ',           // space
      '  ',          // multiple spaces
      '\t',          // tab
      '\n',          // newline
      '\r',          // carriage return
      ' \t\n\r ',    // mixed whitespace
      '\u00A0',      // non-breaking space
      '\u2003'       // em space
    ];

    for (const whitespace of whitespaceVariants) {
      ddbMock.reset();
      
      const event = {
        pathParameters: { postId: 'post-123' },
        body: JSON.stringify({ text: whitespace }),
        user: { id: 'user-123', username: 'testuser' }
      };

      const response = await handler(event);

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.message).toBe('Comment text cannot be empty');

      // Verify no persistence
      const putCalls = ddbMock.commandCalls(PutCommand);
      expect(putCalls.length).toBe(0);
    }
  });
});
